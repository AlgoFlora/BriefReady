import { createHash } from "node:crypto";
import { atomic, getDb } from "./index";
import { sealLink, generateClientLinkToken, hashClientToken, newId } from "../security/links";
import type { ClientAnswerInput, Item, ScopeCheckResult, VersionSnapshot } from "../schema";

export interface ProjectRow {
  id: string;
  workspace_id: string;
  name: string;
  client_name: string;
  project_type: string;
  language: string;
  status: string;
  original_text: string;
  latest_version: number;
  created_at: string;
  updated_at: string;
}

export interface QuestionnaireSessionRow {
  id: string;
  project_id: string;
  token_hash: string;
  token_preview: string;
  raw_token_encrypted: string | null;
  status: string;
  expires_at: string;
  revoked_at: string | null;
  opened_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  approved_at: string | null;
  current_index: number;
  question_order_json: string;
  analytics_json: string;
  created_at: string;
}

export interface ClientResponseRow {
  id: string;
  session_id: string;
  project_id: string;
  question_id: string;
  answer_value_json: string;
  answer_confidence: string;
  explanation: string;
  attachment_asset_id: string | null;
  answered_at: string;
  updated_at: string;
}

export interface ScopeBaselineRow {
  id: string;
  project_id: string;
  version_number: number;
  label: string;
  approved_by: string;
  brief_version_id: string;
  snapshot_items_json: string;
  created_at: string;
}

export interface ChangeRequestRow {
  id: string;
  project_id: string;
  baseline_id: string;
  title: string;
  original_requirement: string;
  new_request_text: string;
  classification: string;
  requested_by: string;
  reason: string;
  evidence: string;
  affected_item_ids_json: string;
  affected_deps_json: string;
  impact_summary: string;
  status: string;
  version: number;
  created_at: string;
  decided_at: string | null;
}

export function nowIso(): string {
  return new Date().toISOString();
}

// Store only the digest. Project responses may contain workspace IDs, never the cookie.
export async function openWorkspace(token: string) {
  const db = getDb();
  const workspaceId = "ws_" + createHash("sha256").update(token).digest("hex");
  const existing = await db.prepare("SELECT name FROM workspaces WHERE id = ?").get(workspaceId);
  if (!existing) {
    await db
      .prepare("INSERT INTO workspaces(id, name, created_at) VALUES(?, ?, ?) ON CONFLICT(id) DO NOTHING")
      .run(workspaceId, "My workspace", nowIso());
  }
  return { workspaceId, name: String(existing?.name ?? "My workspace") };
}

export async function logAudit(params: {
  workspaceId?: string | null;
  projectId?: string | null;
  actorId?: string | null;
  actorType: "owner" | "client" | "system";
  action: string;
  detail: string;
  meta?: Record<string, unknown>;
}): Promise<void> {
  const db = getDb();
  await db
    .prepare(
      "INSERT INTO audit_logs(id, workspace_id, project_id, actor_id, actor_type, action, detail, meta_json, created_at) VALUES(?,?,?,?,?,?,?,?,?)",
    )
    .run(
      newId("aud"),
      params.workspaceId ?? null,
      params.projectId ?? null,
      params.actorId ?? null,
      params.actorType,
      params.action,
      params.detail,
      JSON.stringify(params.meta ?? {}),
      nowIso(),
    );
}

