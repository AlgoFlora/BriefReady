import { z } from "zod";
import { callStructuredLlm, isLlmConfigured } from "../llm/adapter";
import { VAGUE_LEXICON } from "../rules/lexicons";
import type { Item, Reading } from "../schema";

const LlmReadingSchema = z.object({
  readings: z.array(
    z.object({
      term: z.string().min(1),
      options: z
        .array(z.object({ label: z.string().min(1), impact: z.string().min(1) }))
        .min(2),
    })
  ),
});

export function generateExpectationReadings(items: Item[]): Reading[] {
  const readings: Reading[] = [];
  const seenTerms = new Set<string>();

  for (const item of items) {
    if (readings.length >= 4) break;
    if (item.status !== "unclear" || !item.vagueTerms?.length) continue;

    for (const term of item.vagueTerms) {
      if (readings.length >= 4) break;
      const key = term.toLowerCase();
      if (seenTerms.has(key)) continue;

      const entry = VAGUE_LEXICON.find((v) => v.term.toLowerCase() === key);
      if (entry && item.quote) {
        seenTerms.add(key);
        readings.push({
          id: `R${readings.length + 1}`,
          term: entry.term,
          quote: item.quote,
          itemId: item.id,
          illustrative: true,
          readings: entry.readings,
        });
      }
    }
  }

  return readings;
}

export async function runGapSimulatorStage(items: Item[]): Promise<Reading[]> {
  const baseline = generateExpectationReadings(items);
  if (!isLlmConfigured() || baseline.length === 0) {
    return baseline;
  }

  const termsPayload = baseline.map((b) => ({ term: b.term }));
  const systemPrompt = [
    "You generate 2 contrasting plausible interpretations for ambiguous project request phrases.",
    "These are strictly illustrative readings to help clarify scope, never assumptions.",
    "Return JSON: { readings: [{ term, options: [{ label, impact }, { label, impact }] }] }.",
  ].join(" ");

  const res = await callStructuredLlm({
    systemPrompt,
    userPrompt: `Ambiguous terms:\n${JSON.stringify(termsPayload)}`,
    schema: LlmReadingSchema,
    cacheKeyPrefix: "gap-sim",
    preferFastModel: true,
  });

  if (!res.ok || !res.data) {
    return baseline;
  }

  return baseline.map((base) => {
    const match = res.data!.readings.find(
      (r) => r.term.toLowerCase() === base.term.toLowerCase()
    );
    return match
      ? {
          ...base,
          illustrative: true as const,
          readings: match.options.slice(0, 3),
        }
      : base;
  });
}
