import { atomic } from "@/lib/db";
import { getDb } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createQuestionnaireLink,
  getLatestSnapshot,
  getProjectForWorkspace,
  getQuestionnaireSessionsForProject,
  revokeQuestionnaireSession,
} from "@/lib/db/repositories";
import { getWorkspace } from "@/lib/security/workspace";
import { readBoundedJson } from "@/lib/security/request-guard";

function publicSession(session: Awaited<ReturnType<typeof getQuestionnaireSessionsForProject>>[number]) {
  const { id, token_preview, status, created_at, expires_at, revoked_at } = session;
  return { id, token_preview, status, created_at, expires_at, revoked_at };
}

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
  const workspace = await getWorkspace();
  const projectId = req.nextUrl.searchParams.get("projectId");
  if (!projectId) {
    return NextResponse.json({ error: "projectId query parameter required." }, { status: 400 });
  }
  const project = await getProjectForWorkspace(projectId, workspace.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  const links = await getQuestionnaireSessionsForProject(projectId);
  return NextResponse.json({ links: links.map(publicSession) });
}

export async function POST(req: NextRequest) {
  const workspace = await getWorkspace();
  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  const parsed = CreateLinkSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid link creation request." }, { status: 400 });
  }

  const project = await getProjectForWorkspace(parsed.data.projectId, workspace.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const latest = await getLatestSnapshot(project.id);
  const questionOrder = parsed.data.selectedQuestionIds
    ? parsed.data.selectedQuestionIds
    : (latest?.questions ?? []).filter((q) => q.selectedForClient !== false).map((q) => q.id);

  const questions = latest?.questions
    .filter((q) => questionOrder.includes(q.id))
    .map((q) => ({ ...q, text: parsed.data.edits[q.id] || q.text, selectedForClient: true }));
  if (!latest || !questions?.length)
    return NextResponse.json({ error: "Choose a question first." }, { status: 400 });
  if (questions.length !== questionOrder.length) {
    return NextResponse.json(
      { error: "Questions changed. Refresh and select them again." },
      { status: 400 },
    );
  }
  return atomic(async () => {
    const { session, rawToken } = await createQuestionnaireLink({
      projectId: project.id,
      workspaceId: workspace.workspaceId,
      actorId: workspace.workspaceId,
      expiresInDays: parsed.data.expiresInDays,
      questionOrder,
    });

    await getDb()
      .prepare("INSERT INTO published_quizzes VALUES (?,?,?)")
      .run(session.id, JSON.stringify({ ...latest, questions }), latest.n);
    return NextResponse.json(
      {
        session: publicSession(session),
        token: rawToken,
        clientPath: `/c/${rawToken}`,
      },
      { status: 201 },
    );
  });
}

export async function DELETE(req: NextRequest) {
  const workspace = await getWorkspace();
  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  const parsed = RevokeLinkSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid revoke payload." }, { status: 400 });
  }

  const project = await getProjectForWorkspace(parsed.data.projectId, workspace.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const ok = await revokeQuestionnaireSession({
    sessionId: parsed.data.sessionId,
    projectId: project.id,
    workspaceId: workspace.workspaceId,
    actorId: workspace.workspaceId,
  });
  if (!ok) return NextResponse.json({ error: "Quiz link not found." }, { status: 404 });
  return NextResponse.json({ revoked: true });
}
