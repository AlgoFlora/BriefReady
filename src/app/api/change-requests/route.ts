import {getDb} from "@/lib/db";
import {createQuestionnaireLink} from "@/lib/db/repositories";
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
import { getSessionUser } from "@/lib/security/auth";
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
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const projectId = req.nextUrl.searchParams.get("projectId");
  if (!projectId) {
    return NextResponse.json({ error: "projectId is required." }, { status: 400 });
  }
  const project = getProjectForWorkspace(projectId, user.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  return NextResponse.json({
    baseline: getLatestBaseline(projectId),
    changeRequests: listChangeRequests(projectId),
  });
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  const parsed = CreateCrSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid change request." },
      { status: 400 }
    );
  }

  const project = getProjectForWorkspace(parsed.data.projectId, user.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const baseline = getLatestBaseline(project.id);
  if (!baseline) {
    return NextResponse.json(
      { error: "Approve an initial Scope Baseline before logging Change Requests." },
      { status: 400 }
    );
  }

  const versions = getAllSnapshots(project.id);
  const scopeCheck = checkScopeCreep(
    {
      id: project.id,
      context: {
        role: "freelancer",
        projectType: project.project_type,
        language: project.language,
        projectName: project.name,
      },
      versions: baseline ? versions.filter(v=>"v"+v.n===baseline.brief_version_id).map(v=>({...v,brief:JSON.parse(baseline.snapshot_items_json).map((item:import("@/lib/schema").Item)=>({id:item.id,sourceItemId:item.id,section:item.category,sectionOrder:0,text:item.statement,kind:"confirmed" as const,userEdited:false}))})) : versions,
    },
    parsed.data.newRequestText
  );

  const cr = createChangeRequestFromScopeCheck({
    projectId: project.id,
    workspaceId: user.workspaceId,
    baselineId: baseline.id,
    title: parsed.data.title,
    newRequestText: parsed.data.newRequestText,
    scopeCheck,
    requestedBy: parsed.data.requestedBy,
    actorId: user.userId,
  });

  return NextResponse.json({ changeRequest: cr, scopeCheck }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  const parsed = DecideCrSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid change request decision." }, { status: 400 });
  }

  const project = getProjectForWorkspace(parsed.data.projectId, user.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const cr=listChangeRequests(project.id).find(x=>x.id===parsed.data.changeRequestId);
  if(!cr || cr.status==="accepted" || cr.status==="rejected" || parsed.data.status==="accepted" || (parsed.data.status==="awaiting_client" && cr.baseline_id!==getLatestBaseline(project.id)?.id))
    return NextResponse.json({error:"Review this request against the current baseline before proceeding."},{status:409});
  const updated = decideChangeRequest({
    changeRequestId: parsed.data.changeRequestId,
    projectId: project.id,
    workspaceId: user.workspaceId,
    actorId: user.userId,
    actorName: user.name,
    status: parsed.data.status,
    reason: parsed.data.reason,
  });

  if (!updated) {
    return NextResponse.json({ error: "Change request not found." }, { status: 404 });
  }
  if(updated.status==="awaiting_client"){
    const link=createQuestionnaireLink({projectId:project.id,workspaceId:user.workspaceId,actorId:user.userId,questionOrder:[]});
    getDb().prepare("INSERT INTO change_links VALUES (?,?)").run(link.session.id,updated.id)
    return NextResponse.json({changeRequest:updated,clientPath:"/c/"+link.rawToken})
  }
  return NextResponse.json({ changeRequest: updated });
}
