import { getDb } from "./index";
import {
  sealLink,generateClientLinkToken,
  hashClientToken,
  hashPassword,
  newId,
  verifyPassword,
} from "../security/auth";
import type {
  ClientAnswerInput,
  Item,
  ScopeCheckResult,
  VersionSnapshot,
} from "../schema";

export interface ProjectRow {
  id: string;
  workspace_id: string;
  owner_id: string;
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

export function createUserAndWorkspace(params: {
  email: string;
  name: string;
  password: string;
}): { userId: string; email: string; name: string; workspaceId: string } {
  const db = getDb();
  const normalizedEmail = params.email.trim().toLowerCase();
  const existing = db
    .prepare("SELECT id FROM users WHERE email = ?")
    .get(normalizedEmail) as { id: string } | undefined;
  if (existing) {
    throw new Error("EMAIL_EXISTS");
  }
  const userId = newId("usr");
  const workspaceId = newId("ws");
  const now = nowIso();
  const cleanName = params.name.trim() || normalizedEmail.split("@")[0];

  db.prepare(
    "INSERT INTO users(id, email, name, password_hash, role, created_at) VALUES(?,?,?,?,?,?)"
  ).run(userId, normalizedEmail, cleanName, hashPassword(params.password), "owner", now);

  db.prepare(
    "INSERT INTO workspaces(id, name, owner_id, created_at) VALUES(?,?,?,?)"
  ).run(workspaceId, `${cleanName}'s Workspace`, userId, now);

  db.prepare(
    "INSERT INTO workspace_members(workspace_id, user_id, role, joined_at) VALUES(?,?,?,?)"
  ).run(workspaceId, userId, "owner", now);

  return { userId, email: normalizedEmail, name: cleanName, workspaceId };
}

export function authenticateUser(params: {
  email: string;
  password: string;
}): { userId: string; email: string; name: string; workspaceId: string; role: "owner" | "member" } | null {
  const db = getDb();
  const normalizedEmail = params.email.trim().toLowerCase();
  const user = db
    .prepare("SELECT * FROM users WHERE email = ?")
    .get(normalizedEmail) as
    | { id: string; email: string; name: string; password_hash: string; role: string }
    | undefined;
  if (!user || !verifyPassword(params.password, user.password_hash)) {
    return null;
  }
  const ws = db
    .prepare(
      "SELECT workspace_id, role FROM workspace_members WHERE user_id = ? ORDER BY joined_at ASC LIMIT 1"
    )
    .get(user.id) as { workspace_id: string; role: string } | undefined;
  if (!ws) return null;
  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    workspaceId: ws.workspace_id,
    role: ws.role === "owner" ? "owner" : "member",
  };
}

export function ensureDemoAccount(): {
  userId: string;
  email: string;
  name: string;
  workspaceId: string;
} {
  const db = getDb();
  const demoEmail = "demo@briefready.local";
  const existing = db
    .prepare("SELECT id, email, name FROM users WHERE email = ?")
    .get(demoEmail) as { id: string; email: string; name: string } | undefined;
  if (existing) {
    const ws = db
      .prepare("SELECT workspace_id FROM workspace_members WHERE user_id = ? LIMIT 1")
      .get(existing.id) as { workspace_id: string };
    return {
      userId: existing.id,
      email: existing.email,
      name: existing.name,
      workspaceId: ws.workspace_id,
    };
  }
  return createUserAndWorkspace({
    email: demoEmail,
    name: "Demo Studio",
    password: "BriefReadyDemo!2026",
  });
}

export function logAudit(params: {
  workspaceId?: string | null;
  projectId?: string | null;
  actorId?: string | null;
  actorType: "owner" | "client" | "system";
  action: string;
  detail: string;
  meta?: Record<string, unknown>;
}): void {
  const db = getDb();
  db.prepare(
    "INSERT INTO audit_logs(id, workspace_id, project_id, actor_id, actor_type, action, detail, meta_json, created_at) VALUES(?,?,?,?,?,?,?,?,?)"
  ).run(
    newId("aud"),
    params.workspaceId ?? null,
    params.projectId ?? null,
    params.actorId ?? null,
    params.actorType,
    params.action,
    params.detail,
    JSON.stringify(params.meta ?? {}),
    nowIso()
  );
}

