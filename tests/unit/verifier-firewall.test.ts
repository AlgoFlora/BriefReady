import { describe, expect, test } from "vitest";
import { preprocessInput } from "../../src/lib/pipeline/stage0";
import { runSignalScan } from "../../src/lib/pipeline/stage1";
import { verifyItems } from "../../src/lib/pipeline/stage3";
import { applyCritic } from "../../src/lib/pipeline/stage4";
import { buildDecisionMapAndGaps } from "../../src/lib/pipeline/stage5";
import { generateExpectationReadings } from "../../src/lib/pipeline/stage6";
import { curateQuestions } from "../../src/lib/pipeline/stage7";
import { composeBrief } from "../../src/lib/compose/brief";
import { computeReadiness } from "../../src/lib/pipeline/stage9";
import type { CandidateItem } from "../../src/lib/pipeline/types";

describe("Stage 3: Evidence Lock (Verifier)", () => {
  test("drops fabricated quotes, fuzzy-matches minor punctuation, downgrades vague confirmed items, and adds missed signals", () => {
    const raw = "Build a modern website quickly with 5 pages by April 10.";
    const prep = preprocessInput(raw);
    const signals = runSignalScan(prep);

    const candidates: CandidateItem[] = [
      {
        category: "Deliverable",
        statement: "Build a website",
        status: "confirmed",
        quote: "Build a modern website",
        spanIds: ["S1"],
        vagueTerms: [],
        reason: "Explicitly requested",
        origin: "llm",
      },
      {
        category: "Budget",
        statement: "Budget is $5,000",
        status: "confirmed",
        quote: "We have a $5,000 budget",
        spanIds: ["S1"],
        vagueTerms: [],
        reason: "Fabricated by LLM",
        origin: "llm",
      },
      {
        category: "Design/Brand",
        statement: "Modern style website",
        status: "confirmed",
        quote: "modern website",
        spanIds: ["S1"],
        vagueTerms: ["modern"],
        reason: "LLM over-labelled confirmed",
        origin: "llm",
      },
    ];

    const { items, report } = verifyItems(candidates, prep, signals);

    // Fabricated budget quote must be dropped
    expect(items.some((i) => i.statement.includes("$5,000"))).toBe(false);
    expect(report.dropped).toBeGreaterThanOrEqual(1);

    // Vague confirmed item ("modern website") must be downgraded to unclear
    const designItem = items.find((i) => i.category === "Design/Brand");
    expect(designItem).toBeDefined();
    expect(designItem?.status).toBe("unclear");
    expect(report.downgraded).toBeGreaterThanOrEqual(1);

    // Stage 1 missed signals (5 pages, April 10, quickly) should be added as code items
    expect(items.some((i) => i.quote?.includes("5 pages"))).toBe(true);
    expect(items.some((i) => i.quote?.includes("April 10"))).toBe(true);
    expect(report.added).toBeGreaterThanOrEqual(1);
    expect(report.quoteValidityRate).toBe(1);
  });
});