export async function createProjectRecord(params: {
  workspaceId: string;
  name: string;
  clientName?: string;
  projectType?: string;
  language?: string;
  originalText: string;
  snapshot: VersionSnapshot;
}): Promise<ProjectRow> {
  const db = getDb();
  const id = newId("prj");
  const now = nowIso();
  await db
    .prepare(
      `INSERT INTO projects(id, workspace_id, name, client_name, project_type, language, status, original_text, latest_version, created_at, updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      id,
      params.workspaceId,
      params.name.trim(),
      (params.clientName ?? "").trim(),
      params.projectType ?? "general",
      params.language ?? "auto",
      params.snapshot.readiness.weightedCoverage >= 75 ? "ready" : "clarifying",
      params.originalText,
      params.snapshot.n,
      now,
      now,
    );

  await db
    .prepare(
      "INSERT INTO conversations(id, project_id, source_type, raw_text, masked_text, created_at) VALUES(?,?,?,?,?,?)",
    )
    .run(
      newId("conv"),
      id,
      "initial_request",
      params.originalText,
      params.snapshot.privacy.maskedText,
      now,
    );

  await saveSnapshotToProject(id, params.snapshot);

  await logAudit({
    workspaceId: params.workspaceId,
    projectId: id,
    actorId: params.workspaceId,
    actorType: "owner",
    action: "project_created",
    detail: `Created project "${params.name.trim()}" (${params.snapshot.items.length} items extracted)`,
    meta: { version: params.snapshot.n, mode: params.snapshot.mode },
  });

  return (await db.prepare("SELECT * FROM projects WHERE id = ?").get(id)) as unknown as ProjectRow;
}

export async function saveSnapshotToProject(projectId: string, snapshot: VersionSnapshot): Promise<void> {
  await atomic(async () => {
    const db = getDb();
    const now = nowIso();

    await db
      .prepare(
        "INSERT INTO brief_versions(id, project_id, version_number, snapshot_json, created_at) VALUES(?,?,?,?,?)",
      )
      .run(newId("bv"), projectId, snapshot.n, JSON.stringify(snapshot), snapshot.createdAt || now);

    await db.prepare("DELETE FROM requirements WHERE project_id = ?").run(projectId);
    await db.prepare("DELETE FROM evidence_records WHERE project_id = ?").run(projectId);
    await db.prepare("DELETE FROM requirement_dependencies WHERE project_id = ?").run(projectId);

    const insertReq = db.prepare(
      `INSERT INTO requirements(id, project_id, item_id, category, statement, status, priority, quote, source, offsets_json, media_ref_json, vague_terms_json, reason, origin, verified, confidence, user_edited, owner_note, created_at, updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    );
    const insertEv = db.prepare(
      `INSERT INTO evidence_records(id, project_id, requirement_item_id, source_type, quote, start_offset, end_offset, media_asset_id, verified, created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?)`,
    );

    for (const item of snapshot.items) {
      await insertReq.run(
        newId("req"),
        projectId,
        item.id,
        item.category,
        item.statement,
        item.status,
        item.priority ?? "unset",
        item.quote ?? null,
        item.source,
        item.offsets ? JSON.stringify(item.offsets) : null,
        item.mediaRef ? JSON.stringify(item.mediaRef) : null,
        item.vagueTerms ? JSON.stringify(item.vagueTerms) : null,
        item.reason,
        item.origin,
        item.verified ? 1 : 0,
        item.confidence ?? 0.9,
        item.userEdited ? 1 : 0,
        item.ownerNote ?? null,
        item.createdAt ?? now,
        item.updatedAt ?? now,
      );
      if (item.quote || item.mediaRef) {
        await insertEv.run(
          newId("ev"),
          projectId,
          item.id,
          item.source,
          item.quote ?? item.mediaRef?.excerpt ?? item.mediaRef?.filename ?? "",
          item.offsets?.[0] ?? null,
          item.offsets?.[1] ?? null,
          item.mediaRef?.assetId ?? null,
          item.verified ? 1 : 0,
          now,
        );
      }
    }

    const insertDep = db.prepare(
      "INSERT INTO requirement_dependencies(id, project_id, source_item_id, target_item_id, relationship, explanation, origin) VALUES(?,?,?,?,?,?,?)",
    );
    for (const dep of snapshot.dependencies ?? []) {
      await insertDep.run(
        newId("dep"),
        projectId,
        dep.sourceItemId,
        dep.targetItemId,
        dep.relationship,
        dep.explanation,
        dep.origin,
      );
    }

    await db
      .prepare("UPDATE projects SET latest_version = ?, updated_at = ? WHERE id = ?")
      .run(snapshot.n, now, projectId);
  });
}

