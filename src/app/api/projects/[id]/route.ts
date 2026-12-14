import { atomic } from "@/lib/db";
import { ownerLink, newId } from "@/lib/security/links";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import {
  createScopeBaseline,
  getAllSnapshots,
  getLatestSnapshot,
  getProjectForWorkspace,
  getQuestionnaireSessionsForProject,
  type ClientResponseRow,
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
import { getWorkspace } from "@/lib/security/workspace";
import { readBoundedJson } from "@/lib/security/request-guard";
import { PriorityLevelSchema, StatusSchema } from "@/lib/schema";

const PatchProjectActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update_item"),
    itemId: z.string().min(1),
    statement: z.string().trim().min(1).max(500).optional(),
    status: StatusSchema.optional(),
    priority: PriorityLevelSchema.optional(),
    ownerNote: z.string().max(1000).optional(),
  }),
  z.object({
    action: z.literal("add_comment"),
    itemId: z.string().min(1),
    body: z.string().trim().min(1).max(1000),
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

export async function GET(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const workspace = await getWorkspace();
  const { id } = await context.params;
  const project = await getProjectForWorkspace(id, workspace.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const db = getDb();
  // Only the version comparison page needs the entire history on refresh.
  const compact = _req.nextUrl.searchParams.get("history") === "latest";
  const versions = compact ? [] : await getAllSnapshots(id);
  const latest = compact ? await getLatestSnapshot(id) : (versions.at(-1) ?? null);
  const baselines = await listBaselines(id);
  // Restore active amendment links for this owner after refresh. Their lifetime
  // is tied to the exact approved baseline, separately from discovery quizzes.
  const reviewPaths = new Map<string, string>();
  const invitations = await db
    .prepare(
      `SELECT cl.change_id, s.raw_token_encrypted
    FROM change_links cl JOIN questionnaire_sessions s ON s.id=cl.session_id
    WHERE s.project_id=? AND s.revoked_at IS NULL AND s.expires_at>?
    ORDER BY s.created_at DESC`,
    )
    .all(id, nowIso());
  for (const row of invitations) {
    const token = ownerLink(String(row.raw_token_encrypted));
    if (token && !reviewPaths.has(String(row.change_id)))
      reviewPaths.set(String(row.change_id), "/c/" + token);
  }
  const changeRequests = (await listChangeRequests(id)).map((cr) => ({
    ...cr,
    reviewPath:
      cr.status === "awaiting_client" && cr.baseline_id === baselines[0]?.id
        ? reviewPaths.get(cr.id)
        : undefined,
  }));
  // Change approvals use separate links and must never appear as quiz invites.
  const quizzes = await db
    .prepare(
      "SELECT session_id, revision FROM published_quizzes JOIN questionnaire_sessions ON id = session_id WHERE project_id = ?",
    )
    .all(id);
  const revisions = new Map(quizzes.map((row) => [row.session_id, row.revision]));
  const answers = (await db
    .prepare("SELECT * FROM client_responses WHERE project_id=? ORDER BY answered_at")
    .all(id)) as unknown as ClientResponseRow[];
  const grouped = new Map<string, ClientResponseRow[]>();
  for (const answer of answers) {
    if (!grouped.has(answer.session_id)) grouped.set(answer.session_id, []);
    grouped.get(answer.session_id)!.push(answer);
  }
  const links = (await getQuestionnaireSessionsForProject(id))
    .filter((link) => revisions.has(link.id))
    .map((link) => ({
      id: link.id,
      quizRevision: revisions.get(link.id),
      token_preview: link.token_preview,
      clientToken:
        link.revoked_at || Date.parse(link.expires_at) <= Date.now()
          ? null
          : ownerLink(link.raw_token_encrypted),
      status: link.status,
      created_at: link.created_at,
      expires_at: link.expires_at,
      revoked_at: link.revoked_at,
      responses: grouped.get(link.id) ?? [],
    }));
  const mediaAssets = await db
    .prepare(
      "SELECT id, filename, mime_type, size_bytes, kind, extracted_text, extraction_status, consent_granted, created_at FROM media_assets WHERE project_id = ? ORDER BY created_at DESC",
    )
    .all(id);
  const comments = await db
    .prepare("SELECT * FROM item_comments WHERE project_id = ? ORDER BY created_at ASC")
    .all(id);
  const auditLogs = await db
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

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const workspace = await getWorkspace();
  const { id } = await context.params;
  const project = await getProjectForWorkspace(id, workspace.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  const parsed = PatchProjectActionSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid action payload." },
      { status: 400 },
    );
  }

  const latest = await getLatestSnapshot(id);
  if (!latest) {
    return NextResponse.json({ error: "No snapshot found." }, { status: 404 });
  }

  const act = parsed.data;
  if (
    ("itemId" in act && !latest.items.some((i) => i.id === act.itemId)) ||
    ("tensionId" in act && !latest.tensions.some((t) => t.id === act.tensionId)) ||
    ("criterionId" in act && !latest.acceptanceCriteria.some((c) => c.id === act.criterionId))
  ) {
    return NextResponse.json({ error: "That project detail no longer exists." }, { status: 404 });
  }
  const db = getDb();

  if (act.action === "add_comment") {
    await db
      .prepare(
        "INSERT INTO item_comments(id, project_id, item_id, author_name, author_role, body, created_at) VALUES(?,?,?,?,?,?,?)",
      )
      .run(newId("cmt"), id, act.itemId, workspace.name, "owner", act.body.trim(), nowIso());
    await logAudit({
      workspaceId: workspace.workspaceId,
      projectId: id,
      actorId: workspace.workspaceId,
      actorType: "owner",
      action: "comment_added",
      detail: `Added comment on ${act.itemId}`,
    });
    return NextResponse.json({ ok: true });
  }

  if (act.action === "approve_baseline") {
    if (
      !latest.items.some((i) => i.verified && (i.status === "confirmed" || i.status === "approved")) ||
      latest.items.some((i) => i.status === "conflict")
    )
      return NextResponse.json(
        { error: "Resolve conflicts and confirm at least one detail before saving a baseline." },
        { status: 409 },
      );
    return atomic(async () => {
      const baseline = await createScopeBaseline({
        projectId: id,
        workspaceId: workspace.workspaceId,
        label: act.label,
        approvedBy: workspace.name,
        actorType: "owner",
        actorId: workspace.workspaceId,
        items: latest.items,
        briefVersionNumber: latest.n,
      });
      const updatedSnap = {
        ...latest,
        n: latest.n + 1,
        createdAt: nowIso(),
        readiness: computeReadiness(latest.dimensions, latest.tensions, true),
      };
      await saveSnapshotToProject(id, updatedSnap);
      return NextResponse.json({ baseline, snapshot: updatedSnap });
    });
  }

  let nextItems = latest.items;
  let nextTensions = latest.tensions;
  let nextCriteria = latest.acceptanceCriteria;

  if (act.action === "update_item") {
    nextItems = latest.items.map((item) => {
      if (item.id !== act.itemId) return item;
      const requestedStatus =
        (act.statement && act.statement !== item.statement) ||
        act.status === "approved" ||
        (act.status === "confirmed" && item.status !== "confirmed")
          ? ("proposed" as const)
          : (act.status ?? item.status);
      // Evidence Lock rule: owner cannot promote an item without quote/media to "confirmed" unless tagged userEdited and explicitly set to proposed/owner-edited
      const canConfirm = Boolean(item.quote || item.mediaRef || item.source === "quiz_answer");
      const safeStatus = requestedStatus === "confirmed" && !canConfirm ? "proposed" : requestedStatus;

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
      t.id === act.tensionId ? { ...t, status: act.status, resolutionNote: act.resolutionNote } : t,
    );
  } else if (act.action === "update_criterion") {
    nextCriteria = latest.acceptanceCriteria.map((c) =>
      c.id === act.criterionId ? { ...c, status: act.status } : c,
    );
  }

  const { dimensions } = buildDecisionMapAndGaps(nextItems);
  const dependencies = buildRequirementDependencies(nextItems);
  const hiddenDecisions = discoverHiddenDecisions(nextItems);
  const hasBase = act.action === "update_criterion" && latest.readiness.clientApproved;
  const { brief, checklist } = composeBrief(latest.requestText, nextItems, latest.questions, {
    dependencies,
    hiddenDecisions,
    tensions: nextTensions,
    acceptanceCriteria: nextCriteria,
    clientApproved: hasBase,
  });
  const readiness = computeReadiness(dimensions, nextTensions, hasBase);

  const updatedSnapshot = {
    ...latest,
    n: latest.n + 1,
    createdAt: nowIso(),
    items: nextItems,
    dimensions,
    tensions: nextTensions,
    dependencies,
    hiddenDecisions,
    acceptanceCriteria: nextCriteria,
    brief,
    checklist: checklist.map((c) => ({
      ...c,
      checked: latest.checklist.some(
        (x) => x.checked && x.sourceItemId === c.sourceItemId && x.text === c.text,
      ),
    })),
    readiness: act.action === "update_criterion" ? latest.readiness : readiness,
    quizScore: act.action === "update_criterion" ? latest.quizScore : undefined,
  };

  await saveSnapshotToProject(id, updatedSnapshot);
  await logAudit({
    workspaceId: workspace.workspaceId,
    projectId: id,
    actorId: workspace.workspaceId,
    actorType: "owner",
    action: `project_${act.action}`,
    detail: `Updated ${act.action} on project ${project.name}`,
  });

  return NextResponse.json({ snapshot: updatedSnapshot });
}

export async function DELETE(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const workspace = await getWorkspace();
  const { id } = await context.params;
  const project = await getProjectForWorkspace(id, workspace.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  const db = getDb();
  return atomic(async () => {
    await db
      .prepare("DELETE FROM projects WHERE id = ? AND workspace_id = ?")
      .run(id, workspace.workspaceId);
    await db
      .prepare("DELETE FROM audit_logs WHERE project_id=? AND workspace_id=?")
      .run(id, workspace.workspaceId);
    await logAudit({
      workspaceId: workspace.workspaceId,
      projectId: null,
      actorId: workspace.workspaceId,
      actorType: "owner",
      action: "project_deleted",
      detail: "Deleted a project",
    });
    return NextResponse.json({ deleted: true });
  });
}