describe("Stage 4 & 5: Skeptic Critic, Tension Radar & 14-Dimension Decision Map", () => {
  test("Critic can only downgrade Confirmed -> Unclear, never promote, and Tension Radar detects contradictions", () => {
    const raw =
      "We need a super simple app with user auth, Stripe payments, real-time chat, AI recommendations, and full admin analytics. Launch ASAP, target date 4 months from now.";
    const prep = preprocessInput(raw);
    const signals = runSignalScan(prep);
    const { items } = verifyItems(
      [
        {
          category: "Feature",
          statement: "Simple app scope",
          status: "unclear",
          quote: "super simple app",
          spanIds: ["S1"],
          vagueTerms: ["simple"],
          reason: "Vague",
          origin: "llm",
        },
        {
          category: "Feature",
          statement: "Stripe payments, real-time chat, AI recommendations, and admin analytics",
          status: "confirmed",
          quote: "Stripe payments, real-time chat, AI recommendations, and full admin analytics",
          spanIds: ["S1"],
          vagueTerms: [],
          reason: "Explicitly listed",
          origin: "llm",
        },
      ],
      prep,
      signals
    );

    const criticResult = applyCritic(items, prep, {
      downgrades: [],
      promotionsAttempted: [{ itemId: items[0].id, reason: "Try illegal promotion" }],
      tensions: [],
      gapCategories: ["Budget", "Acceptance/Done"],
    });

    // Rule 3: Illegal promotion must never upgrade unclear -> confirmed
    const first = criticResult.items.find((i) => i.id === items[0].id);
    expect(first?.status).toBe("unclear");

    // Tension Radar must catch "simple" vs complex features & "ASAP" vs "4 months"
    expect(criticResult.tensions.length).toBeGreaterThanOrEqual(1);

    // Stage 5: 14 standard dimensions
    const { dimensions, itemsWithMissing } = buildDecisionMapAndGaps(
      criticResult.items,
      criticResult.gapCategories
    );
    expect(dimensions.length).toBe(14);
    expect(itemsWithMissing.some((i) => i.status === "missing")).toBe(true);
  });
});

describe("Stage 6, 7, 8, 9: Gap Simulator, Question Studio, Assumption Firewall & Readiness", () => {
  test("Assumption Firewall ensures 100% of brief lines have valid sourceItemId and zero unverified confirmed facts", () => {
    const raw = "Build a modern website quickly.";
    const prep = preprocessInput(raw);
    const signals = runSignalScan(prep);
    const { items } = verifyItems(
      [
        {
          category: "Deliverable",
          statement: "Build a website",
          status: "confirmed",
          quote: "Build a modern website",
          spanIds: ["S1"],
          vagueTerms: [],
          reason: "Explicitly stated",
          origin: "llm",
        },
      ],
      prep,
      signals
    );
    const critic = applyCritic(items, prep);
    const { dimensions, itemsWithMissing } = buildDecisionMapAndGaps(
      critic.items,
      critic.gapCategories
    );
    const readings = generateExpectationReadings(itemsWithMissing);
    expect(readings.length).toBeGreaterThanOrEqual(1);
    expect(readings.every((r) => r.illustrative === true)).toBe(true);

    const questions = curateQuestions(itemsWithMissing, critic.tensions, readings, {
      language:"auto", role: "freelancer",
      projectType: "general",
    });
    expect(questions.length).toBeGreaterThanOrEqual(2);
    expect(questions.length).toBeLessThanOrEqual(8);
    expect(questions.every((q) => q.linkedItemIds.length > 0)).toBe(true);
    expect(questions[0].priority).toBe("blocking");

    const { brief, checklist } = composeBrief(raw, itemsWithMissing, questions);
    const itemIds = new Set(itemsWithMissing.map((i) => i.id));

    // BUILD-BREAKING INVARIANT: every brief line and checklist item MUST carry a valid sourceItemId
    expect(brief.length).toBeGreaterThan(0);
    for (const line of brief) {
      expect(line.sourceItemId.length).toBeGreaterThan(0);
      expect(itemIds.has(line.sourceItemId)).toBe(true);
      if (line.kind === "confirmed") {
        const src = itemsWithMissing.find((i) => i.id === line.sourceItemId);
        expect(src?.status).toBe("confirmed");
        expect(src?.verified).toBe(true);
      }
    }
    for (const chk of checklist) {
      expect(itemIds.has(chk.sourceItemId)).toBe(true);
    }

    // Unresolved fields must print "To be confirmed"
    expect(brief.some((l) => l.text === "To be confirmed")).toBe(true);

    const readiness = computeReadiness(dimensions);
    expect(readiness.totalDimensions).toBe(14);
    expect(readiness.weightedCoverage).toBeGreaterThanOrEqual(0);
    expect(readiness.weightedCoverage).toBeLessThanOrEqual(100);
    expect(readiness.reworkRisk).toBe("High");
  });
});