export async function getProjectForWorkspace(
  projectId: string,
  workspaceId: string,
): Promise<ProjectRow | null> {
  const db = getDb();
  const row = (await db
    .prepare("SELECT * FROM projects WHERE id = ? AND workspace_id = ?")
    .get(projectId, workspaceId)) as ProjectRow | undefined;
  return row ?? null;
}

async function listProjectSummaries(workspaceId: string) {
  const rows = await getDb()
    .prepare(
      `
    SELECT p.id, p.name, p.client_name, p.project_type, p.status, p.latest_version, p.updated_at,
      v.snapshot_json,
      EXISTS(SELECT 1 FROM scope_baselines WHERE project_id = p.id) AS "hasBaseline",
      (SELECT qs.status FROM questionnaire_sessions qs JOIN published_quizzes q ON q.session_id=qs.id
        WHERE qs.project_id=p.id AND qs.revoked_at IS NULL
          AND (q.revision=p.latest_version OR qs.status IN ('completed','approved'))
          AND qs.expires_at > ?
        ORDER BY qs.created_at DESC LIMIT 1) AS "activeQuizStatus",
      (SELECT COUNT(*) FROM change_requests WHERE project_id = p.id
        AND status IN ('proposed','awaiting_client')) AS "openChangeRequests"
    FROM projects p
    JOIN brief_versions v ON v.project_id = p.id AND v.version_number = p.latest_version
    WHERE p.workspace_id = ? ORDER BY p.updated_at DESC
  `,
    )
    .all(nowIso(), workspaceId);
  return rows.map(({ snapshot_json, ...project }) => {
    const snapshot = JSON.parse(String(snapshot_json)) as VersionSnapshot;
    const { items, readiness } = snapshot;
    return {
      snapshot,
      summary: {
        ...project,
        hasBaseline: Boolean(project.hasBaseline),
        openChangeRequests: Number(project.openChangeRequests),
        readiness: snapshot.quizScore?.ready ?? readiness.weightedCoverage,
        reworkRisk: readiness.reworkRisk,
        confirmedCount: items.filter((i) => i.status === "confirmed" || i.status === "approved").length,
        unclearCount: items.filter((i) => i.status === "unclear").length,
        missingCount: items.filter((i) => i.status === "missing").length,
      },
    };
  });
}

export async function getLatestSnapshot(projectId: string): Promise<VersionSnapshot | null> {
  const db = getDb();
  const row = (await db
    .prepare(
      "SELECT snapshot_json FROM brief_versions WHERE project_id = ? ORDER BY version_number DESC LIMIT 1",
    )
    .get(projectId)) as { snapshot_json: string } | undefined;
  if (!row) return null;
  return JSON.parse(row.snapshot_json) as VersionSnapshot;
}

export async function getAllSnapshots(projectId: string): Promise<VersionSnapshot[]> {
  const db = getDb();
  const rows = (await db
    .prepare("SELECT snapshot_json FROM brief_versions WHERE project_id = ? ORDER BY version_number ASC")
    .all(projectId)) as { snapshot_json: string }[];
  return rows.map((r) => JSON.parse(r.snapshot_json) as VersionSnapshot);
}