export function createNotification(params: {
  workspaceId: string;
  projectId?: string | null;
  kind: string;
  title: string;
  href: string;
}): void {
  const db = getDb();
  db.prepare(
    "INSERT INTO notifications(id, workspace_id, project_id, kind, title, href, read, created_at) VALUES(?,?,?,?,?,?,0,?)"
  ).run(newId("ntf"), params.workspaceId, params.projectId ?? null, params.kind, params.title, params.href, nowIso());
}

export function createProjectRecord(params: {
  workspaceId: string;
  ownerId: string;
  name: string;
  clientName?: string;
  projectType?: string;
  language?: string;
  originalText: string;
  snapshot: VersionSnapshot;
}): ProjectRow {
  const db = getDb();
  const id = newId("prj");
  const now = nowIso();
  db.prepare(
    `INSERT INTO projects(id, workspace_id, owner_id, name, client_name, project_type, language, status, original_text, latest_version, created_at, updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    id,
    params.workspaceId,
    params.ownerId,
    params.name.trim(),
    (params.clientName ?? "").trim(),
    params.projectType ?? "general",
    params.language ?? "auto",
    params.snapshot.readiness.weightedCoverage >= 75 ? "ready" : "clarifying",
    params.originalText,
    params.snapshot.n,
    now,
    now
  );

  db.prepare(
    "INSERT INTO conversations(id, project_id, source_type, raw_text, masked_text, created_at) VALUES(?,?,?,?,?,?)"
  ).run(
    newId("conv"),
    id,
    "initial_request",
    params.originalText,
    params.snapshot.privacy.maskedText,
    now
  );

  saveSnapshotToProject(id, params.snapshot);

  logAudit({
    workspaceId: params.workspaceId,
    projectId: id,
    actorId: params.ownerId,
    actorType: "owner",
    action: "project_created",
    detail: `Created project "${params.name.trim()}" (${params.snapshot.items.length} items extracted)`,
    meta: { version: params.snapshot.n, mode: params.snapshot.mode },
  });

  return db.prepare("SELECT * FROM projects WHERE id = ?").get(id) as unknown as ProjectRow;
}

export function saveSnapshotToProject(projectId: string, snapshot: VersionSnapshot): void {
  const db = getDb();
  const now = nowIso();

  db.prepare(
    "INSERT OR REPLACE INTO brief_versions(id, project_id, version_number, snapshot_json, created_at) VALUES(?,?,?,?,?)"
  ).run(newId("bv"), projectId, snapshot.n, JSON.stringify(snapshot), snapshot.createdAt || now);

  db.prepare("DELETE FROM requirements WHERE project_id = ?").run(projectId);
  db.prepare("DELETE FROM evidence_records WHERE project_id = ?").run(projectId);
  db.prepare("DELETE FROM requirement_dependencies WHERE project_id = ?").run(projectId);

  const insertReq = db.prepare(
    `INSERT INTO requirements(id, project_id, item_id, category, statement, status, priority, quote, source, offsets_json, media_ref_json, vague_terms_json, reason, origin, verified, confidence, user_edited, owner_note, created_at, updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  );
  const insertEv = db.prepare(
    `INSERT INTO evidence_records(id, project_id, requirement_item_id, source_type, quote, start_offset, end_offset, media_asset_id, verified, created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?)`
  );

  for (const item of snapshot.items) {
    insertReq.run(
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
      item.updatedAt ?? now
    );
    if (item.quote || item.mediaRef) {
      insertEv.run(
        newId("ev"),
        projectId,
        item.id,
        item.source,
        item.quote ?? item.mediaRef?.excerpt ?? item.mediaRef?.filename ?? "",
        item.offsets?.[0] ?? null,
        item.offsets?.[1] ?? null,
        item.mediaRef?.assetId ?? null,
        item.verified ? 1 : 0,
        now
      );
    }
  }

  const insertDep = db.prepare(
    "INSERT INTO requirement_dependencies(id, project_id, source_item_id, target_item_id, relationship, explanation, origin) VALUES(?,?,?,?,?,?,?)"
  );
  for (const dep of snapshot.dependencies ?? []) {
    insertDep.run(
      newId("dep"),
      projectId,
      dep.sourceItemId,
      dep.targetItemId,
      dep.relationship,
      dep.explanation,
      dep.origin
    );
  }

  db.prepare(
    "UPDATE projects SET latest_version = ?, updated_at = ? WHERE id = ?"
  ).run(snapshot.n, now, projectId);
}

export function getProjectForWorkspace(projectId: string, workspaceId: string): ProjectRow | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM projects WHERE id = ? AND workspace_id = ?")
    .get(projectId, workspaceId) as ProjectRow | undefined;
  return row ?? null;
}

