import { atomic, getDb, usesPostgres } from "@/lib/db";
import { topicFor } from "@/lib/topics";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { changeReview, recordChange } from "@/lib/db/changes";
import {
  createScopeBaseline,
  getQuizApproval,
  getLatestSnapshot,
  getResponsesForSession,
  logAudit,
  markSessionOpened,
  nowIso,
  resolveClientToken,
  saveSnapshotToProject,
  upsertClientResponse,
} from "@/lib/db/repositories";
import { evaluateAdaptiveQuiz, rebuildSnapshotAfterQuiz } from "@/lib/quiz/engine";
import { ClientAnswerInputSchema, type ClientAnswerInput, type VersionSnapshot } from "@/lib/schema";
import { checkRateLimit, getClientKey } from "@/lib/security/rate-limit";
import { readBoundedJson } from "@/lib/security/request-guard";

async function published(sessionId: string): Promise<VersionSnapshot | null> {
  const row = (await getDb()
    .prepare("SELECT * FROM published_quizzes WHERE session_id = ?")
    .get(sessionId)) as { snapshot: string; revision: number } | undefined;
  if (row) {
    return {
      ...(JSON.parse(String(row.snapshot)) as VersionSnapshot),
      n: Number(row.revision),
    };
  }
  return null;
}

async function buildClientSafeProjection(params: {
  projectId: string;
  projectName: string;
  clientName: string;
  projectType: string;
  sessionId: string;
  sessionStatus: string;
  expiresAt: string;
  currentIndex: number;
  responses: ClientAnswerInput[];
}) {
  const latest = await published(params.sessionId);
  const baseline =
    params.sessionStatus === "approved" && latest
      ? await getQuizApproval(params.sessionId, params.projectId, latest.n)
      : null;
  const context = {
    role: "freelancer" as const,
    projectType: params.projectType,
    language: "auto",
    projectName: params.projectName,
  };

  const evaluated = evaluateAdaptiveQuiz({
    baseQuestions: latest?.questions ?? [],
    responses: params.responses,
    items: latest?.items ?? [],
    tensions: latest?.tensions ?? [],
    context,
  });

  // Keep the client payload independent of the private project snapshot.
  const clientQuestions = evaluated.activeQuestions.map((q) => ({
    id: q.id,
    text: q.text,
    type: q.type,
    importance: q.priority,
    whyWeAsk: q.reason,
    options: q.quickOptions ?? [],
    allowNotSure: q.allowNotSure,
    allowOther: q.allowOther,
    allowExplanation: q.allowExplanation,
    mandatory: q.mandatory,
    answerStatus: q.answerStatus,
    followUpForQuestionId: q.followUpForQuestionId ?? null,
  }));

  const plain: Record<string, string> = {
    "Design/Brand": "Style",
    "Date/Deadline": "Due date",
    "Page/Screen": "Pages",
    "Acceptance/Done": "Final checks",
    Feature: "Feature",
    Responsibility: "Who approves",
    Deliverable: "What we will make",
    "Platform/Tech": "Tools",
    Budget: "Budget",
    "Revision/Process": "Changes",
    Content: "Words and pictures",
    Constraint: "Limits",
    Audience: "Who it is for",
    Goal: "Goal",
  };
  const confirmedSummary = evaluated.updatedItems
    .filter((i) => i.status === "confirmed" || i.status === "approved")
    .map((i) => ({
      id: i.id,
      category: i.category,
      statement:
        i.source === "quiz_answer"
          ? (plain[i.category] || i.category) + " · " + i.quote
          : i.statement.replace(
              /^(Requested feature|Deliverable requested|Context \/ audience stated|Platform \/ integration stated): /i,
              "",
            ),
      fromYourWords: i.quote ?? "",
    }));

  const pendingSummary = evaluated.updatedItems
    .filter((i) => i.status === "unclear" || i.status === "missing" || i.status === "conflict")
    .map((i) => ({
      id: i.id,
      category: i.category,
      statement: i.status === "missing" ? plain[i.category] || i.category : i.quote || i.statement,
    }));

  return {
    topic: topicFor(params.projectName + " " + latest?.requestText, latest?.localAI?.topic),
    score:
      latest && params.responses.length
        ? rebuildSnapshotAfterQuiz({
            prevSnapshot: latest,
            context,
            responses: params.responses,
            clientApproved: params.sessionStatus === "approved",
          }).quizScore
        : {
            start: latest?.readiness.weightedCoverage,
            ready: latest?.readiness.weightedCoverage,
            clear: 0,
            total: clientQuestions.length,
          },
    revision: latest?.n ?? 1,
    projectName: params.projectName,
    clientName: params.clientName,
    sessionStatus: params.sessionStatus,
    expiresAt: params.expiresAt,
    currentIndex: Math.min(params.currentIndex, Math.max(0, clientQuestions.length)),
    estimatedMinutes: Math.max(1, Math.ceil(clientQuestions.length * 0.35)),
    questions: clientQuestions,
    responses: params.responses,
    confirmedSummary,
    pendingSummary,
    stoppingConditionMet: evaluated.stoppingConditionMet,
    stoppingReason: evaluated.stoppingReason,
    approvedBaseline: baseline
      ? {
          versionNumber: baseline.version_number,

          createdAt: baseline.created_at,
        }
      : null,
  };
}

