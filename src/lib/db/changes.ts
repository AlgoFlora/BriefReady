import { getDb, atomic } from "./index";
import {
  createScopeBaseline,
  getLatestBaseline,
  listChangeRequests,
  logAudit,
  nowIso,
  type ProjectRow,
  type QuestionnaireSessionRow,
} from "./repositories";
import { ItemSchema, type Item } from "../schema";
import { newId } from "../security/links";

export async function changeReview(session: QuestionnaireSessionRow) {
  const row = await getDb()
    .prepare("SELECT change_id FROM change_links WHERE session_id=?")
    .get(session.id);
  if (!row) return null;
  const change = (await listChangeRequests(session.project_id)).find((x) => x.id === row.change_id);
  if (!change) throw Error("Missing change");
  const baseline = await getLatestBaseline(session.project_id);
  const active = change.status === "awaiting_client" && baseline?.id === change.baseline_id;
  const scope: Item[] = active ? JSON.parse(baseline!.snapshot_items_json) : [];
  return { change, baseline, active, scope };
}

export async function recordChange(
  session: QuestionnaireSessionRow,
  project: ProjectRow,
  accept: boolean,
  name: string,
) {
  const db = getDb();
  return atomic(async () => {
    const review = await changeReview(session);
    if (!review?.active || !review.baseline) {
      return false;
    }
    const { change, baseline, scope } = review;
    const decision = accept ? "accepted" : "rejected";
    const now = nowIso();
    await db
      .prepare("UPDATE change_requests SET status=?, decided_at=?, version=version+1 WHERE id=?")
      .run(decision, now, change.id);
    await db
      .prepare("UPDATE questionnaire_sessions SET status=?,completed_at=? WHERE id=?")
      .run(accept ? "approved" : "completed", now, session.id);
    await db
      .prepare(
        "INSERT INTO approvals(id,project_id,change_request_id,actor_type,actor_name,decision,note,created_at) VALUES(?,?,?,?,?,?,?,?)",
      )
      .run(newId("apr"), project.id, change.id, "client", name, decision, "Change review", now);
    if (accept) {
      const item = ItemSchema.parse({
        id: change.id,
        category: "Constraint",
        statement: change.new_request_text,
        quote: change.new_request_text,
        source: "reply",
        status: "approved",
        reason: "Client approved this amendment",
        origin: "client",
        verified: true,
        confidence: 1,
        createdAt: now,
      });
      await createScopeBaseline({
        projectId: project.id,
        workspaceId: project.workspace_id,
        items: [...scope, item],
        briefVersionNumber: Number(baseline.brief_version_id.slice(1)),
        approvedBy: name,
        actorType: "client",
        label: "Amendment · " + change.title,
        sessionId: session.id,
      });
    }
    await logAudit({
      workspaceId: project.workspace_id,
      projectId: project.id,
      actorType: "client",
      action: "change_" + decision,
      detail: change.id,
    });

    return true;
  });
}
