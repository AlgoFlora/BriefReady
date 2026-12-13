import { composeBrief } from "../compose/brief";
import { rebuildSnapshotAfterQuiz } from "../quiz/engine";
import {
  buildRequirementDependencies,
  discoverHiddenDecisions,
  generateAcceptanceCriteria,
} from "../rules/dependencies";
import {
  VersionSnapshotSchema,
  type ClientAnswerInput,
  type ContextConfig,
  type Item,
  type Question,
  type ReplyDiff,
  type ScopeCheckResult,
  type Session,
  type VersionSnapshot,
} from "../schema";
import { preprocessInput } from "./stage0";
import { runSignalScan } from "./stage1";
import { extractDeterministicCandidates } from "./stage2";
import { verifyItems } from "./stage3";
import { applyCritic } from "./stage4";
import { buildDecisionMapAndGaps } from "./stage5";
import { generateExpectationReadings } from "./stage6";
import { curateQuestions } from "./stage7";
import { computeReadiness } from "./stage9";

export function runLocalDeterministicReview(
  rawText: string,
  context: ContextConfig = { role: "freelancer", projectType: "general", language: "auto" }
): VersionSnapshot {
  const prep = preprocessInput(rawText, "request");
  const signals = runSignalScan(prep);
  const candidates = extractDeterministicCandidates(prep, "request");
  const verified = verifyItems(candidates, prep, signals, 1);
  const critic = applyCritic(verified.items, prep);
  const { dimensions, itemsWithMissing } = buildDecisionMapAndGaps(
    critic.items,
    critic.gapCategories
  );
  const dependencies = buildRequirementDependencies(itemsWithMissing);
  const hiddenDecisions = discoverHiddenDecisions(itemsWithMissing);
  const readings = generateExpectationReadings(itemsWithMissing);
  const questions = curateQuestions(
    itemsWithMissing,
    critic.tensions,
    readings,
    context,
    hiddenDecisions
  );
  const acceptanceCriteria = generateAcceptanceCriteria(itemsWithMissing);
  const { brief, checklist } = composeBrief(rawText, itemsWithMissing, questions, {
    dependencies,
    hiddenDecisions,
    tensions: critic.tensions,
    acceptanceCriteria,
    clientApproved: false,
  });
  const readiness = computeReadiness(dimensions, critic.tensions, false);

  return VersionSnapshotSchema.parse({
    n: 1,
    createdAt: new Date().toISOString(),
    requestText: rawText,
    spans: prep.spans,
    privacy: prep.privacy,
    items: itemsWithMissing,
    dimensions,
    tensions: critic.tensions,
    dependencies,
    hiddenDecisions,
    readings,
    brief,
    checklist,
    acceptanceCriteria,
    questions,
    verifyReport: {
      ...verified.report,
      downgraded: verified.report.downgraded + critic.downgradeCount,
    },
    readiness,
    mode: "deterministic-fallback",
  });
}

export function runLocalQuizStep(params: {
  snapshot: VersionSnapshot;
  context: ContextConfig;
  responses: ClientAnswerInput[];
}): VersionSnapshot {
  return rebuildSnapshotAfterQuiz({
    prevSnapshot: params.snapshot,
    context: params.context,
    responses: params.responses,
    clientApproved: false,
  });
}

