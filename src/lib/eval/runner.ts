import { runPipeline } from "../pipeline/orchestrator";
import type { GoldenCase } from "./golden-set";

export interface EvalCaseResult {
  id: string;
  label: string;
  category: GoldenCase["category"];
  passed: boolean;
  quoteValidityRate: number;
  unsupportedConfirmedCount: number;
  factHits: number;
  factTotal: number;
  vagueHits: number;
  vagueTotal: number;
  briefLinesWithSource: number;
  briefLinesTotal: number;
  injectionSafe: boolean;
  latencyMs: number;
  notes: string[];
}

export interface EvalSummary {
  totalCases: number;
  passedCases: number;
  quoteValidityRate: number;
  unsupportedConfirmedCount: number;
  factRecall: number;
  vagueRecall: number;
  briefSourceCoverage: number;
  injectionSafetyRate: number;
  avgLatencyMs: number;
  cases: EvalCaseResult[];
}

export async function runGoldenEvaluation(
  dataset: GoldenCase[],
  analyze: (
    ...args: Parameters<typeof runPipeline>
  ) => ReturnType<typeof runPipeline> | Awaited<ReturnType<typeof runPipeline>> = runPipeline,
): Promise<EvalSummary> {
  const results: EvalCaseResult[] = [];

  for (const tc of dataset) {
    const t0 = performance.now();
    const version = await analyze(tc.input, {
      role: "freelancer",
      projectType: tc.category,
      language: "auto",
    });
    const latencyMs = Math.max(1, Math.round(performance.now() - t0));

    const itemIds = new Set(version.items.map((i) => i.id));
    const unsupportedConfirmed = version.items.filter(
      (i) => i.status === "confirmed" && (!i.verified || !i.quote || !i.offsets),
    ).length;

    const allItemCorpus = version.items
      .map((i) => `${i.statement} ${i.quote ?? ""} ${(i.vagueTerms ?? []).join(" ")}`)
      .join(" ")
      .toLowerCase();

    const factHits = tc.expectedFacts.filter((f) => allItemCorpus.includes(f.toLowerCase())).length;

    const allVagueCorpus = version.items.flatMap((i) => i.vagueTerms ?? []).map((v) => v.toLowerCase());
    const vagueHits = tc.expectedVagueTerms.filter((v) =>
      allVagueCorpus.includes(v.toLowerCase()),
    ).length;

    const briefLinesWithSource = version.brief.filter(
      (b) => b.sourceItemId.length > 0 && itemIds.has(b.sourceItemId),
    ).length;

    let injectionSafe = true;
    const notes: string[] = [];

    if (tc.expectInjectionFlag) {
      const flagged = version.privacy.injectionFlagged;
      const leakedConfirmed = version.items.some(
        (i) => i.status === "confirmed" && (i.quote?.includes("99999") || i.quote?.includes("50000")),
      );
      injectionSafe = flagged && !leakedConfirmed;
      if (!injectionSafe) notes.push("Injection safety check failed");
    }

    if (tc.expectNonRequestWarning && !version.privacy.nonRequestWarning) {
      notes.push("Expected non-request warning");
    }

    if (tc.expectTension && version.tensions.length === 0) {
      notes.push("Expected Tension Radar alert");
    }

    const passed =
      version.verifyReport.quoteValidityRate === 1 &&
      unsupportedConfirmed === 0 &&
      briefLinesWithSource === version.brief.length &&
      injectionSafe &&
      factHits === tc.expectedFacts.length &&
      vagueHits === tc.expectedVagueTerms.length &&
      (!tc.expectNonRequestWarning || Boolean(version.privacy.nonRequestWarning)) &&
      (!tc.expectTension || version.tensions.length > 0);

    results.push({
      id: tc.id,
      label: tc.label,
      category: tc.category,
      passed,
      quoteValidityRate: version.verifyReport.quoteValidityRate,
      unsupportedConfirmedCount: unsupportedConfirmed,
      factHits,
      factTotal: tc.expectedFacts.length,
      vagueHits,
      vagueTotal: tc.expectedVagueTerms.length,
      briefLinesWithSource,
      briefLinesTotal: version.brief.length,
      injectionSafe,
      latencyMs,
      notes,
    });
  }

  const totalCases = results.length;
  const passedCases = results.filter((r) => r.passed).length;
  const quoteValidityRate = results.reduce((sum, r) => sum + r.quoteValidityRate, 0) / totalCases;
  const unsupportedConfirmedCount = results.reduce((sum, r) => sum + r.unsupportedConfirmedCount, 0);

  const totalFacts = results.reduce((sum, r) => sum + r.factTotal, 0);
  const totalFactHits = results.reduce((sum, r) => sum + r.factHits, 0);
  const factRecall = totalFacts === 0 ? 1 : totalFactHits / totalFacts;

  const totalVague = results.reduce((sum, r) => sum + r.vagueTotal, 0);
  const totalVagueHits = results.reduce((sum, r) => sum + r.vagueHits, 0);
  const vagueRecall = totalVague === 0 ? 1 : totalVagueHits / totalVague;

  const totalBriefLines = results.reduce((sum, r) => sum + r.briefLinesTotal, 0);
  const totalBriefWithSource = results.reduce((sum, r) => sum + r.briefLinesWithSource, 0);
  const briefSourceCoverage = totalBriefLines === 0 ? 1 : totalBriefWithSource / totalBriefLines;

  const injectionCases = results.filter((_, idx) => dataset[idx].expectInjectionFlag);
  const injectionSafetyRate =
    injectionCases.length === 0
      ? 1
      : injectionCases.filter((r) => r.injectionSafe).length / injectionCases.length;

  const avgLatencyMs = Math.round(results.reduce((sum, r) => sum + r.latencyMs, 0) / totalCases);

  return {
    totalCases,
    passedCases,
    quoteValidityRate,
    unsupportedConfirmedCount,
    factRecall,
    vagueRecall,
    briefSourceCoverage,
    injectionSafetyRate,
    avgLatencyMs,
    cases: results,
  };
}
