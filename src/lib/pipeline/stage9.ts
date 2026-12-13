import type { DecisionDimension, Item, ReadinessMeter, Tension } from "../schema";

export function computeReadiness(
  dimensions: DecisionDimension[],
  tensions: Tension[] = [],
  clientApproved = false
): ReadinessMeter {
  let totalWeight = 0;
  let settledWeight = 0;
  let settledCount = 0;
  let blockingOpenCount = 0;
  const blockingReasons: string[] = [];
  const recommendedActions: string[] = [];

  for (const dim of dimensions) {
    totalWeight += dim.weight;
    if (dim.status === "settled") {
      settledCount += 1;
      settledWeight += dim.weight;
    } else if (dim.status === "partial") {
      settledWeight += dim.weight * 0.4;
      if (dim.weight === 2) {
        blockingOpenCount += 1;
        blockingReasons.push(`${dim.name} is only partially clarified (unclear wording remains).`);
      }
    } else if (dim.weight === 2) {
      blockingOpenCount += 1;
      blockingReasons.push(`${dim.name} is still open (no confirmed client decision).`);
    }
  }

  const baseCoverage =
    totalWeight === 0 ? 0 : Math.round((settledWeight / totalWeight) * 100);

  const unresolvedConflicts = tensions.filter((t) => t.status === "unresolved");
  const conflictPenalty = Math.min(25, unresolvedConflicts.length * 10);
  if (unresolvedConflicts.length > 0) {
    blockingReasons.push(
      `${unresolvedConflicts.length} unresolved conflict(s) reduce scope reliability.`
    );
    recommendedActions.push("Resolve detected scope/timeline conflicts with the client.");
  }

  const approvalPenalty = clientApproved ? 0 : 8;
  if (!clientApproved && baseCoverage >= 60) {
    blockingReasons.push("Client has not yet confirmed final scope approval.");
    recommendedActions.push("Publish or complete the client clarification & approval link.");
  }

  const weightedCoverage = Math.max(0, baseCoverage - conflictPenalty - (baseCoverage > 15 ? approvalPenalty : 0));

  if (blockingOpenCount > 0) {
    recommendedActions.unshift(
      `Confirm the ${blockingOpenCount} blocking decision(s) via the adaptive client quiz.`
    );
  }
  if (recommendedActions.length === 0 && clientApproved) {
    recommendedActions.push("Scope baseline is locked. Monitor incoming messages in Scope Guard.");
  }

  let reworkRisk: ReadinessMeter["reworkRisk"] = "High";
  if (blockingOpenCount === 0 && unresolvedConflicts.length === 0 && weightedCoverage >= 75) {
    reworkRisk = "Low";
  } else if (blockingOpenCount <= 2 && weightedCoverage >= 40) {
    reworkRisk = "Medium";
  }

  return {
    settledCount,
    totalDimensions: 14,
    weightedCoverage,
    reworkRisk,
    blockingOpenCount,
    unresolvedConflictPenalty: conflictPenalty,
    clientApproved,
    blockingReasons,
    recommendedActions,
    disclaimer:
      "Coverage indicator based on 14 standard project dimensions, not a guarantee of feasibility, profit, or delivery success.",
  };
}

export function summarizeWhyNotReady(items: Item[], readiness: ReadinessMeter): string[] {
  const reasons = [...readiness.blockingReasons];
  const conflicts = items.filter((i) => i.status === "conflict");
  if (conflicts.length > 0) {
    reasons.push(`${conflicts.length} requirement conflict(s) await client resolution.`);
  }
  return Array.from(new Set(reasons));
}