export function runLocalReplyLoop(
  session: Session,
  replyText: string
): VersionSnapshot {
  const prev = session.versions[session.versions.length - 1];
  const replyPrep = preprocessInput(replyText, "reply");
  const replySignals = runSignalScan(replyPrep);
  const candidates = extractDeterministicCandidates(replyPrep, "reply");
  const maxId = prev.items.reduce((m, i) => {
    const num = Number(i.id.replace(/\D/g, ""));
    return !Number.isNaN(num) && num > m ? num : m;
  }, 0);
  const verifiedReply = verifyItems(candidates, replyPrep, replySignals, maxId + 1);

  const confirmedCategories = new Set(
    verifiedReply.items.filter((i) => i.status === "confirmed").map((i) => i.category)
  );
  const resolvedItemIds: string[] = [];
  const retainedPrev: Item[] = [];
  for (const prevItem of prev.items) {
    if (
      (prevItem.status === "missing" || prevItem.status === "unclear") &&
      confirmedCategories.has(prevItem.category)
    ) {
      resolvedItemIds.push(prevItem.id);
    } else if (prevItem.status !== "missing") {
      retainedPrev.push(prevItem);
    }
  }

  const combinedPrep = preprocessInput(
    `${prev.requestText}\n\n[Client Reply]\n${replyText}`,
    "request"
  );
  const critic = applyCritic([...retainedPrev, ...verifiedReply.items], combinedPrep);
  const { dimensions, itemsWithMissing } = buildDecisionMapAndGaps(
    critic.items,
    critic.gapCategories
  );
  const dependencies = buildRequirementDependencies(itemsWithMissing);
  const hiddenDecisions = discoverHiddenDecisions(itemsWithMissing);
  const readings = generateExpectationReadings(itemsWithMissing);
  const openQ = curateQuestions(
    itemsWithMissing,
    critic.tensions,
    readings,
    session.context,
    hiddenDecisions
  );
  const resolvedSet = new Set(resolvedItemIds);
  const resolvedQ: Question[] = prev.questions
    .filter((q) => q.linkedItemIds.some((id) => resolvedSet.has(id)))
    .map((q) => ({ ...q, answerStatus: "resolved", resolved: true }));
  const mergedQuestions = [
    ...openQ.filter((oq) => !resolvedQ.some((rq) => rq.text === oq.text)),
    ...resolvedQ,
  ].slice(0, 12);

  const acceptanceCriteria = generateAcceptanceCriteria(itemsWithMissing);
  const { brief, checklist } = composeBrief(
    prev.requestText,
    itemsWithMissing,
    mergedQuestions,
    {
      dependencies,
      hiddenDecisions,
      tensions: critic.tensions,
      acceptanceCriteria,
      clientApproved: prev.readiness.clientApproved,
    }
  );
  const readiness = computeReadiness(dimensions, critic.tensions, prev.readiness.clientApproved);
  const diff: ReplyDiff = {
    resolvedItemIds,
    addedItemIds: verifiedReply.items.map((i) => i.id),
    stillOpenItemIds: itemsWithMissing
      .filter((i) => i.status === "unclear" || i.status === "missing")
      .map((i) => i.id),
    newlyContradictoryIds: [],
    modifiedItemIds: [],
    summary: `Resolved ${resolvedItemIds.length} open point(s), added ${verifiedReply.items.length} verified reply item(s).`,
  };

  return VersionSnapshotSchema.parse({
    ...prev,
    n: prev.n + 1,
    createdAt: new Date().toISOString(),
    replyText,
    spans: [...prev.spans, ...replyPrep.spans],
    items: itemsWithMissing,
    dimensions,
    tensions: critic.tensions,
    dependencies,
    hiddenDecisions,
    readings,
    brief,
    checklist,
    acceptanceCriteria,
    questions: mergedQuestions,
    readiness,
    diff,
  });
}

export function runLocalScopeCheck(
  session: Session,
  laterMessage: string
): ScopeCheckResult {
  const latest = session.versions[session.versions.length - 1];
  const msgPrep = preprocessInput(laterMessage, "reply");
  const msgCandidates = extractDeterministicCandidates(msgPrep, "reply");
  const confirmedLines = latest.brief.filter((b) => b.kind === "confirmed");
  const confirmedText = confirmedLines.map((b) => b.text.toLowerCase()).join(" ");
  const msgLower = laterMessage.toLowerCase();

  const newFeatures = msgCandidates.filter(
    (c) =>
      (c.category === "Deliverable" || c.category === "Feature" || c.category === "Platform/Tech") &&
      !confirmedText.includes(c.quote.toLowerCase())
  );
  const triggers = ["mobile app", "admin panel", "subscription", "billing", "also can you add"].filter(
    (t) => msgLower.includes(t) && !confirmedText.includes(t)
  );

  if (newFeatures.length > 0 || triggers.length > 0) {
    const label = [...newFeatures.map((c) => c.quote), ...triggers].slice(0, 3).join(", ");
    return {
      verdict: "out_of_scope",
      reason: `Introduces net-new work (${label}) not present in Brief v${latest.n}.`,
      matchedBriefLineIds: [],
      affectedItemIds: [],
      affectedDependencies: [],
      impactEstimate: "Requires Change Request before adding to agreed scope.",
      suggestedReply: `Adding "${label}" goes beyond Brief v${latest.n}. Let's log a Change Request or defer to Phase 2.`,
      messageSignals: newFeatures.map((c) => c.quote),
    };
  }
  return {
    verdict: "in_scope",
    reason: `Aligns with confirmed Brief v${latest.n} or requires minor clarification.`,
    matchedBriefLineIds: [],
    affectedItemIds: [],
    affectedDependencies: [],
    impactEstimate: "Within current scope.",
    suggestedReply: "This aligns with our current brief.",
    messageSignals: [],
  };
}
