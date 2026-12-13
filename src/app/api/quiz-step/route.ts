import {getSessionUser} from "@/lib/security/auth";
import {runPipeline} from "@/lib/pipeline/orchestrator";
import {personalize} from "@/lib/intelligence";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import {
  createProjectRecord,
  createQuestionnaireLink,

} from "@/lib/db/repositories";
import { rebuildSnapshotAfterQuiz } from "@/lib/quiz/engine";
import {
  ClientAnswerInputSchema,
  ContextConfigSchema,
  VersionSnapshotSchema,
} from "@/lib/schema";
import { checkRateLimit, getClientKey } from "@/lib/security/rate-limit";
import { readBoundedJson } from "@/lib/security/request-guard";

const StatelessQuizStepSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("step"),
    snapshot: VersionSnapshotSchema,
    context: ContextConfigSchema.optional(),
    responses: z.array(ClientAnswerInputSchema),
    clientApproved: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("publish_quick_link"),
    projectName: z.string().trim().min(2).max(120).default("Quick Clarification Session"),
    snapshot: VersionSnapshotSchema,
  }),
]);

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`quiz-step:${getClientKey(req)}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded." }, { status: 429 });
  }

  const body = await readBoundedJson(req, 512_000);
  if (!body.ok) return body.response;

  const parsed = StatelessQuizStepSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid quiz step request." },
      { status: 400 }
    );
  }

  if (parsed.data.action === "step") {
    const updated = rebuildSnapshotAfterQuiz({
      prevSnapshot: parsed.data.snapshot,
      context: parsed.data.context ?? { role: "freelancer", projectType: "general" },
      responses: parsed.data.responses,
      clientApproved: parsed.data.clientApproved,
    });
    return NextResponse.json({ snapshot: updated });
  }

  // Publish a real shareable /c/[token] link from Quick Trial when missing info exists
  const demo=await getSessionUser()
  if(!demo)return NextResponse.json({error:"Sign in to save a quiz. Your trial is still on this page."},{status:401})
  const reviewed=await personalize(await runPipeline(parsed.data.snapshot.requestText),parsed.data.projectName)
  const project = createProjectRecord({
    workspaceId: demo.workspaceId,
    ownerId: demo.userId,
    name: parsed.data.projectName,
    projectType: "general",
    language: parsed.data.snapshot.privacy.language,
    originalText: parsed.data.snapshot.requestText,
    snapshot: reviewed,
  });

  const selected = reviewed.questions.filter(
    (q) => q.selectedForClient !== false
  );
  const { session, rawToken } = createQuestionnaireLink({
    projectId: project.id,
    workspaceId: demo.workspaceId,
    actorId: demo.userId,
    expiresInDays: 14,
    questionOrder: selected.map((q) => q.id),
  });

  getDb()
    .prepare("INSERT INTO published_quizzes(session_id, snapshot, revision) VALUES(?,?,?)")
    .run(
      session.id,
      JSON.stringify({ ...reviewed, questions: selected }),
      reviewed.n
    );

  return NextResponse.json({
    projectId: project.id,
    token: rawToken,
    clientPath: `/c/${rawToken}`,
  });
}
