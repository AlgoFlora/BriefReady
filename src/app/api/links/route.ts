import {getDb} from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createQuestionnaireLink,
  getLatestSnapshot,
  getProjectForWorkspace,
  getQuestionnaireSessionsForProject,
  revokeQuestionnaireSession,
} from "@/lib/db/repositories";
import { getSessionUser } from "@/lib/security/auth";
import { readBoundedJson } from "@/lib/security/request-guard";

const CreateLinkSchema = z.object({
  projectId: z.string().min(1),
  expiresInDays: z.number().int().min(1).max(90).default(14),
  edits: z.record(z.string().trim().min(4).max(500)).default({}),
  selectedQuestionIds: z.array(z.string()).optional(),
});

const RevokeLinkSchema = z.object({
  projectId: z.string().min(1),
  sessionId: z.string().min(1),
});

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const projectId = req.nextUrl.searchParams.get("projectId");
  if (!projectId) {
    return NextResponse.json({ error: "projectId query parameter required." }, { status: 400 });
  }
  const project = getProjectForWorkspace(projectId, user.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  const links = getQuestionnaireSessionsForProject(projectId);
  return NextResponse.json({ links });
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  const parsed = CreateLinkSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid link creation request." }, { status: 400 });
  }

  const project = getProjectForWorkspace(parsed.data.projectId, user.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const latest = getLatestSnapshot(project.id);
  const questionOrder =
    parsed.data.selectedQuestionIds
      ? parsed.data.selectedQuestionIds
      : (latest?.questions ?? []).filter((q) => q.selectedForClient !== false).map((q) => q.id);

  const questions = latest?.questions.filter(q=>questionOrder.includes(q.id)).map(q=>({...q,text:parsed.data.edits[q.id] || q.text,selectedForClient:true}));
  if(!latest || !questions?.length) return NextResponse.json({error:"Choose a question first."},{status:400});
  const { session, rawToken } = createQuestionnaireLink({
    projectId: project.id,
    workspaceId: user.workspaceId,
    actorId: user.userId,
    expiresInDays: parsed.data.expiresInDays,
    questionOrder,
  });

  getDb().prepare("INSERT INTO published_quizzes VALUES (?,?,?)").run(session.id,JSON.stringify({...latest,questions}),latest.n);
  return NextResponse.json(
    {
      session,
      token: rawToken,
      clientPath: `/c/${rawToken}`,
    },
    { status: 201 }
  );
}

export async function DELETE(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  const parsed = RevokeLinkSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid revoke payload." }, { status: 400 });
  }

  const project = getProjectForWorkspace(parsed.data.projectId, user.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const ok = revokeQuestionnaireSession({
    sessionId: parsed.data.sessionId,
    projectId: project.id,
    workspaceId: user.workspaceId,
    actorId: user.userId,
  });
  return NextResponse.json({ revoked: ok });
}

