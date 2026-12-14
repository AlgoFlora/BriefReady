import { personalize } from "@/lib/intelligence";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb, atomic } from "@/lib/db";
import {
  createProjectRecord,
  createQuestionnaireLink,
  getOwnerDashboardAnalytics,
} from "@/lib/db/repositories";
import { runPipeline } from "@/lib/pipeline/orchestrator";
import { ContextConfigSchema, type VersionSnapshot } from "@/lib/schema";
import { getWorkspace } from "@/lib/security/workspace";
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

async function maybeCreateAutoQuizLink(params: {
  projectId: string;
  workspaceId: string;
  snapshot: VersionSnapshot;
}) {
  const hasGaps = params.snapshot.items.some(
    (i) => i.status === "missing" || i.status === "unclear" || i.status === "conflict",
  );
  const selectedQuestions = params.snapshot.questions.filter((q) => q.selectedForClient !== false);
  if (!hasGaps || selectedQuestions.length === 0) return null;

  const { session, rawToken } = await createQuestionnaireLink({
    projectId: params.projectId,
    workspaceId: params.workspaceId,
    actorId: params.workspaceId,
    expiresInDays: 14,
    questionOrder: selectedQuestions.map((q) => q.id),
  });

  await getDb()
    .prepare("INSERT INTO published_quizzes(session_id, snapshot, revision) VALUES(?,?,?)")
    .run(
      session.id,
      JSON.stringify({ ...params.snapshot, questions: selectedQuestions }),
      params.snapshot.n,
    );

  return {
    session: { id: session.id, status: session.status, expires_at: session.expires_at },
    token: rawToken,
    clientPath: `/c/${rawToken}`,
  };
}

export async function GET() {
  const workspace = await getWorkspace();
  const dashboard = await getOwnerDashboardAnalytics(workspace.workspaceId);
  return NextResponse.json(dashboard);
}

export async function POST(req: NextRequest) {
  const workspace = await getWorkspace();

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
      { status: 400 },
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

  // Streaming and JSON clients share one write path. Run the asynchronous
  // analysis first so SQLite never holds a write lock during model inference.
  const input = parsed.data;
  async function create(onProgress?: Parameters<typeof runPipeline>[2]) {
    const snapshot = await runPipeline(input.text, context, onProgress);
    onProgress?.({ stage: "ranking", label: "Choosing the most useful questions" });
    await personalize(snapshot, input.name);

    return atomic(async () => {
      const project = await createProjectRecord({
        workspaceId: workspace.workspaceId,
        name: input.name,
        clientName: input.clientName,
        projectType: input.projectType,
        language: input.language,
        originalText: input.text,
        snapshot,
      });
      const autoLink = await maybeCreateAutoQuizLink({
        projectId: project.id,
        workspaceId: workspace.workspaceId,
        snapshot,
      });

      return { project, snapshot, autoLink };
    });
  }

  if (!wantsStream) {
    try {
      return NextResponse.json(await create(), { status: 201 });
    } catch {
      return NextResponse.json({ error: "Project creation failed. Retry in a moment." }, { status: 500 });
    }
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };
      try {
        send("result", await create((event) => send("progress", event)));
      } catch (err) {
        send("error", {
          error: "Project analysis failed. Check your projects before retrying.",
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
