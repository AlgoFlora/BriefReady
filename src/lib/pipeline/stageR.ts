import { composeBrief } from "../compose/brief";
import {
  buildRequirementDependencies,
  computeIllustrativeEstimate,
  discoverHiddenDecisions,
  generateAcceptanceCriteria,
} from "../rules/dependencies";
import {
  VersionSnapshotSchema,
  type Item,
  type Question,
  type ReplyDiff,
  type ScopeCheckResult,
  type Session,
  type VersionSnapshot,
} from "../schema";
import { preprocessInput } from "./stage0";
import { runSignalScan } from "./stage1";
import { extractDeterministicCandidates, runExtraction } from "./stage2";
import { verifyItems } from "./stage3";
import { runCriticStage } from "./stage4";
import { buildDecisionMapAndGaps } from "./stage5";
import { runGapSimulatorStage } from "./stage6";
import { curateQuestions } from "./stage7";
import { computeReadiness } from "./stage9";

function maxItemNumericId(items: Item[]): number {
  let max = 0;
  for (const item of items) {
    const num = Number(item.id.replace(/\D/g, ""));
    if (!Number.isNaN(num) && num > max) max = num;
  }
  return max;
}

export async function runReplyLoop(
  session: Session,
  replyText: string
): Promise<VersionSnapshot> {
  const prev = session.versions[session.versions.length - 1];
  const replyPrep = preprocessInput(replyText, "reply");
  const replySignals = runSignalScan(replyPrep);
  const extraction = await runExtraction(replyPrep, "reply");

  const startId = maxItemNumericId(prev.items) + 1;
  const verifiedReply = verifyItems(
    extraction.candidates,
    replyPrep,
    replySignals,
    startId
  );

  const confirmedReplyCategories = new Set(
    verifiedReply.items
      .filter((i) => i.status === "confirmed")
      .map((i) => i.category)
  );

  const resolvedItemIds: string[] = [];
  const retainedPrevItems: Item[] = [];

  for (const prevItem of prev.items) {
    if (
      (prevItem.status === "missing" || prevItem.status === "unclear") &&
      confirmedReplyCategories.has(prevItem.category)
    ) {
      resolvedItemIds.push(prevItem.id);
    } else if (prevItem.status !== "missing") {
      retainedPrevItems.push(prevItem);
    }
  }

  const combinedNonMissing: Item[] = [
    ...retainedPrevItems,
    ...verifiedReply.items,
  ];

  const combinedText = `${prev.requestText}\n\n[Client Reply]\n${replyText}`;
  const combinedPrep = preprocessInput(combinedText, "request");
  const critic = await runCriticStage(combinedNonMissing, combinedPrep);

  const { dimensions, itemsWithMissing } = buildDecisionMapAndGaps(
    critic.items,
    critic.gapCategories
  );
  const dependencies = buildRequirementDependencies(itemsWithMissing);
  const hiddenDecisions = discoverHiddenDecisions(itemsWithMissing);
  const readings = await runGapSimulatorStage(itemsWithMissing);

  const openQuestions = curateQuestions(
    itemsWithMissing,
    critic.tensions,
    readings,
    session.context,
    hiddenDecisions
  );

  const resolvedSet = new Set(resolvedItemIds);
  const resolvedQuestions: Question[] = prev.questions
    .filter(
      (q) =>
        q.linkedItemIds.some((id) => resolvedSet.has(id)) &&
        confirmedReplyCategories.size > 0
    )
    .map((q) => {
      const matchingReply = verifiedReply.items.find((ri) => ri.status === "confirmed");
      return {
        ...q,
        answerStatus: "resolved" as const,
        resolved: true,
        resolvedByItemId: matchingReply?.id,
      };
    });

  const activeQuestions = openQuestions.filter(
    (oq) =>
      !resolvedQuestions.some(
        (rq) => rq.text.toLowerCase() === oq.text.toLowerCase()
      )
  );
  const mergedQuestions = [...activeQuestions, ...resolvedQuestions].slice(0, 12);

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
      clientApproved: false,
    }
  );
  const readiness = computeReadiness(
    dimensions,
    critic.tensions,
    false
  );

  const prevTensions = new Set(prev.tensions.map((t) => t.title.toLowerCase()));
  const newlyContradictoryIds = critic.tensions
    .filter((t) => !prevTensions.has(t.title.toLowerCase()))
    .map((t) => t.id);

  const addedItemIds = verifiedReply.items.map((i) => i.id);
  const stillOpenItemIds = itemsWithMissing
    .filter((i) => i.status === "unclear" || i.status === "missing")
    .map((i) => i.id);

  const diff: ReplyDiff = {
    resolvedItemIds,
    addedItemIds,
    stillOpenItemIds,
    newlyContradictoryIds,
    modifiedItemIds: [],
    summary: `Resolved ${resolvedItemIds.length} open point(s), added ${addedItemIds.length} verified reply item(s), ${stillOpenItemIds.length} item(s) still open.`,
  };

  const nextVersion: VersionSnapshot = {
    n: prev.n + 1,
    createdAt: new Date().toISOString(),
    requestText: prev.requestText,
    replyText,
    spans: [...prev.spans, ...replyPrep.spans],
    privacy: {
      ...prev.privacy,
      maskedCount: prev.privacy.maskedCount + replyPrep.privacy.maskedCount,
      tokens: [...prev.privacy.tokens, ...replyPrep.privacy.tokens],
      injectionFlagged:
        prev.privacy.injectionFlagged || replyPrep.privacy.injectionFlagged,
      injectionMatches: Array.from(
        new Set([
          ...prev.privacy.injectionMatches,
          ...replyPrep.privacy.injectionMatches,
        ])
      ),
    },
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
    verifyReport: {
      passed: prev.verifyReport.passed + verifiedReply.report.passed,
      downgraded:
        prev.verifyReport.downgraded +
        verifiedReply.report.downgraded +
        critic.downgradeCount,
      dropped: prev.verifyReport.dropped + verifiedReply.report.dropped,
      added: prev.verifyReport.added + verifiedReply.report.added,
      droppedReasons: [
        ...prev.verifyReport.droppedReasons,
        ...verifiedReply.report.droppedReasons,
      ],
      quoteValidityRate: verifiedReply.report.quoteValidityRate,
    },
    readiness,
    mode:
      extraction.usedLlm || prev.mode === "llm"
        ? "llm"
        : "deterministic-fallback",
    diff,
  };

  return VersionSnapshotSchema.parse(nextVersion);
}

