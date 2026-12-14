import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getLatestSnapshot,
  getProjectForWorkspace,
  logAudit,
  saveSnapshotToProject,
} from "@/lib/db/repositories";
import { curateQuestions } from "@/lib/pipeline/stage7";
import { getWorkspace } from "@/lib/security/workspace";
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
  const workspace = await getWorkspace();
  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  const parsed = QuestionsActionSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid question request." }, { status: 400 });
  }

  const act = parsed.data;
  const project = await getProjectForWorkspace(act.projectId, workspace.workspaceId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const latest = await getLatestSnapshot(project.id);
  if (!latest) {
    return NextResponse.json({ error: "No snapshot found." }, { status: 404 });
  }

  let nextQuestions = latest.questions;
  if (act.action === "update_question") {
    if (!latest.questions.some((q) => q.id === act.questionId))
      return NextResponse.json({ error: "Question not found." }, { status: 404 });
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
          act.selectedForClient !== undefined ? act.selectedForClient : q.selectedForClient,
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
      latest.hiddenDecisions,
    );
  }

  const nextSnap = {
    ...latest,
    n: latest.n + 1,
    createdAt: new Date().toISOString(),
    questions: nextQuestions,
  };
  await saveSnapshotToProject(project.id, nextSnap);
  await logAudit({
    workspaceId: workspace.workspaceId,
    projectId: project.id,
    actorId: workspace.workspaceId,
    actorType: "owner",
    action: `questions_${act.action}`,
    detail: `Updated Question Studio (${act.action})`,
  });

  return NextResponse.json({ snapshot: nextSnap });
}
