import {personalize} from "@/lib/intelligence";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import {
  createProjectRecord,
  createQuestionnaireLink,
  getOwnerDashboardAnalytics,
} from "@/lib/db/repositories";
import { runPipeline } from "@/lib/pipeline/orchestrator";
import { ContextConfigSchema, type VersionSnapshot } from "@/lib/schema";
import { getSessionUser } from "@/lib/security/auth";
import { checkRateLimit, getClientKey } from "@/lib/security/rate-limit";
import { readBoundedJson } from "@/lib/security/request-guard";

const CreateProjectSchema = z.object({
  name: z.string().trim().min(2, "Project name is required.").max(120),
  clientName: z.string().trim().max(120).optional(),
  projectType: z.string().trim().max(60).default("general"),
  language: z.string().trim().max(40).default("auto"),
  text: z
    .string()
    .transform((s) => s.trim())
    .refine((s) => s.length >= 15, {
      message: "Please provide at least 15 characters of client input.",
    })
    .refine((s) => s.length <= 10000, {
      message: "Input text exceeds 10,000 characters.",
    }),
  context: ContextConfigSchema.optional(),
});

function maybeCreateAutoQuizLink(params: {
  projectId: string;
  workspaceId: string;
  ownerId: string;
  snapshot: VersionSnapshot;
}) {
  const hasGaps = params.snapshot.items.some(
    (i) => i.status === "missing" || i.status === "unclear" || i.status === "conflict"
  );
  const selectedQuestions = params.snapshot.questions.filter(
    (q) => q.selectedForClient !== false
  );
  if (!hasGaps || selectedQuestions.length === 0) return null;

  const { session, rawToken } = createQuestionnaireLink({
    projectId: params.projectId,
    workspaceId: params.workspaceId,
    actorId: params.ownerId,
    expiresInDays: 14,
    questionOrder: selectedQuestions.map((q) => q.id),
  });

  getDb()
    .prepare("INSERT INTO published_quizzes(session_id, snapshot, revision) VALUES(?,?,?)")
    .run(
      session.id,
      JSON.stringify({ ...params.snapshot, questions: selectedQuestions }),
      params.snapshot.n
    );

  return {
    session,
    token: rawToken,
    clientPath: `/c/${rawToken}`,
  };
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const dashboard = getOwnerDashboardAnalytics(user.workspaceId);
  return NextResponse.json(dashboard);
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const rl = checkRateLimit(`projects:${getClientKey(req)}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded." }, { status: 429 });
  }

  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  const parsed = CreateProjectSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid project data." },
      { status: 400 }
    );
  }

  const context = parsed.data.context ?? {
    role: "freelancer" as const,
    projectType: parsed.data.projectType,
    language: parsed.data.language,
    projectName: parsed.data.name,
  };

  const wantsStream =
    req.nextUrl.searchParams.get("stream") === "1" ||
    req.headers.get("accept")?.includes("text/event-stream");

  if (!wantsStream) {
    const snapshot = await runPipeline(parsed.data.text, context);
    await personalize(snapshot,parsed.data.name);
    const project = createProjectRecord({
      workspaceId: user.workspaceId,
      ownerId: user.userId,
      name: parsed.data.name,
      clientName: parsed.data.clientName,
      projectType: parsed.data.projectType,
      language: parsed.data.language,
      originalText: parsed.data.text,
      snapshot,
    });
    const autoLink = maybeCreateAutoQuizLink({
      projectId: project.id,
      workspaceId: user.workspaceId,
      ownerId: user.userId,
      snapshot,
    });
    return NextResponse.json({ project, snapshot, autoLink }, { status: 201 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
        );
      };
      try {
        const snapshot = await runPipeline(parsed.data.text, context, (evt) => {
          send("progress", evt);
        });
        send("progress",{stage:"AI",label:"Choosing the most useful questions",detail:"Matching the project to examples on this computer"});
        await personalize(snapshot,parsed.data.name);
    const project = createProjectRecord({
          workspaceId: user.workspaceId,
          ownerId: user.userId,
          name: parsed.data.name,
          clientName: parsed.data.clientName,
          projectType: parsed.data.projectType,
          language: parsed.data.language,
          originalText: parsed.data.text,
          snapshot,
        });
        const autoLink = maybeCreateAutoQuizLink({
          projectId: project.id,
          workspaceId: user.workspaceId,
          ownerId: user.userId,
          snapshot,
        });
        send("result", { project, snapshot, autoLink });
      } catch (err) {
        send("error", {
          error: err instanceof Error ? err.message : "Project analysis failed.",
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
