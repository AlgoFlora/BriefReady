import {ownerLink} from "@/lib/security/auth";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import {
  createScopeBaseline,
  getAllSnapshots,
  getLatestBaseline,
  getLatestSnapshot,
  getProjectForWorkspace,
  getQuestionnaireSessionsForProject,
  getResponsesForSession,
  listBaselines,
  listChangeRequests,
  logAudit,
  nowIso,
  saveSnapshotToProject,
} from "@/lib/db/repositories";
import { composeBrief } from "@/lib/compose/brief";
import { computeReadiness } from "@/lib/pipeline/stage9";
import { buildDecisionMapAndGaps } from "@/lib/pipeline/stage5";
import { buildRequirementDependencies, discoverHiddenDecisions } from "@/lib/rules/dependencies";
import { newId, getSessionUser } from "@/lib/security/auth";
import { readBoundedJson } from "@/lib/security/request-guard";
import { PriorityLevelSchema, StatusSchema } from "@/lib/schema";

const PatchProjectActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update_item"),
    itemId: z.string().min(1),
    statement: z.string().min(1).max(500).optional(),
    status: StatusSchema.optional(),
    priority: PriorityLevelSchema.optional(),
    ownerNote: z.string().max(1000).optional(),
  }),
  z.object({
    action: z.literal("add_comment"),
    itemId: z.string().min(1),
    body: z.string().min(1).max(1000),
  }),
  z.object({
    action: z.literal("resolve_tension"),
    tensionId: z.string().min(1),
    status: z.enum(["unresolved", "resolved", "tradeoff"]),
    resolutionNote: z.string().max(1000).optional(),
  }),
  z.object({
    action: z.literal("update_criterion"),
    criterionId: z.string().min(1),
    status: z.enum(["pending", "passed", "failed"]),
  }),
  z.object({
    action: z.literal("approve_baseline"),
    label: z.string().min(1).max(100),
  }),
]);

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const { id } = await context.params;
  const project = getProjectForWorkspace(id, user.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const db = getDb();
  const versions = getAllSnapshots(id);
  const latest = versions[versions.length - 1] ?? null;
  const baselines = listBaselines(id);
  const changeRequests = listChangeRequests(id);
  const links = getQuestionnaireSessionsForProject(id).map((s) => ({
    ...s, quizRevision:db.prepare("SELECT revision FROM published_quizzes WHERE session_id=?").get(s.id)?.revision, raw_token_encrypted:ownerLink(s.raw_token_encrypted),
    responses: getResponsesForSession(s.id),
  }));
  const mediaAssets = db
    .prepare("SELECT id, filename, mime_type, size_bytes, kind, extracted_text, extraction_status, consent_granted, created_at FROM media_assets WHERE project_id = ? ORDER BY created_at DESC")
    .all(id);
  const comments = db
    .prepare("SELECT * FROM item_comments WHERE project_id = ? ORDER BY created_at ASC")
    .all(id);
  const auditLogs = db
    .prepare("SELECT * FROM audit_logs WHERE project_id = ? ORDER BY created_at DESC LIMIT 40")
    .all(id);

  return NextResponse.json({
    project,
    latest,
    versions,
    baselines,
    latestBaseline: baselines[0] ?? null,
    changeRequests,
    links,
    mediaAssets,
    comments,
    auditLogs,
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const { id } = await context.params;
  const project = getProjectForWorkspace(id, user.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  const parsed = PatchProjectActionSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid action payload." },
      { status: 400 }
    );
  }

  const latest = getLatestSnapshot(id);
  if (!latest) {
    return NextResponse.json({ error: "No snapshot found." }, { status: 404 });
  }

  const act = parsed.data;
  const db = getDb();

  if (act.action === "add_comment") {
    db.prepare(
      "INSERT INTO item_comments(id, project_id, item_id, author_name, author_role, body, created_at) VALUES(?,?,?,?,?,?,?)"
    ).run(newId("cmt"), id, act.itemId, user.name, "owner", act.body.trim(), nowIso());
    logAudit({
      workspaceId: user.workspaceId,
      projectId: id,
      actorId: user.userId,
      actorType: "owner",
      action: "comment_added",
      detail: `Added comment on ${act.itemId}`,
    });
    return NextResponse.json({ ok: true });
  }

  if (act.action === "approve_baseline") {
    const baseline = createScopeBaseline({
      projectId: id,
      workspaceId: user.workspaceId,
      label: act.label,
      approvedBy: user.name,
      actorType: "owner",
      actorId: user.userId,
      items: latest.items,
      briefVersionNumber: latest.n,
    });
    const updatedSnap = {
      ...latest,
      readiness: computeReadiness(latest.dimensions, latest.tensions, true),
    };
    saveSnapshotToProject(id, updatedSnap);
    return NextResponse.json({ baseline, snapshot: updatedSnap });
  }

  let nextItems = latest.items;
  let nextTensions = latest.tensions;
  let nextCriteria = latest.acceptanceCriteria;

  if (act.action === "update_item") {
    nextItems = latest.items.map((item) => {
      if (item.id !== act.itemId) return item;
      const requestedStatus = act.statement && act.statement!==item.statement || act.status==="approved" || act.status==="confirmed" && item.status!=="confirmed" ? "proposed" as const : act.status ?? item.status;
      // Evidence Lock rule: owner cannot promote an item without quote/media to "confirmed" unless tagged userEdited and explicitly set to proposed/owner-edited
      const canConfirm = Boolean(item.quote || item.mediaRef || item.source === "quiz_answer");
      const safeStatus =
        requestedStatus === "confirmed" && !canConfirm ? "proposed" : requestedStatus;

      return {
        ...item,
        statement: act.statement ?? item.statement,
        status: safeStatus,
        priority: act.priority ?? item.priority,
        ownerNote: act.ownerNote ?? item.ownerNote,
        userEdited: true,
        updatedAt: nowIso(),
        reason:
          requestedStatus === "confirmed" && !canConfirm
            ? "Owner edited (marked Proposed because no verbatim client quote exists yet)"
            : item.reason,
      };
    });
  } else if (act.action === "resolve_tension") {
    nextTensions = latest.tensions.map((t) =>
      t.id === act.tensionId
        ? { ...t, status: act.status, resolutionNote: act.resolutionNote }
        : t
    );
  } else if (act.action === "update_criterion") {
    nextCriteria = latest.acceptanceCriteria.map((c) =>
      c.id === act.criterionId ? { ...c, status: act.status } : c
    );
  }

  const { dimensions } = buildDecisionMapAndGaps(nextItems);
  const dependencies = buildRequirementDependencies(nextItems);
  const hiddenDecisions = discoverHiddenDecisions(nextItems);
  const hasBase = act.action==="update_criterion" && latest.readiness.clientApproved;
  const { brief, checklist } = composeBrief(latest.requestText, nextItems, latest.questions, {
    dependencies,
    hiddenDecisions,
    tensions: nextTensions,
    acceptanceCriteria: nextCriteria,
    clientApproved: hasBase,
  });
  const readiness = computeReadiness(dimensions, nextTensions, hasBase);

  const updatedSnapshot = {
    ...latest, n:latest.n+1,createdAt:nowIso(),
    items: nextItems,
    dimensions,
    tensions: nextTensions,
    dependencies,
    hiddenDecisions,
    acceptanceCriteria: nextCriteria,
    brief,
    checklist:checklist.map(c=>({...c,checked:latest.checklist.some(x=>x.checked&&x.sourceItemId===c.sourceItemId&&x.text===c.text)})),
    readiness:act.action==="update_criterion"?latest.readiness:readiness,
    quizScore:act.action==="update_criterion"?latest.quizScore:undefined,
  };

  saveSnapshotToProject(id, updatedSnapshot);
  logAudit({
    workspaceId: user.workspaceId,
    projectId: id,
    actorId: user.userId,
    actorType: "owner",
    action: `project_${act.action}`,
    detail: `Updated ${act.action} on project ${project.name}`,
  });

  return NextResponse.json({ snapshot: updatedSnapshot });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const { id } = await context.params;
  const project = getProjectForWorkspace(id, user.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  const db = getDb();
  db.prepare("DELETE FROM projects WHERE id = ? AND workspace_id = ?").run(
    id,
    user.workspaceId
  );
  logAudit({
    workspaceId: user.workspaceId,
    projectId: null,
    actorId: user.userId,
    actorType: "owner",
    action: "project_deleted",
    detail: `Deleted project "${project.name}"`,
  });
  return NextResponse.json({ deleted: true });
}
