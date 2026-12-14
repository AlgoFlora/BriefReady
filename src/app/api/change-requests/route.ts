import { atomic, getDb } from "@/lib/db";
import { createQuestionnaireLink } from "@/lib/db/repositories";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createChangeRequestFromScopeCheck,
  decideChangeRequest,
  getAllSnapshots,
  getLatestBaseline,
  getProjectForWorkspace,
  listChangeRequests,
} from "@/lib/db/repositories";
import { checkScopeCreep } from "@/lib/pipeline/stageR";
import { getWorkspace } from "@/lib/security/workspace";
import { readBoundedJson } from "@/lib/security/request-guard";

const CreateCrSchema = z.object({
  projectId: z.string().min(1),
  title: z.string().trim().min(2).max(120),
  newRequestText: z.string().trim().min(5).max(5000),
  requestedBy: z.string().trim().max(80).default("client"),
});

const DecideCrSchema = z.object({
  projectId: z.string().min(1),
  changeRequestId: z.string().min(1),
  status: z.enum(["proposed", "awaiting_client", "accepted", "rejected"]),
  reason: z.string().max(1000).optional(),
});

export async function GET(req: NextRequest) {
  const workspace = await getWorkspace();
  const projectId = req.nextUrl.searchParams.get("projectId");
  if (!projectId) {
    return NextResponse.json({ error: "projectId is required." }, { status: 400 });
  }
  const project = await getProjectForWorkspace(projectId, workspace.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  return NextResponse.json({
    baseline: await getLatestBaseline(projectId),
    changeRequests: await listChangeRequests(projectId),
  });
}

export async function POST(req: NextRequest) {
  const workspace = await getWorkspace();
  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  const parsed = CreateCrSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid change request." },
      { status: 400 },
    );
  }

  const project = await getProjectForWorkspace(parsed.data.projectId, workspace.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const baseline = await getLatestBaseline(project.id);
  if (!baseline) {
    return NextResponse.json(
      { error: "Approve an initial Scope Baseline before logging Change Requests." },
      { status: 400 },
    );
  }

  const versions = await getAllSnapshots(project.id);
  const scopeCheck = checkScopeCreep(
    {
      id: project.id,
      context: {
        role: "freelancer",
        projectType: project.project_type,
        language: project.language,
        projectName: project.name,
      },
      versions: baseline
        ? versions
            .filter((v) => "v" + v.n === baseline.brief_version_id)
            .map((v) => ({
              ...v,
              brief: JSON.parse(baseline.snapshot_items_json).map(
                (item: import("@/lib/schema").Item) => ({
                  id: item.id,
                  sourceItemId: item.id,
                  section: item.category,
                  sectionOrder: 0,
                  text: item.statement,
                  kind: "confirmed" as const,
                  userEdited: false,
                }),
              ),
            }))
        : versions,
    },
    parsed.data.newRequestText,
  );

  const cr = await createChangeRequestFromScopeCheck({
    projectId: project.id,
    workspaceId: workspace.workspaceId,
    baselineId: baseline.id,
    title: parsed.data.title,
    newRequestText: parsed.data.newRequestText,
    scopeCheck,
    requestedBy: parsed.data.requestedBy,
    actorId: workspace.workspaceId,
  });

  return NextResponse.json({ changeRequest: cr, scopeCheck }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const workspace = await getWorkspace();
  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  const parsed = DecideCrSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid change request decision." }, { status: 400 });
  }

  const project = await getProjectForWorkspace(parsed.data.projectId, workspace.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const cr = (await listChangeRequests(project.id)).find((x) => x.id === parsed.data.changeRequestId);
  if (
    !cr ||
    cr.status === "accepted" ||
    cr.status === "rejected" ||
    parsed.data.status === "accepted" ||
    (parsed.data.status === "awaiting_client" &&
      cr.baseline_id !== (await getLatestBaseline(project.id))?.id)
  )
    return NextResponse.json(
      { error: "Review this request against the current baseline before proceeding." },
      { status: 409 },
    );
  return atomic(async () => {
    // A replacement invite supersedes the earlier link for this decision.
    await getDb()
      .prepare(
        `UPDATE questionnaire_sessions SET revoked_at=?,status='revoked'
    WHERE id IN (SELECT session_id FROM change_links WHERE change_id=?) AND revoked_at IS NULL`,
      )
      .run(new Date().toISOString(), cr.id);
    const updated = await decideChangeRequest({
      changeRequestId: parsed.data.changeRequestId,
      projectId: project.id,
      workspaceId: workspace.workspaceId,
      actorId: workspace.workspaceId,
      actorName: workspace.name,
      status: parsed.data.status,
      reason: parsed.data.reason,
    });

    if (!updated) {
      return NextResponse.json({ error: "Change request not found." }, { status: 404 });
    }
    if (updated.status === "awaiting_client") {
      const link = await createQuestionnaireLink({
        projectId: project.id,
        workspaceId: workspace.workspaceId,
        actorId: workspace.workspaceId,
        questionOrder: [],
      });
      await getDb().prepare("INSERT INTO change_links VALUES (?,?)").run(link.session.id, updated.id);
      return NextResponse.json({ changeRequest: updated, clientPath: "/c/" + link.rawToken });
    }
    return NextResponse.json({ changeRequest: updated });
  });
}