export async function GET(req: NextRequest, context: { params: Promise<{ token: string }> }) {
  const rl = checkRateLimit(`client:${getClientKey(req)}`, 80, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }

  const { token } = await context.params;
  const resolved = await resolveClientToken(token);
  if (!resolved.valid || !resolved.session || !resolved.project) {
    const status = resolved.reason === "not_found" ? 404 : 410;
    return NextResponse.json(
      {
        error:
          resolved.reason === "revoked"
            ? "This clarification link has been revoked by the project owner."
            : resolved.reason === "expired"
              ? "This clarification link has expired."
              : "Invalid clarification link.",
        reason: resolved.reason ?? "not_found",
      },
      { status },
    );
  }

  const updatedSession = await markSessionOpened(resolved.session);
  const review = await changeReview(updatedSession);
  if (review) {
    return NextResponse.json({
      projectName: resolved.project.name,
      amendment: {
        text: review.change.new_request_text,
        active: review.active,
        status: review.change.status,
        scope: review.scope.map((i) => i.statement),
      },
    });
  }

  if (
    updatedSession.status !== "approved" &&
    (await published(updatedSession.id))?.n !== resolved.project.latest_version
  ) {
    return NextResponse.json(
      { error: "This quiz was updated. Ask the project owner for a fresh link." },
      { status: 409 },
    );
  }
  const dbResponses = (await getResponsesForSession(updatedSession.id)).map((r) => ({
    questionId: r.question_id,
    answerValue: JSON.parse(r.answer_value_json) as string | string[],
    answerConfidence: r.answer_confidence as ClientAnswerInput["answerConfidence"],
    explanation: r.explanation || undefined,
    attachmentAssetId: r.attachment_asset_id || undefined,
  }));

  return NextResponse.json(
    await buildClientSafeProjection({
      projectId: resolved.project.id,
      projectName: resolved.project.name,
      clientName: resolved.project.client_name,
      projectType: resolved.project.project_type,
      sessionId: updatedSession.id,
      sessionStatus: updatedSession.status,
      expiresAt: updatedSession.expires_at,
      currentIndex: updatedSession.current_index,
      responses: dbResponses,
    }),
  );
}

const ClientActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("answer"),
    answer: ClientAnswerInputSchema,
    currentIndex: z.number().int().nonnegative().default(0),
  }),
  z.object({
    action: z.literal("save_progress"),
    currentIndex: z.number().int().nonnegative(),
  }),
  z.object({
    action: z.literal("complete"),
  }),
  z.object({
    action: z.literal("approve"),
    revision: z.number(),
    approverName: z.string().trim().min(1, "Please enter your name to confirm approval.").max(80),
  }),
]);