export function listProjectsForWorkspace(workspaceId: string): Array<
  ProjectRow & {
    readiness: number;
    reworkRisk: string;
    confirmedCount: number;
    unclearCount: number;
    missingCount: number;
    hasBaseline: boolean;
    activeQuizStatus: string | null;
    openChangeRequests: number;
  }
> {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM projects WHERE workspace_id = ? ORDER BY updated_at DESC")
    .all(workspaceId) as unknown as ProjectRow[];

  return rows.map((p) => {
    const snap = getLatestSnapshot(p.id);
    const baseline = getLatestBaseline(p.id);
    const quiz = db
      .prepare("SELECT status FROM questionnaire_sessions WHERE project_id = ? ORDER BY created_at DESC LIMIT 1")
      .get(p.id) as { status: string } | undefined;
    const openCr = db
      .prepare("SELECT COUNT(*) as cnt FROM change_requests WHERE project_id = ? AND status IN ('proposed','awaiting_client')")
      .get(p.id) as { cnt: number };

    const items = snap?.items ?? [];
    return {
      ...p,
      readiness: snap?.readiness.weightedCoverage ?? 0,
      reworkRisk: snap?.readiness.reworkRisk ?? "High",
      confirmedCount: items.filter((i) => i.status === "confirmed" || i.status === "approved").length,
      unclearCount: items.filter((i) => i.status === "unclear").length,
      missingCount: items.filter((i) => i.status === "missing").length,
      hasBaseline: Boolean(baseline),
      activeQuizStatus: quiz?.status ?? null,
      openChangeRequests: openCr?.cnt ?? 0,
    };
  });
}

export function getLatestSnapshot(projectId: string): VersionSnapshot | null {
  const db = getDb();
  const row = db
    .prepare("SELECT snapshot_json FROM brief_versions WHERE project_id = ? ORDER BY version_number DESC LIMIT 1")
    .get(projectId) as { snapshot_json: string } | undefined;
  if (!row) return null;
  return JSON.parse(row.snapshot_json) as VersionSnapshot;
}

export function getAllSnapshots(projectId: string): VersionSnapshot[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT snapshot_json FROM brief_versions WHERE project_id = ? ORDER BY version_number ASC")
    .all(projectId) as { snapshot_json: string }[];
  return rows.map((r) => JSON.parse(r.snapshot_json) as VersionSnapshot);
}

