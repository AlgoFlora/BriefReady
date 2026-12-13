import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getAllSnapshots,
  getProjectForWorkspace,
  logAudit,
  saveSnapshotToProject,
} from "@/lib/db/repositories";
import { runReplyLoop } from "@/lib/pipeline/stageR";
import { ReplyRequestInputSchema } from "@/lib/schema";
import { getSessionUser } from "@/lib/security/auth";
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

  // Mode 1: Persistent project reply (requires auth + ownership)
  const projParsed = ProjectReplySchema.safeParse(body.data);
  if (projParsed.success) {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    const project = getProjectForWorkspace(projParsed.data.projectId, user.workspaceId);
    if (!project) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }
    const versions = getAllSnapshots(project.id);
    if (versions.length === 0) {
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
        versions,
      },
      projParsed.data.replyText
    );
    saveSnapshotToProject(project.id, nextVersion);
    logAudit({
      workspaceId: user.workspaceId,
      projectId: project.id,
      actorId: user.userId,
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
      { status: 400 }
    );
  }

  const nextVersion = await runReplyLoop(parsed.data.session, parsed.data.replyText);
  return NextResponse.json({ version: nextVersion });
}