export async function POST(req: NextRequest, context: { params: Promise<{ token: string }> }) {
  const rl = checkRateLimit(`client-post:${getClientKey(req)}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many submissions." }, { status: 429 });
  }

  const { token } = await context.params;
  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  return atomic(async () => {
    // Serialize concurrent decisions for one project before reading its revision.
    if (usesPostgres()) {
      const lookup = await resolveClientToken(token);
      if (lookup.valid && lookup.project) {
        await getDb().prepare("SELECT id FROM projects WHERE id = ? FOR UPDATE").get(lookup.project.id);
      }
    }
    const resolved = await resolveClientToken(token);
    if (!resolved.valid || !resolved.session || !resolved.project) {
      return NextResponse.json(
        { error: "This link is invalid, expired, or revoked." },
        { status: resolved.reason === "not_found" ? 404 : 410 },
      );
    }

    if (await changeReview(resolved.session)) {
      const decision = z
        .object({
          action: z.literal("decide"),
          accept: z.boolean(),
          name: z.string().trim().min(1).max(80),
        })
        .safeParse(body.data);
      if (
        !decision.success ||
        !(await recordChange(
          resolved.session,
          resolved.project,
          decision.data.accept,
          decision.data.name,
        ))
      ) {
        return NextResponse.json(
          { error: "This request is no longer available for review." },
          { status: 409 },
        );
      }
      return NextResponse.json({ ok: true });
    }

    const parsed = ClientActionSchema.safeParse(body.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid client action." },
        { status: 400 },
      );
    }

    const db = getDb();
    const project = resolved.project;
    const session = resolved.session;
    const latest = await published(session.id);
    if (session.status === "approved") {
      return NextResponse.json(
        { error: "Scope has already been approved for this link." },
        { status: 409 },
      );
    }
    if (!latest) {
      return NextResponse.json({ error: "Project brief not initialized." }, { status: 404 });
    }

    if (latest.n !== (await getLatestSnapshot(project.id))?.n)
      return NextResponse.json(
        { error: "The project has changed. Please ask for a new link." },
        { status: 409 },
      );
    const act = parsed.data;
    const projContext = {
      role: "freelancer" as const,
      projectType: project.project_type,
      language: project.language,
      projectName: project.name,
    };

    if (act.action === "answer") {
      const existing = (await getResponsesForSession(session.id)).map((r) => ({
        questionId: r.question_id,
        answerValue: JSON.parse(r.answer_value_json) as string | string[],
        answerConfidence: r.answer_confidence as ClientAnswerInput["answerConfidence"],
        explanation: r.explanation || undefined,
        attachmentAssetId: r.attachment_asset_id || undefined,
      }));

      const active = evaluateAdaptiveQuiz({
        baseQuestions: latest.questions,
        responses: existing,
        items: latest.items,
        tensions: latest.tensions,
        context: projContext,
      }).activeQuestions;

      const target = active.find((q) => q.id === act.answer.questionId);
      const valStr = Array.isArray(act.answer.answerValue)
        ? act.answer.answerValue.join(", ")
        : act.answer.answerValue;
      if (
        !target ||
        (target.mandatory && act.answer.answerConfidence === "skipped") ||
        (Array.isArray(act.answer.answerValue) &&
          act.answer.answerValue.some((value) => !value.trim())) ||
        !valStr.trim() ||
        valStr.length > 2000
      ) {
        return NextResponse.json({ error: "Please select or type an answer." }, { status: 400 });
      }

      const mergedResponses = [
        ...existing.filter((r) => r.questionId !== act.answer.questionId),
        act.answer,
      ];

      const evaluated = evaluateAdaptiveQuiz({
        baseQuestions: latest.questions,
        responses: mergedResponses,
        items: latest.items,
        tensions: latest.tensions,
        context: projContext,
      });

      return atomic(async () => {
        const valid = new Set(evaluated.activeQuestions.map((q) => q.id));
        for (const r of existing) {
          if (!valid.has(r.questionId)) {
            await db
              .prepare("DELETE FROM client_responses WHERE session_id = ? AND question_id = ?")
              .run(session.id, r.questionId);
          }
        }

        await upsertClientResponse({
          sessionId: session.id,
          projectId: project.id,
          input: act.answer,
          currentIndex: act.currentIndex,
          questionOrder: evaluated.activeQuestions.map((q) => q.id),
        });

        const nextSnap = rebuildSnapshotAfterQuiz({
          prevSnapshot: latest,
          context: projContext,
          responses: mergedResponses.filter((r) => valid.has(r.questionId)),
          clientApproved: false,
        });
        const previousChecks = (await getLatestSnapshot(project.id))?.checklist ?? [];
        for (const c of nextSnap.checklist)
          c.checked = previousChecks.some(
            (old) => old.checked && old.text === c.text && old.sourceItemId === c.sourceItemId,
          );
        await saveSnapshotToProject(project.id, nextSnap);
        await db
          .prepare(
            "INSERT INTO published_quizzes(session_id, snapshot, revision) VALUES(?,?,?) ON CONFLICT(session_id) DO UPDATE SET snapshot=excluded.snapshot, revision=excluded.revision",
          )
          .run(session.id, JSON.stringify({ ...latest, n: nextSnap.n }), nextSnap.n);

        return NextResponse.json(
          await buildClientSafeProjection({
            projectId: project.id,
            projectName: project.name,
            clientName: project.client_name,
            projectType: project.project_type,
            sessionId: session.id,
            sessionStatus: "in_progress",
            expiresAt: session.expires_at,
            currentIndex: act.currentIndex,
            responses: mergedResponses.filter((r) => valid.has(r.questionId)),
          }),
        );
      });
    }

    if (act.action === "save_progress") {
      await db
        .prepare("UPDATE questionnaire_sessions SET current_index = ? WHERE id = ?")
        .run(act.currentIndex, session.id);
      return NextResponse.json({ saved: true, currentIndex: act.currentIndex });
    }

    if (act.action === "complete") {
      if (session.status === "completed") return NextResponse.json({ completed: true });
      const responses = await getResponsesForSession(session.id);
      if (
        JSON.parse(session.question_order_json).some(
          (id: string) => !responses.some((r) => r.question_id === id),
        )
      )
        return NextResponse.json({ error: "Please finish the questions first." }, { status: 409 });
      const now = nowIso();
      await db
        .prepare("UPDATE questionnaire_sessions SET status = 'completed', completed_at = ? WHERE id = ?")
        .run(now, session.id);
      await logAudit({
        workspaceId: project.workspace_id,
        projectId: project.id,
        actorType: "client",
        action: "quiz_completed",
        detail: `Client completed clarification quiz for ${project.name}`,
      });
      return NextResponse.json({ completed: true });
    }

    if (act.action === "approve") {
      const current = (await getLatestSnapshot(project.id)) ?? latest;
      if (
        session.status !== "completed" ||
        (act.revision !== undefined && act.revision !== current.n) ||
        !current.items.some((i) => i.verified && i.status === "confirmed") ||
        current.items.some((i) => i.status === "conflict")
      ) {
        return NextResponse.json(
          { error: "Submit your answers and resolve any conflicts before final approval." },
          { status: 409 },
        );
      }

      return atomic(async () => {
        const baseline = await createScopeBaseline({
          projectId: project.id,
          workspaceId: project.workspace_id,
          label: `Client Approved Scope (Brief v${current.n})`,
          approvedBy: act.approverName,
          actorType: "client",
          items: current.items,
          briefVersionNumber: current.n,
          sessionId: session.id,
        });

        const dbResponses = (await getResponsesForSession(session.id)).map((r) => ({
          questionId: r.question_id,
          answerValue: JSON.parse(r.answer_value_json) as string | string[],
          answerConfidence: r.answer_confidence as ClientAnswerInput["answerConfidence"],
          explanation: r.explanation || undefined,
          attachmentAssetId: r.attachment_asset_id || undefined,
        }));

        const nextSnap = rebuildSnapshotAfterQuiz({
          prevSnapshot: latest,
          context: projContext,
          responses: dbResponses,
          clientApproved: true,
        });
        const previousChecks = (await getLatestSnapshot(project.id))?.checklist ?? [];
        for (const c of nextSnap.checklist)
          c.checked = previousChecks.some(
            (old) => old.checked && old.text === c.text && old.sourceItemId === c.sourceItemId,
          );
        await saveSnapshotToProject(project.id, nextSnap);

        return NextResponse.json({
          approved: true,
          baseline: {
            versionNumber: baseline.version_number,
            label: baseline.label,
            approvedBy: baseline.approved_by,
            createdAt: baseline.created_at,
          },
        });
      });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  });
}
