import { atomic } from "@/lib/db";
import { getDb } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getLatestBaseline,
  getLatestSnapshot,
  getProjectForWorkspace,
  logAudit,
  saveSnapshotToProject,
} from "@/lib/db/repositories";
import { composeBrief } from "@/lib/compose/brief";
import { getWorkspace } from "@/lib/security/workspace";
import { readBoundedJson } from "@/lib/security/request-guard";

const BriefActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("edit_line"),
    projectId: z.string().min(1),
    lineId: z.string().min(1),
    text: z.string().trim().min(1).max(2000),
    note: z.string().max(1000).optional(),
  }),
  z.object({
    action: z.literal("restore_line"),
    projectId: z.string().min(1),
    lineId: z.string().min(1),
  }),
  z.object({
    action: z.literal("regenerate"),
    projectId: z.string().min(1),
  }),
  z.object({
    action: z.literal("toggle_checklist"),
    projectId: z.string().min(1),
    version: z.number().optional(),
    checklistId: z.string().min(1),
  }),
]);

export async function POST(req: NextRequest) {
  const workspace = await getWorkspace();

  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  const parsed = BriefActionSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid brief action." },
      { status: 400 },
    );
  }

  const act = parsed.data;
  const project = await getProjectForWorkspace(act.projectId, workspace.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const latest = await getLatestSnapshot(project.id);
  if (!latest) {
    return NextResponse.json({ error: "No brief version found." }, { status: 404 });
  }

  if ("lineId" in act && !latest.brief.some((line) => line.id === act.lineId))
    return NextResponse.json({ error: "Brief line not found." }, { status: 404 });
  const nextSnap = { ...latest, n: latest.n + 1, createdAt: new Date().toISOString() };

  if (act.action === "edit_line") {
    nextSnap.brief = latest.brief.map((b) =>
      b.id === act.lineId
        ? {
            ...b,
            originalText: b.originalText ?? b.text,
            text: act.text,
            note: act.note !== undefined ? act.note : b.note,
            userEdited: true,
          }
        : b,
    );
  } else if (act.action === "restore_line") {
    nextSnap.brief = latest.brief.map((b) =>
      b.id === act.lineId && b.originalText
        ? {
            ...b,
            text: b.originalText,
            originalText: undefined,
            userEdited: false,
          }
        : b,
    );
  } else if (act.action === "regenerate") {
    const hasBase = Boolean(await getLatestBaseline(project.id));
    const composed = composeBrief(latest.requestText, latest.items, latest.questions, {
      dependencies: latest.dependencies,
      hiddenDecisions: latest.hiddenDecisions,
      tensions: latest.tensions,
      acceptanceCriteria: latest.acceptanceCriteria,
      clientApproved: hasBase,
    });
    nextSnap.brief = composed.brief;
    nextSnap.checklist = composed.checklist.map((item) => ({
      ...item,
      checked: latest.checklist.some(
        (old) => old.checked && old.text === item.text && old.sourceItemId === item.sourceItemId,
      ),
    }));
  } else if (act.action === "toggle_checklist") {
    if (
      (act.version && act.version !== latest.n) ||
      !latest.checklist.some((c) => c.id === act.checklistId)
    )
      return NextResponse.json({ error: "Please refresh the list." }, { status: 409 });
    nextSnap.checklist = latest.checklist.map((c) =>
      c.id === act.checklistId ? { ...c, checked: !c.checked } : c,
    );
  }

  return atomic(async () => {
    await saveSnapshotToProject(project.id, nextSnap);
    if (act.action === "toggle_checklist")
      await getDb()
        .prepare(
          "UPDATE published_quizzes SET revision=? WHERE revision=? AND session_id IN (SELECT id FROM questionnaire_sessions WHERE project_id=?)",
        )
        .run(nextSnap.n, latest.n, project.id);
    await logAudit({
      workspaceId: workspace.workspaceId,
      projectId: project.id,
      actorId: workspace.workspaceId,
      actorType: "owner",
      action: `brief_${act.action}`,
      detail: `Brief updated (${act.action}) on v${nextSnap.n}`,
    });

    return NextResponse.json({ snapshot: nextSnap });
  });
}