export async function createQuestionnaireLink(params: {
  projectId: string;
  workspaceId: string;
  actorId: string;
  expiresInDays?: number;
  questionOrder: string[];
}): Promise<{ session: QuestionnaireSessionRow; rawToken: string }> {
  const db = getDb();
  const { rawToken, tokenHash, tokenPreview } = generateClientLinkToken();
  const now = nowIso();
  const expiresAt = new Date(
    Date.now() + (params.expiresInDays ?? 14) * 24 * 60 * 60 * 1000,
  ).toISOString();
  const id = newId("qss");

  await db
    .prepare(
      `INSERT INTO questionnaire_sessions(id, project_id, token_hash, token_preview, raw_token_encrypted, status, expires_at, current_index, question_order_json, analytics_json, created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      id,
      params.projectId,
      tokenHash,
      tokenPreview,
      sealLink(rawToken),
      "created",
      expiresAt,
      0,
      JSON.stringify(params.questionOrder),
      JSON.stringify({ views: 0, questionStartTimes: {}, abandonedAtIndex: null }),
      now,
    );

  await logAudit({
    workspaceId: params.workspaceId,
    projectId: params.projectId,
    actorId: params.actorId,
    actorType: "owner",
    action: "client_link_created",
    detail: `Published client clarification link (${tokenPreview}) expiring ${expiresAt.slice(0, 10)}`,
  });

  const session = (await db
    .prepare("SELECT * FROM questionnaire_sessions WHERE id = ?")
    .get(id)) as unknown as QuestionnaireSessionRow;
  return { session, rawToken };
}

export async function getQuestionnaireSessionsForProject(
  projectId: string,
): Promise<QuestionnaireSessionRow[]> {
  const db = getDb();
  return (await db
    .prepare("SELECT * FROM questionnaire_sessions WHERE project_id = ? ORDER BY created_at DESC")
    .all(projectId)) as unknown as QuestionnaireSessionRow[];
}

export async function revokeQuestionnaireSession(params: {
  sessionId: string;
  projectId: string;
  workspaceId: string;
  actorId: string;
}): Promise<boolean> {
  const db = getDb();
  const now = nowIso();
  const res = await db
    .prepare(
      "UPDATE questionnaire_sessions SET status = 'revoked', revoked_at = ? WHERE id = ? AND project_id = ?",
    )
    .run(now, params.sessionId, params.projectId);
  if (res.changes > 0) {
    await logAudit({
      workspaceId: params.workspaceId,
      projectId: params.projectId,
      actorId: params.actorId,
      actorType: "owner",
      action: "client_link_revoked",
      detail: `Revoked client clarification link (${params.sessionId})`,
    });
    return true;
  }
  return false;
}

export async function resolveClientToken(rawToken: string): Promise<{
  valid: boolean;
  reason?: "not_found" | "revoked" | "expired";
  session?: QuestionnaireSessionRow;
  project?: ProjectRow;
}> {
  const db = getDb();
  const tokenHash = hashClientToken(rawToken);
  const session = (await db
    .prepare("SELECT * FROM questionnaire_sessions WHERE token_hash = ?")
    .get(tokenHash)) as QuestionnaireSessionRow | undefined;

  if (!session) return { valid: false, reason: "not_found" };
  if (session.revoked_at || session.status === "revoked") {
    return { valid: false, reason: "revoked", session };
  }
  if (new Date(session.expires_at).getTime() < Date.now()) {
    return { valid: false, reason: "expired", session };
  }

  const project = (await db.prepare("SELECT * FROM projects WHERE id = ?").get(session.project_id)) as
    ProjectRow | undefined;
  if (!project) return { valid: false, reason: "not_found" };

  return { valid: true, session, project };
}

export async function markSessionOpened(
  session: QuestionnaireSessionRow,
): Promise<QuestionnaireSessionRow> {
  const db = getDb();
  const now = nowIso();
  const analytics = JSON.parse(session.analytics_json || "{}") as Record<string, unknown>;
  analytics.views = Number(analytics.views ?? 0) + 1;

  await db
    .prepare(
      "UPDATE questionnaire_sessions SET status = CASE WHEN status='created' THEN 'opened' ELSE status END, opened_at = COALESCE(opened_at, ?), analytics_json = ? WHERE id = ?",
    )
    .run(now, JSON.stringify(analytics), session.id);

  return (await db
    .prepare("SELECT * FROM questionnaire_sessions WHERE id = ?")
    .get(session.id)) as unknown as QuestionnaireSessionRow;
}

export async function upsertClientResponse(params: {
  sessionId: string;
  projectId: string;
  input: ClientAnswerInput;
  currentIndex: number;
  questionOrder: string[];
}): Promise<void> {
  const db = getDb();
  const now = nowIso();

  await db
    .prepare(
      `INSERT INTO client_responses(id, session_id, project_id, question_id, answer_value_json, answer_confidence, explanation, attachment_asset_id, answered_at, updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(session_id, question_id) DO UPDATE SET
       answer_value_json = excluded.answer_value_json,
       answer_confidence = excluded.answer_confidence,
       explanation = excluded.explanation,
       attachment_asset_id = excluded.attachment_asset_id,
       updated_at = excluded.updated_at`,
    )
    .run(
      newId("resp"),
      params.sessionId,
      params.projectId,
      params.input.questionId,
      JSON.stringify(params.input.answerValue),
      params.input.answerConfidence,
      params.input.explanation ?? "",
      params.input.attachmentAssetId ?? null,
      now,
      now,
    );

  await db
    .prepare(
      `UPDATE questionnaire_sessions
     SET status = CASE WHEN status IN ('created','opened') THEN 'started' ELSE 'in_progress' END,
         started_at = COALESCE(started_at, ?),
         current_index = ?,
         question_order_json = ?
     WHERE id = ?`,
    )
    .run(now, params.currentIndex, JSON.stringify(params.questionOrder), params.sessionId);
}

export async function getResponsesForSession(sessionId: string): Promise<ClientResponseRow[]> {
  const db = getDb();
  return (await db
    .prepare("SELECT * FROM client_responses WHERE session_id = ? ORDER BY answered_at ASC")
    .all(sessionId)) as unknown as ClientResponseRow[];
}

export async function createScopeBaseline(params: {
  projectId: string;
  workspaceId: string;
  label: string;
  approvedBy: string;
  actorType: "owner" | "client";
  actorId?: string | null;
  items: Item[];
  briefVersionNumber: number;
  sessionId?: string;
}): Promise<ScopeBaselineRow> {
  const db = getDb();
  const now = nowIso();
  const existingCount = (
    (await db
      .prepare("SELECT COUNT(*) as cnt FROM scope_baselines WHERE project_id = ?")
      .get(params.projectId)) as { cnt: number }
  ).cnt;
  const id = newId("base");
  const versionNumber = Number(existingCount) + 1;

  const approvedSnapshot = params.items
    .filter((i) => i.verified && (i.status === "confirmed" || i.status === "approved"))
    .map((i) => ({
      ...i,
      status: "approved" as const,
    }));

  await db
    .prepare(
      `INSERT INTO scope_baselines(id, project_id, version_number, label, approved_by, brief_version_id, snapshot_items_json, created_at)
     VALUES(?,?,?,?,?,?,?,?)`,
    )
    .run(
      id,
      params.projectId,
      versionNumber,
      params.label,
      params.approvedBy,
      `v${params.briefVersionNumber}`,
      JSON.stringify(approvedSnapshot),
      now,
    );

  await db
    .prepare(
      "INSERT INTO approvals(id, project_id, baseline_id, actor_type, actor_name, decision, note, created_at) VALUES(?,?,?,?,?,?,?,?)",
    )
    .run(
      newId("apr"),
      params.projectId,
      id,
      params.actorType,
      params.approvedBy,
      "approved",
      `Locked scope baseline v${versionNumber} with ${approvedSnapshot.length} confirmed requirements`,
      now,
    );

  if (params.sessionId) {
    await db
      .prepare(
        "UPDATE questionnaire_sessions SET status = 'approved', completed_at = COALESCE(completed_at, ?), approved_at = ? WHERE id = ?",
      )
      .run(now, now, params.sessionId);
  }

  await db
    .prepare("UPDATE projects SET status = 'approved', updated_at = ? WHERE id = ?")
    .run(now, params.projectId);

  await logAudit({
    workspaceId: params.workspaceId,
    projectId: params.projectId,
    actorId: params.actorId ?? null,
    actorType: params.actorType,
    action: "baseline_approved",
    detail: `${params.approvedBy} approved immutable scope baseline v${versionNumber} (${approvedSnapshot.length} items)`,
  });

  return (await db
    .prepare("SELECT * FROM scope_baselines WHERE id = ?")
    .get(id)) as unknown as ScopeBaselineRow;
}

// Amendments can reuse a brief revision. The approval transaction records
// the same timestamp on the original baseline and its questionnaire session.
export async function getQuizApproval(sessionId: string, projectId: string, revision: number) {
  return (await getDb()
    .prepare(
      `
    SELECT b.version_number, b.created_at
    FROM questionnaire_sessions AS q
    JOIN scope_baselines AS b ON b.project_id = q.project_id AND b.created_at = q.approved_at
    WHERE q.id = ? AND q.project_id = ? AND b.brief_version_id = ?
    ORDER BY b.version_number LIMIT 1
  `,
    )
    .get(sessionId, projectId, `v${revision}`)) as
    Pick<ScopeBaselineRow, "version_number" | "created_at"> | undefined;
}

export async function getLatestBaseline(projectId: string): Promise<ScopeBaselineRow | null> {
  const db = getDb();
  const row = (await db
    .prepare("SELECT * FROM scope_baselines WHERE project_id = ? ORDER BY version_number DESC LIMIT 1")
    .get(projectId)) as ScopeBaselineRow | undefined;
  return row ?? null;
}

export async function listBaselines(projectId: string): Promise<ScopeBaselineRow[]> {
  const db = getDb();
  return (await db
    .prepare("SELECT * FROM scope_baselines WHERE project_id = ? ORDER BY version_number DESC")
    .all(projectId)) as unknown as ScopeBaselineRow[];
}

export async function createChangeRequestFromScopeCheck(params: {
  projectId: string;
  workspaceId: string;
  baselineId: string;
  title: string;
  originalRequirement?: string;
  newRequestText: string;
  scopeCheck: ScopeCheckResult;
  requestedBy: string;
  actorId?: string | null;
}): Promise<ChangeRequestRow> {
  const db = getDb();
  const id = newId("cr");
  const now = nowIso();

  await db
    .prepare(
      `INSERT INTO change_requests(id, project_id, baseline_id, title, original_requirement, new_request_text, classification, requested_by, reason, evidence, affected_item_ids_json, affected_deps_json, impact_summary, status, version, created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      id,
      params.projectId,
      params.baselineId,
      params.title,
      params.originalRequirement ?? "",
      params.newRequestText,
      params.scopeCheck.verdict,
      params.requestedBy,
      params.scopeCheck.reason,
      params.scopeCheck.messageSignals.join("; "),
      JSON.stringify(params.scopeCheck.affectedItemIds),
      JSON.stringify(params.scopeCheck.affectedDependencies),
      params.scopeCheck.impactEstimate,
      "proposed",
      1,
      now,
    );

  await logAudit({
    workspaceId: params.workspaceId,
    projectId: params.projectId,
    actorId: params.actorId ?? null,
    actorType: "owner",
    action: "change_request_created",
    detail: `Created Change Request (${params.scopeCheck.verdict}): ${params.title}`,
  });

  return (await db
    .prepare("SELECT * FROM change_requests WHERE id = ?")
    .get(id)) as unknown as ChangeRequestRow;
}

export async function listChangeRequests(projectId: string): Promise<ChangeRequestRow[]> {
  const db = getDb();
  return (await db
    .prepare("SELECT * FROM change_requests WHERE project_id = ? ORDER BY created_at DESC")
    .all(projectId)) as unknown as ChangeRequestRow[];
}

export async function decideChangeRequest(params: {
  changeRequestId: string;
  projectId: string;
  workspaceId: string;
  actorId: string;
  actorName: string;
  status: "proposed" | "awaiting_client" | "accepted" | "rejected";
  reason?: string;
}): Promise<ChangeRequestRow | null> {
  const db = getDb();
  const now = nowIso();
  const decidedAt = params.status === "proposed" ? null : now;
  const res = await db
    .prepare(
      `UPDATE change_requests
       SET status = ?, reason = COALESCE(?, reason), decided_at = ?, version = version + 1
       WHERE id = ? AND project_id = ?`,
    )
    .run(params.status, params.reason ?? null, decidedAt, params.changeRequestId, params.projectId);

  if (res.changes === 0) return null;

  await db
    .prepare(
      "INSERT INTO approvals(id, project_id, change_request_id, actor_type, actor_name, decision, note, created_at) VALUES(?,?,?,?,?,?,?,?)",
    )
    .run(
      newId("apr"),
      params.projectId,
      params.changeRequestId,
      "owner",
      params.actorName,
      params.status,
      params.reason ?? "",
      now,
    );

  await logAudit({
    workspaceId: params.workspaceId,
    projectId: params.projectId,
    actorId: params.actorId,
    actorType: "owner",
    action: "change_request_decided",
    detail: `Change request ${params.changeRequestId} marked ${params.status}`,
  });

  return (await db
    .prepare("SELECT * FROM change_requests WHERE id = ?")
    .get(params.changeRequestId)) as unknown as ChangeRequestRow;
}

export async function getOwnerDashboardAnalytics(workspaceId: string) {
  const db = getDb();
  const rows = await listProjectSummaries(workspaceId);
  const projects = rows.map((row) => row.summary);
  const links = (await db
    .prepare(
      `SELECT qs.status, qs.revoked_at, qs.started_at, qs.expires_at
       FROM questionnaire_sessions qs
       JOIN projects p ON p.id = qs.project_id
       JOIN published_quizzes quiz ON quiz.session_id = qs.id
       WHERE p.workspace_id = ?
         AND (quiz.revision = p.latest_version OR qs.status IN ('completed', 'approved'))
       ORDER BY qs.created_at DESC`,
    )
    .all(workspaceId)) as unknown as Array<
    Pick<QuestionnaireSessionRow, "status" | "revoked_at" | "started_at" | "expires_at">
  >;

  const now = Date.now();
  const in48h = now + 48 * 60 * 60 * 1000;
  const expiringLinks = links.filter(
    (l) =>
      !l.revoked_at &&
      l.status !== "approved" &&
      new Date(l.expires_at).getTime() <= in48h &&
      new Date(l.expires_at).getTime() > now,
  );
  const completedQuizzes = links.filter(
    (l) => l.status === "completed" || l.status === "approved",
  ).length;
  const pendingResponses = links.filter(
    (l) =>
      ["created", "opened", "started", "in_progress"].includes(l.status) &&
      !l.revoked_at &&
      Date.parse(l.expires_at) > now,
  ).length;
  const startedCount = links.filter((l) => l.started_at !== null).length;
  const completionRate = startedCount === 0 ? 0 : Math.round((completedQuizzes / startedCount) * 100);

  const unresolvedCategoryCounts: Record<string, number> = {};
  let totalUnresolvedCritical = 0;
  let totalConflictsResolved = 0;
  for (const { snapshot: snap } of rows) {
    for (const item of snap.items) {
      if (item.status === "missing" || item.status === "unclear" || item.status === "conflict") {
        unresolvedCategoryCounts[item.category] = (unresolvedCategoryCounts[item.category] ?? 0) + 1;
        if (
          item.status === "conflict" ||
          ["Deliverable", "Date/Deadline", "Acceptance/Done", "Responsibility"].includes(item.category)
        ) {
          totalUnresolvedCritical += 1;
        }
      }
    }
    totalConflictsResolved += snap.tensions.filter((t) => t.status !== "unresolved").length;
  }

  const auditLogs = (await db
    .prepare("SELECT * FROM audit_logs WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 20")
    .all(workspaceId)) as unknown as Array<{
    id: string;
    project_id: string | null;
    actor_type: string;
    action: string;
    detail: string;
    created_at: string;
  }>;

  return {
    projects,
    metrics: {
      activeProjects: projects.length,
      pendingResponses,
      completedQuizzes,
      expiringLinksCount: expiringLinks.length,
      unresolvedCriticalCount: totalUnresolvedCritical,
      openChangeRequests: projects.reduce((s, p) => s + p.openChangeRequests, 0),
      approvedBaselines: projects.filter((p) => p.hasBaseline).length,
      completionRate,
      conflictsResolved: totalConflictsResolved,
    },
    unresolvedCategoryCounts,
    auditLogs,
  };
}