export function checkScopeCreep(
  session: Session,
  laterMessage: string
): ScopeCheckResult {
  const latest = session.versions[session.versions.length - 1];
  const msgPrep = preprocessInput(laterMessage, "reply");
  const msgSignals = runSignalScan(msgPrep);
  const msgCandidates = extractDeterministicCandidates(msgPrep, "reply");

  const confirmedLines = latest.brief.filter((b) => b.kind === "confirmed");
  const confirmedText = confirmedLines.map((b) => b.text.toLowerCase()).join(" ");
  const msgLower = laterMessage.toLowerCase();

  const newDeliverablesOrFeatures = msgCandidates.filter((c) => {
    const qLower = c.quote.toLowerCase();
    return (
      (c.category === "Deliverable" ||
        c.category === "Feature" ||
        c.category === "Platform/Tech") &&
      !confirmedText.includes(qLower)
    );
  });

  const expansionTriggers = [
    "also can you add",
    "in addition",
    "mobile app",
    "react native",
    "subscription",
    "billing",
    "admin panel",
    "dark mode",
    "multi-language",
    "loyalty program",
    "crm integration",
  ].filter((t) => msgLower.includes(t) && !confirmedText.includes(t));

  const conflictTriggers = [
    "instead of",
    "drop the",
    "change the deadline",
    "rush it to",
    "cut the budget",
  ].filter((t) => msgLower.includes(t));

  const matchedBriefLineIds = confirmedLines
    .filter((line) => {
      const words = line.text
        .toLowerCase()
        .split(/\W+/)
        .filter((w) => w.length >= 4);
      return words.some((w) => msgLower.includes(w));
    })
    .map((l) => l.id);

  const affectedItemIds = Array.from(
    new Set(
      confirmedLines
        .filter((l) => matchedBriefLineIds.includes(l.id))
        .map((l) => l.sourceItemId)
    )
  );

  const affectedDependencies = (latest.dependencies ?? [])
    .filter(
      (d) =>
        affectedItemIds.includes(d.sourceItemId) ||
        affectedItemIds.includes(d.targetItemId)
    )
    .map((d) => `${d.sourceItemId} -> ${d.targetItemId}: ${d.explanation}`);

  const messageSignals = Array.from(
    new Set([
      ...msgCandidates.map((c) => `${c.category}: "${c.quote}"`),
      ...msgSignals.map((s) => `${s.kind}: "${s.quote}"`),
      ...expansionTriggers.map((t) => `Scope expansion phrase: "${t}"`),
      ...conflictTriggers.map((t) => `Conflict/modification phrase: "${t}"`),
    ])
  );

  // Estimate impact only if we have sufficient baseline context
  const est = computeIllustrativeEstimate(latest.items, latest.tensions);
  const impactEstimate = est.reliable
    ? `Estimated baseline impact depends on implementation detail (current project baseline range: ${est.hours[0]}-${est.hours[1]} hrs illustrative). Create a Change Request to price this addition.`
    : "Insufficient settled details to compute a reliable budget/timeline impact yet; requires scoping first.";

  if (conflictTriggers.length > 0) {
    return {
      verdict: "conflicting_change",
      reason: `Message requests altering or replacing an agreed Brief v${latest.n} decision (${conflictTriggers.join(", ")}).`,
      matchedBriefLineIds,
      affectedItemIds,
      affectedDependencies,
      impactEstimate,
      suggestedReply: `Thanks for letting me know! Changing this affects our agreed Brief v${latest.n} baseline. Let's log a quick Change Request to confirm any timeline or cost impact before updating the build.`,
      messageSignals,
    };
  }

  if (newDeliverablesOrFeatures.length > 0 || expansionTriggers.length > 0) {
    const newItemsLabel = [
      ...newDeliverablesOrFeatures.map((c) => c.quote),
      ...expansionTriggers,
    ]
      .slice(0, 3)
      .join(", ");
    return {
      verdict: "out_of_scope",
      reason: `Introduces net-new work (${newItemsLabel}) not present in the confirmed Brief v${latest.n}.`,
      matchedBriefLineIds,
      affectedItemIds,
      affectedDependencies,
      impactEstimate,
      suggestedReply: `Thanks for the update! Adding "${newItemsLabel}" goes beyond our confirmed v${latest.n} brief. Would you like me to log a Change Request with an estimate for this addition, or keep it for Phase 2 so our current timeline stays intact?`,
      messageSignals,
    };
  }

  if (matchedBriefLineIds.length > 0) {
    return {
      verdict: /\bclarif|mean|detail|specifically\b/i.test(msgLower)
        ? "clarification"
        : "in_scope",
      reason: `Aligns with existing confirmed Brief v${latest.n} item(s).`,
      matchedBriefLineIds,
      affectedItemIds,
      affectedDependencies,
      impactEstimate: "Within current agreed scope baseline (no net-new feature addition detected).",
      suggestedReply: `Confirmed — this aligns with our agreed Brief v${latest.n} scope and is covered in the current plan.`,
      messageSignals,
    };
  }

  return {
    verdict: "needs_confirmation",
    reason:
      "Does not clearly match confirmed scope and may touch an open or unclear decision.",
    matchedBriefLineIds: [],
    affectedItemIds: [],
    affectedDependencies: [],
    impactEstimate,
    suggestedReply:
      "Thanks for flagging this! It isn't explicitly settled in our current brief yet—could you confirm if this is a must-have for v1 so I can update the scope?",
    messageSignals,
  };
}
