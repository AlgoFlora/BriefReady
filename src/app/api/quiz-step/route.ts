import { atomic } from "@/lib/db";
import { getWorkspace } from "@/lib/security/workspace";
import { runPipeline } from "@/lib/pipeline/orchestrator";
import { personalize } from "@/lib/intelligence";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { createProjectRecord, createQuestionnaireLink } from "@/lib/db/repositories";
import { rebuildSnapshotAfterQuiz } from "@/lib/quiz/engine";
import { ClientAnswerInputSchema, ContextConfigSchema, VersionSnapshotSchema } from "@/lib/schema";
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
      { status: 400 },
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

  // Recompute evidence on the server. Browser practice answers stay private.
  const workspace = await getWorkspace();
  const reviewed = await personalize(
    await runPipeline(parsed.data.snapshot.requestText),
    parsed.data.projectName,
  );
  const selected = reviewed.questions.filter((q) => q.selectedForClient !== false);
  if (!selected.length)
    return NextResponse.json({ error: "No open questions to share." }, { status: 400 });
  const input = parsed.data;
  return atomic(async () => {
    const project = await createProjectRecord({
      workspaceId: workspace.workspaceId,
      name: input.projectName,
      projectType: "general",
      language: input.snapshot.privacy.language,
      originalText: input.snapshot.requestText,
      snapshot: reviewed,
    });

    const { session, rawToken } = await createQuestionnaireLink({
      projectId: project.id,
      workspaceId: workspace.workspaceId,
      actorId: workspace.workspaceId,
      expiresInDays: 14,
      questionOrder: selected.map((q) => q.id),
    });

    await getDb()
      .prepare("INSERT INTO published_quizzes(session_id, snapshot, revision) VALUES(?,?,?)")
      .run(session.id, JSON.stringify({ ...reviewed, questions: selected }), reviewed.n);

    return NextResponse.json({
      projectId: project.id,
      token: rawToken,
      clientPath: `/c/${rawToken}`,
    });
  });
}
