import { DECISION_DIMENSIONS } from "../rules/decision-map";
import type { Category, DecisionDimension, Item } from "../schema";

export function buildDecisionMapAndGaps(
  items: Item[],
  criticGapCategories: Category[] = []
): {
  dimensions: DecisionDimension[];
  itemsWithMissing: Item[];
} {
  const nextItems = [...items];
  const dimensions: DecisionDimension[] = [];
  let nextIdNum =
    nextItems.reduce((max, item) => {
      const n = Number(item.id.replace(/\D/g, ""));
      return !Number.isNaN(n) && n > max ? n : max;
    }, 0) + 1;

  for (const dim of DECISION_DIMENSIONS) {
    const matching = nextItems.filter(
      (i) => i.category === dim.category && i.status !== "rejected"
    );
    const hasConfirmed = matching.some(
      (i) => i.status === "confirmed" || i.status === "approved"
    );
    const hasUnclearOrConflict = matching.some(
      (i) => i.status === "unclear" || i.status === "conflict"
    );

    let status: DecisionDimension["status"] = "open";
    if (hasConfirmed && !hasUnclearOrConflict) {
      status = "settled";
    } else if (matching.some((i) => i.status !== "missing")) {
      status = "partial";
    }

    const itemIds = matching.map((i) => i.id);

    if (status === "open" && !matching.some((i) => i.status === "missing")) {
      const missingId = `I${nextIdNum++}`;
      const fromCritic = criticGapCategories.includes(dim.category);
      nextItems.push({
        id: missingId,
        category: dim.category,
        statement: dim.missingStatement,
        status: "missing",
        priority: "unset",
        source: "request",
        spanIds: [],
        reason: fromCritic
          ? `Open decision flagged by Decision Map and Critic (${dim.name})`
          : `No explicit mention found in request for ${dim.name}`,
        origin: fromCritic ? "critic" : "code",
        verified: true,
        confidence: 1,
        relatedItemIds: [],
        userEdited: false,
        versionHistory: [],
      });
      itemIds.push(missingId);
    }

    dimensions.push({
      id: dim.id,
      number: dim.number,
      name: dim.name,
      category: dim.category,
      weight: dim.weight,
      status,
      itemIds,
    });
  }

  return { dimensions, itemsWithMissing: nextItems };
}