export function createQuestionnaireLink(params: {
  projectId: string;
  workspaceId: string;
  actorId: string;
  expiresInDays?: number;
  questionOrder: string[];
}): { session: QuestionnaireSessionRow; rawToken: string } {
  const db = getDb();
  const { rawToken, tokenHash, tokenPreview } = generateClientLinkToken();
  const now = nowIso();
  const expiresAt = new Date(
    Date.now() + (params.expiresInDays ?? 14) * 24 * 60 * 60 * 1000
  ).toISOString();
  const id = newId("qss");

  db.prepare(
    `INSERT INTO questionnaire_sessions(id, project_id, token_hash, token_preview, raw_token_encrypted, status, expires_at, current_index, question_order_json, analytics_json, created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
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
    now
  );

  logAudit({
    workspaceId: params.workspaceId,
    projectId: params.projectId,
    actorId: params.actorId,
    actorType: "owner",
    action: "client_link_created",
    detail: `Published client clarification link (${tokenPreview}) expiring ${expiresAt.slice(0, 10)}`,
  });

  const session = db
    .prepare("SELECT * FROM questionnaire_sessions WHERE id = ?")
    .get(id) as unknown as QuestionnaireSessionRow;
  return { session, rawToken };
}

export function getQuestionnaireSessionsForProject(projectId: string): QuestionnaireSessionRow[] {
  const db = getDb();
  return db
    .prepare("SELECT * FROM questionnaire_sessions WHERE project_id = ? ORDER BY created_at DESC")
    .all(projectId) as unknown as QuestionnaireSessionRow[];
}

export function revokeQuestionnaireSession(params: {
  sessionId: string;
  projectId: string;
  workspaceId: string;
  actorId: string;
}): boolean {
  const db = getDb();
  const now = nowIso();
  const res = db
    .prepare("UPDATE questionnaire_sessions SET status = 'revoked', revoked_at = ? WHERE id = ? AND project_id = ?")
    .run(now, params.sessionId, params.projectId);
  if (res.changes > 0) {
    logAudit({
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

export function resolveClientToken(rawToken: string): {
  valid: boolean;
  reason?: "not_found" | "revoked" | "expired";
  session?: QuestionnaireSessionRow;
  project?: ProjectRow;
} {
  const db = getDb();
  const tokenHash = hashClientToken(rawToken);
  const session = db
    .prepare("SELECT * FROM questionnaire_sessions WHERE token_hash = ?")
    .get(tokenHash) as QuestionnaireSessionRow | undefined;

  if (!session) return { valid: false, reason: "not_found" };
  if (session.revoked_at || session.status === "revoked") {
    return { valid: false, reason: "revoked", session };
  }
  if (new Date(session.expires_at).getTime() < Date.now()) {
    return { valid: false, reason: "expired", session };
  }

  const project = db
    .prepare("SELECT * FROM projects WHERE id = ?")
    .get(session.project_id) as ProjectRow | undefined;
  if (!project) return { valid: false, reason: "not_found" };

  return { valid: true, session, project };
}

export function markSessionOpened(session: QuestionnaireSessionRow): QuestionnaireSessionRow {
  const db = getDb();
  const now = nowIso();
  const analytics = JSON.parse(session.analytics_json || "{}") as Record<string, unknown>;
  analytics.views = Number(analytics.views ?? 0) + 1;

  const nextStatus = session.status === "created" ? "opened" : session.status;
  db.prepare(
    "UPDATE questionnaire_sessions SET status = ?, opened_at = COALESCE(opened_at, ?), analytics_json = ? WHERE id = ?"
  ).run(nextStatus, now, JSON.stringify(analytics), session.id);

  return db
    .prepare("SELECT * FROM questionnaire_sessions WHERE id = ?")
    .get(session.id) as unknown as QuestionnaireSessionRow;
}

export function upsertClientResponse(params: {
  sessionId: string;
  projectId: string;
  input: ClientAnswerInput;
  currentIndex: number;
  questionOrder: string[];
}): void {
  const db = getDb();
  const now = nowIso();

  db.prepare(
    `INSERT INTO client_responses(id, session_id, project_id, question_id, answer_value_json, answer_confidence, explanation, attachment_asset_id, answered_at, updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(session_id, question_id) DO UPDATE SET
       answer_value_json = excluded.answer_value_json,
       answer_confidence = excluded.answer_confidence,
       explanation = excluded.explanation,
       attachment_asset_id = excluded.attachment_asset_id,
       updated_at = excluded.updated_at`
  ).run(
    newId("resp"),
    params.sessionId,
    params.projectId,
    params.input.questionId,
    JSON.stringify(params.input.answerValue),
    params.input.answerConfidence,
    params.input.explanation ?? "",
    params.input.attachmentAssetId ?? null,
    now,
    now
  );

  db.prepare(
    `UPDATE questionnaire_sessions
     SET status = CASE WHEN status IN ('created','opened') THEN 'started' ELSE 'in_progress' END,
         started_at = COALESCE(started_at, ?),
         current_index = ?,
         question_order_json = ?
     WHERE id = ?`
  ).run(now, params.currentIndex, JSON.stringify(params.questionOrder), params.sessionId);
}

export function getResponsesForSession(sessionId: string): ClientResponseRow[] {
  const db = getDb();
  return db
    .prepare("SELECT * FROM client_responses WHERE session_id = ? ORDER BY answered_at ASC")
    .all(sessionId) as unknown as ClientResponseRow[];
}

export function createScopeBaseline(params: {
  projectId: string;
  workspaceId: string;
  label: string;
  approvedBy: string;
  actorType: "owner" | "client";
  actorId?: string | null;
  items: Item[];
  briefVersionNumber: number;
  sessionId?: string;
}): ScopeBaselineRow {
  const db = getDb();
  const now = nowIso();
  const existingCount = (
    db
      .prepare("SELECT COUNT(*) as cnt FROM scope_baselines WHERE project_id = ?")
      .get(params.projectId) as { cnt: number }
  ).cnt;
  const id = newId("base");
  const versionNumber = existingCount + 1;

  const approvedSnapshot = params.items
    .filter((i) => i.verified && (i.status === "confirmed" || i.status === "approved"))
    .map((i) => ({
      ...i,
      status: "approved" as const,
    }));

  db.prepare(
    `INSERT INTO scope_baselines(id, project_id, version_number, label, approved_by, brief_version_id, snapshot_items_json, created_at)
     VALUES(?,?,?,?,?,?,?,?)`
  ).run(
    id,
    params.projectId,
    versionNumber,
    params.label,
    params.approvedBy,
    `v${params.briefVersionNumber}`,
    JSON.stringify(approvedSnapshot),
    now
  );

  db.prepare(
    "INSERT INTO approvals(id, project_id, baseline_id, actor_type, actor_name, decision, note, created_at) VALUES(?,?,?,?,?,?,?,?)"
  ).run(
    newId("apr"),
    params.projectId,
    id,
    params.actorType,
    params.approvedBy,
    "approved",
    `Locked scope baseline v${versionNumber} with ${approvedSnapshot.length} confirmed requirements`,
    now
  );

  if (params.sessionId) {
    db.prepare(
      "UPDATE questionnaire_sessions SET status = 'approved', completed_at = COALESCE(completed_at, ?), approved_at = ? WHERE id = ?"
    ).run(now, now, params.sessionId);
  }

  db.prepare("UPDATE projects SET status = 'approved', updated_at = ? WHERE id = ?").run(
    now,
    params.projectId
  );

  logAudit({
    workspaceId: params.workspaceId,
    projectId: params.projectId,
    actorId: params.actorId ?? null,
    actorType: params.actorType,
    action: "baseline_approved",
    detail: `${params.approvedBy} approved immutable scope baseline v${versionNumber} (${approvedSnapshot.length} items)`,
  });

  createNotification({
    workspaceId: params.workspaceId,
    projectId: params.projectId,
    kind: "approval",
    title: `Scope baseline v${versionNumber} approved by ${params.approvedBy}`,
    href: `/projects/${params.projectId}/scope`,
  });

  return db.prepare("SELECT * FROM scope_baselines WHERE id = ?").get(id) as unknown as ScopeBaselineRow;
}

export function getLatestBaseline(projectId: string): ScopeBaselineRow | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM scope_baselines WHERE project_id = ? ORDER BY version_number DESC LIMIT 1")
    .get(projectId) as ScopeBaselineRow | undefined;
  return row ?? null;
}

export function listBaselines(projectId: string): ScopeBaselineRow[] {
  const db = getDb();
  return db
    .prepare("SELECT * FROM scope_baselines WHERE project_id = ? ORDER BY version_number DESC")
    .all(projectId) as unknown as ScopeBaselineRow[];
}

export function createChangeRequestFromScopeCheck(params: {
  projectId: string;
  workspaceId: string;
  baselineId: string;
  title: string;
  originalRequirement?: string;
  newRequestText: string;
  scopeCheck: ScopeCheckResult;
  requestedBy: string;
  actorId?: string | null;
}): ChangeRequestRow {
  const db = getDb();
  const id = newId("cr");
  const now = nowIso();

  db.prepare(
    `INSERT INTO change_requests(id, project_id, baseline_id, title, original_requirement, new_request_text, classification, requested_by, reason, evidence, affected_item_ids_json, affected_deps_json, impact_summary, status, version, created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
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
    now
  );

  logAudit({
    workspaceId: params.workspaceId,
    projectId: params.projectId,
    actorId: params.actorId ?? null,
    actorType: "owner",
    action: "change_request_created",
    detail: `Created Change Request (${params.scopeCheck.verdict}): ${params.title}`,
  });

  return db.prepare("SELECT * FROM change_requests WHERE id = ?").get(id) as unknown as ChangeRequestRow;
}

export function listChangeRequests(projectId: string): ChangeRequestRow[] {
  const db = getDb();
  return db
    .prepare("SELECT * FROM change_requests WHERE project_id = ? ORDER BY created_at DESC")
    .all(projectId) as unknown as ChangeRequestRow[];
}

export function decideChangeRequest(params: {
  changeRequestId: string;
  projectId: string;
  workspaceId: string;
  actorId: string;
  actorName: string;
  status: "proposed" | "awaiting_client" | "accepted" | "rejected";
  reason?: string;
}): ChangeRequestRow | null {
  const db = getDb();
  const now = nowIso();
  const decidedAt = params.status === "proposed" ? null : now;
  const res = db
    .prepare(
      `UPDATE change_requests
       SET status = ?, reason = COALESCE(?, reason), decided_at = ?, version = version + 1
       WHERE id = ? AND project_id = ?`
    )
    .run(params.status, params.reason ?? null, decidedAt, params.changeRequestId, params.projectId);

  if (res.changes === 0) return null;

  db.prepare(
    "INSERT INTO approvals(id, project_id, change_request_id, actor_type, actor_name, decision, note, created_at) VALUES(?,?,?,?,?,?,?,?)"
  ).run(
    newId("apr"),
    params.projectId,
    params.changeRequestId,
    "owner",
    params.actorName,
    params.status,
    params.reason ?? "",
    now
  );

  logAudit({
    workspaceId: params.workspaceId,
    projectId: params.projectId,
    actorId: params.actorId,
    actorType: "owner",
    action: "change_request_decided",
    detail: `Change request ${params.changeRequestId} marked ${params.status}`,
  });

  return db
    .prepare("SELECT * FROM change_requests WHERE id = ?")
    .get(params.changeRequestId) as unknown as ChangeRequestRow;
}

export function getOwnerDashboardAnalytics(workspaceId: string) {
  const db = getDb();
  const projects = listProjectsForWorkspace(workspaceId);
  const links = db
    .prepare(
      `SELECT qs.*, p.name as project_name
       FROM questionnaire_sessions qs
       JOIN projects p ON p.id = qs.project_id
       WHERE p.workspace_id = ?
       ORDER BY qs.created_at DESC`
    )
    .all(workspaceId) as unknown as Array<QuestionnaireSessionRow & { project_name: string }>;

  const now = Date.now();
  const in48h = now + 48 * 60 * 60 * 1000;
  const expiringLinks = links.filter(
    (l) => !l.revoked_at && l.status !== "approved" && new Date(l.expires_at).getTime() <= in48h && new Date(l.expires_at).getTime() > now
  );
  const completedQuizzes = links.filter((l) => l.status === "completed" || l.status === "approved").length;
  const pendingResponses = links.filter((l) => ["created", "opened", "started", "in_progress"].includes(l.status) && !l.revoked_at).length;
  const startedCount = links.filter((l) => l.started_at !== null).length;
  const completionRate = startedCount === 0 ? 0 : Math.round((completedQuizzes / startedCount) * 100);

  const unresolvedCategoryCounts: Record<string, number> = {};
  let totalUnresolvedCritical = 0;
  let totalConflictsResolved = 0;
  for (const p of projects) {
    const snap = getLatestSnapshot(p.id);
    if (!snap) continue;
    for (const item of snap.items) {
      if (item.status === "missing" || item.status === "unclear" || item.status === "conflict") {
        unresolvedCategoryCounts[item.category] = (unresolvedCategoryCounts[item.category] ?? 0) + 1;
        if (item.status === "conflict" || ["Deliverable", "Date/Deadline", "Acceptance/Done", "Responsibility"].includes(item.category)) {
          totalUnresolvedCritical += 1;
        }
      }
    }
    totalConflictsResolved += snap.tensions.filter((t) => t.status !== "unresolved").length;
  }

  const notifications = db
    .prepare("SELECT * FROM notifications WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 12")
    .all(workspaceId) as unknown as Array<{
      id: string;
      project_id: string | null;
      kind: string;
      title: string;
      href: string;
      read: number;
      created_at: string;
    }>;

  const auditLogs = db
    .prepare("SELECT * FROM audit_logs WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 20")
    .all(workspaceId) as unknown as Array<{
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
    expiringLinks,
    notifications,
    auditLogs,
  };
}
