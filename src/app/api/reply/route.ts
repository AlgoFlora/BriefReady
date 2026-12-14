import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getLatestSnapshot,
  getProjectForWorkspace,
  logAudit,
  saveSnapshotToProject,
} from "@/lib/db/repositories";
import { runReplyLoop } from "@/lib/pipeline/stageR";
import { ReplyRequestInputSchema } from "@/lib/schema";
import { getWorkspace } from "@/lib/security/workspace";
import { checkRateLimit, getClientKey } from "@/lib/security/rate-limit";
import { readBoundedJson } from "@/lib/security/request-guard";

const ProjectReplySchema = z.object({
  projectId: z.string().min(1),
  replyText: z.string().trim().min(5).max(10000),
});

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`reply:${getClientKey(req)}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded." }, { status: 429 });
  }

  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  // Mode 1: Persistent project reply (scoped to this browser)
  const projParsed = ProjectReplySchema.safeParse(body.data);
  if (projParsed.success) {
    const workspace = await getWorkspace();
    const project = await getProjectForWorkspace(projParsed.data.projectId, workspace.workspaceId);
    if (!project) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }
    const previous = await getLatestSnapshot(project.id);
    if (!previous) {
      return NextResponse.json({ error: "Project has no versions." }, { status: 400 });
    }
    const nextVersion = await runReplyLoop(
      {
        id: project.id,
        context: {
          role: "freelancer",
          projectType: project.project_type,
          language: project.language,
          projectName: project.name,
        },
        versions: [previous],
      },
      projParsed.data.replyText,
    );
    if ((await getLatestSnapshot(project.id))?.n !== previous.n)
      return NextResponse.json(
        { error: "This project changed while processing the reply. Refresh and retry." },
        { status: 409 },
      );
    await saveSnapshotToProject(project.id, nextVersion);
    await logAudit({
      workspaceId: workspace.workspaceId,
      projectId: project.id,
      actorId: workspace.workspaceId,
      actorType: "owner",
      action: "reply_processed",
      detail: `Processed client reply -> Brief v${nextVersion.n}`,
    });
    return NextResponse.json({ version: nextVersion });
  }

  // Mode 2: Stateless Quick Analysis session reply
  const parsed = ReplyRequestInputSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid reply request." },
      { status: 400 },
    );
  }

  const nextVersion = await runReplyLoop(parsed.data.session, parsed.data.replyText);
  return NextResponse.json({ version: nextVersion });
}
