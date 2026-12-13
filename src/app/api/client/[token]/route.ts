import {topicFor} from "@/lib/topics";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { changeReview, recordChange } from "@/lib/db/changes";
import {
  createScopeBaseline,
  getLatestBaseline,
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

function published(sessionId: string, projectId: string): VersionSnapshot | null {
  const row = getDb()
    .prepare("SELECT * FROM published_quizzes WHERE session_id = ?")
    .get(sessionId) as { snapshot: string; revision: number } | undefined;
  if (row) {
    return {
      ...(JSON.parse(String(row.snapshot)) as VersionSnapshot),
      n: Number(row.revision),
    };
  }
  return null;
}

function buildClientSafeProjection(params: {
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
  const latest = published(params.sessionId, params.projectId);
  const baseline = getLatestBaseline(params.projectId);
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

  // Never expose NLP internals, confidence scores, dependency graphs, or owner private data!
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

  const plain:Record<string,string>={"Design/Brand":"Style","Date/Deadline":"Due date","Page/Screen":"Pages","Acceptance/Done":"Final checks","Feature":"Feature","Responsibility":"Who approves","Deliverable":"What we will make","Platform/Tech":"Tools","Budget":"Budget","Revision/Process":"Changes","Content":"Words and pictures","Constraint":"Limits","Audience":"Who it is for","Goal":"Goal"}
  const confirmedSummary = evaluated.updatedItems
    .filter((i) => i.status === "confirmed" || i.status === "approved")
    .map((i) => ({
      id: i.id,
      category: i.category,
      statement: i.source==="quiz_answer" ? (plain[i.category]||i.category)+" · "+i.quote : i.statement.replace(/^(Requested feature|Deliverable requested|Context \/ audience stated|Platform \/ integration stated): /i,""),
      fromYourWords: i.quote ?? "",
    }));

  const pendingSummary = evaluated.updatedItems
    .filter((i) => i.status === "unclear" || i.status === "missing" || i.status === "conflict")
    .map((i) => ({
      id: i.id,
      category: i.category,
      statement: i.status==="missing" ? plain[i.category]||i.category : i.quote || i.statement,
    }));

  return {
    topic:topicFor(params.projectName+" "+latest?.requestText,latest?.localAI?.topic),
    score: latest && params.responses.length ? rebuildSnapshotAfterQuiz({prevSnapshot:latest,context,responses:params.responses,clientApproved:params.sessionStatus==="approved"}).quizScore : {start:latest?.readiness.weightedCoverage,ready:latest?.readiness.weightedCoverage,clear:0,total:clientQuestions.length},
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
    approvedBaseline: params.sessionStatus==="approved"&&baseline
      ? {
          versionNumber: baseline.version_number,


          createdAt: baseline.created_at,
        }
      : null,
  };
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const rl = checkRateLimit(`client:${getClientKey(req)}`, 80, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }

  const { token } = await context.params;
  const resolved = resolveClientToken(token);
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
      { status }
    );
  }

  const updatedSession = markSessionOpened(resolved.session);
  const review = changeReview(updatedSession);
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

  const dbResponses = getResponsesForSession(updatedSession.id).map((r) => ({
    questionId: r.question_id,
    answerValue: JSON.parse(r.answer_value_json) as string | string[],
    answerConfidence: r.answer_confidence as ClientAnswerInput["answerConfidence"],
    explanation: r.explanation || undefined,
    attachmentAssetId: r.attachment_asset_id || undefined,
  }));

  return NextResponse.json(
    buildClientSafeProjection({
      projectId: resolved.project.id,
      projectName: resolved.project.name,
      clientName: resolved.project.client_name,
      projectType: resolved.project.project_type,
      sessionId: updatedSession.id,
      sessionStatus: updatedSession.status,
      expiresAt: updatedSession.expires_at,
      currentIndex: updatedSession.current_index,
      responses: dbResponses,
    })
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

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const rl = checkRateLimit(`client-post:${getClientKey(req)}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many submissions." }, { status: 429 });
  }

  const { token } = await context.params;
  const resolved = resolveClientToken(token);
  if (!resolved.valid || !resolved.session || !resolved.project) {
    return NextResponse.json(
      { error: "This link is invalid, expired, or revoked." },
      { status: resolved.reason === "not_found" ? 404 : 410 }
    );
  }

  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  if (changeReview(resolved.session)) {
    const decision = z
      .object({
        action: z.literal("decide"),
        accept: z.boolean(),
        name: z.string().trim().min(1).max(80),
      })
      .safeParse(body.data);
    if (
      !decision.success ||
      !recordChange(
        resolved.session,
        resolved.project,
        decision.data.accept,
        decision.data.name
      )
    ) {
      return NextResponse.json(
        { error: "This request is no longer available for review." },
        { status: 409 }
      );
    }
    return NextResponse.json({ ok: true });
  }

  const parsed = ClientActionSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid client action." },
      { status: 400 }
    );
  }

  const db = getDb();
  const project = resolved.project;
  const session = resolved.session;
  const latest = published(session.id, project.id);
  if (session.status === "approved") {
    return NextResponse.json(
      { error: "Scope has already been approved for this link." },
      { status: 409 }
    );
  }
  if (!latest) {
    return NextResponse.json({ error: "Project brief not initialized." }, { status: 404 });
  }

  if(latest.n!==getLatestSnapshot(project.id)?.n)return NextResponse.json({error:"The project has changed. Please ask for a new link."},{status:409});
  const act = parsed.data;
  const projContext = {
    role: "freelancer" as const,
    projectType: project.project_type,
    language: project.language,
    projectName: project.name,
  };

  if (act.action === "answer") {
    const existing = getResponsesForSession(session.id).map((r) => ({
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

    const valid = new Set(evaluated.activeQuestions.map((q) => q.id));
    for (const r of existing) {
      if (!valid.has(r.questionId)) {
        db.prepare("DELETE FROM client_responses WHERE session_id = ? AND question_id = ?").run(
          session.id,
          r.questionId
        );
      }
    }

    upsertClientResponse({
      sessionId: session.id,
      projectId: project.id,
      input: act.answer,
      currentIndex: act.currentIndex,
      questionOrder: evaluated.activeQuestions.map((q) => q.id),
    });


    const nextSnap = rebuildSnapshotAfterQuiz({
      prevSnapshot: latest,
      context: projContext,
      responses: mergedResponses,
      clientApproved: false,
    });
    const previousChecks=getLatestSnapshot(project.id)?.checklist??[]
    for(const c of nextSnap.checklist)c.checked=previousChecks.some(old=>old.checked&&old.text===c.text&&old.sourceItemId===c.sourceItemId)
    saveSnapshotToProject(project.id, nextSnap);
    db.prepare(
      "INSERT OR REPLACE INTO published_quizzes(session_id, snapshot, revision) VALUES(?,?,?)"
    ).run(session.id, JSON.stringify({ ...latest, n: nextSnap.n }), nextSnap.n);

    return NextResponse.json(
      buildClientSafeProjection({
        projectId: project.id,
        projectName: project.name,
        clientName: project.client_name,
        projectType: project.project_type,
        sessionId: session.id,
        sessionStatus: "in_progress",
        expiresAt: session.expires_at,
        currentIndex: act.currentIndex,
        responses: mergedResponses.filter(r=>valid.has(r.questionId)),
      })
    );
  }

  if (act.action === "save_progress") {
    db.prepare("UPDATE questionnaire_sessions SET current_index = ? WHERE id = ?").run(
      act.currentIndex,
      session.id
    );
    return NextResponse.json({ saved: true, currentIndex: act.currentIndex });
  }

  if (act.action === "complete") {
    const responses=getResponsesForSession(session.id)
    if(JSON.parse(session.question_order_json).some((id:string)=>!responses.some(r=>r.question_id===id)))return NextResponse.json({error:"Please finish the questions first."},{status:409})
    const now = nowIso();
    db.prepare(
      "UPDATE questionnaire_sessions SET status = 'completed', completed_at = ? WHERE id = ?"
    ).run(now, session.id);
    logAudit({
      workspaceId: project.workspace_id,
      projectId: project.id,
      actorType: "client",
      action: "quiz_completed",
      detail: `Client completed clarification quiz for ${project.name}`,
    });
    return NextResponse.json({ completed: true });
  }

  if (act.action === "approve") {
    const current = getLatestSnapshot(project.id) ?? latest;
    if (
      session.status !== "completed" ||
      (act.revision !== undefined && act.revision !== current.n) ||
      !current.items.some((i) => i.verified && i.status === "confirmed") ||
      current.items.some((i) => i.status === "conflict")
    ) {
      return NextResponse.json(
        { error: "Submit your answers and resolve any conflicts before final approval." },
        { status: 409 }
      );
    }

    const baseline = createScopeBaseline({
      projectId: project.id,
      workspaceId: project.workspace_id,
      label: `Client Approved Scope (Brief v${current.n})`,
      approvedBy: act.approverName,
      actorType: "client",
      items: current.items,
      briefVersionNumber: current.n,
      sessionId: session.id,
    });

    const dbResponses = getResponsesForSession(session.id).map((r) => ({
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
    const previousChecks=getLatestSnapshot(project.id)?.checklist??[]
    for(const c of nextSnap.checklist)c.checked=previousChecks.some(old=>old.checked&&old.text===c.text&&old.sourceItemId===c.sourceItemId)
    saveSnapshotToProject(project.id, nextSnap);

    return NextResponse.json({
      approved: true,
      baseline: {
        versionNumber: baseline.version_number,
        label: baseline.label,
        approvedBy: baseline.approved_by,
        createdAt: baseline.created_at,
      },
    });
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}
