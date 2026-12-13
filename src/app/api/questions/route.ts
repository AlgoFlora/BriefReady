import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getLatestSnapshot,
  getProjectForWorkspace,
  logAudit,
  saveSnapshotToProject,
} from "@/lib/db/repositories";
import { curateQuestions } from "@/lib/pipeline/stage7";
import { getSessionUser } from "@/lib/security/auth";
import { readBoundedJson } from "@/lib/security/request-guard";

const QuestionsActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update_question"),
    projectId: z.string().min(1),
    questionId: z.string().min(1),
    text: z.string().trim().min(3).max(500).optional(),
    selectedForClient: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("regenerate"),
    projectId: z.string().min(1),
  }),
]);

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  const parsed = QuestionsActionSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid question request." }, { status: 400 });
  }

  const act = parsed.data;
  const project = getProjectForWorkspace(act.projectId, user.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const latest = getLatestSnapshot(project.id);
  if (!latest) {
    return NextResponse.json({ error: "No snapshot found." }, { status: 404 });
  }

  let nextQuestions = latest.questions;
  if (act.action === "update_question") {
    nextQuestions = latest.questions.map((q) => {
      if (q.id !== act.questionId) return q;
      return {
        ...q,
        text: act.text ?? q.text,
        tones: act.text
          ? {
              whatsapp: act.text,
              email: `Could you please clarify: ${act.text}`,
              formal: `To ensure we scope accurately, please confirm: ${act.text}`,
            }
          : q.tones,
        selectedForClient:
          act.selectedForClient !== undefined
            ? act.selectedForClient
            : q.selectedForClient,
      };
    });
  } else if (act.action === "regenerate") {
    nextQuestions = curateQuestions(
      latest.items,
      latest.tensions,
      latest.readings,
      {
        role: "freelancer",
        projectType: project.project_type,
        language: project.language,
        projectName: project.name,
      },
      latest.hiddenDecisions
    );
  }

  const nextSnap = { ...latest, n:latest.n+1, createdAt:new Date().toISOString(), questions: nextQuestions };
  saveSnapshotToProject(project.id, nextSnap);
  logAudit({
    workspaceId: user.workspaceId,
    projectId: project.id,
    actorId: user.userId,
    actorType: "owner",
    action: `questions_${act.action}`,
    detail: `Updated Question Studio (${act.action})`,
  });

  return NextResponse.json({ snapshot: nextSnap });
}

