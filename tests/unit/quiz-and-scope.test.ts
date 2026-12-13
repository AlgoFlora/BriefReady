import { describe, expect, test } from "vitest";
import { runPipeline } from "@/lib/pipeline/orchestrator";
import { evaluateAdaptiveQuiz, rebuildSnapshotAfterQuiz } from "@/lib/quiz/engine";
import type { Question } from "@/lib/schema";

describe("Bakery Worked Example & Adaptive Quiz Branching", () => {
  test("worked bakery example confirms stated facts, marks vague terms unclear, and never invents login/admin", async () => {
    const snap = await runPipeline(
      "I need a modern website for my bakery. It should have delivery and booking. ASAP.",
      { role: "freelancer", projectType: "website", language: "auto" }
    );

    const corpus = snap.items.map((i) => i.statement.toLowerCase()).join(" ");
    expect(corpus).toContain("bakery");
    expect(corpus).toContain("delivery");
    expect(corpus).toContain("booking");
    // Never invent admin panel or login
    expect(corpus).not.toContain("admin panel");
    expect(corpus).not.toContain("login");

    const unclearQuotes = snap.items
      .filter((i) => i.status === "unclear")
      .map((i) => i.quote?.toLowerCase());
    expect(unclearQuotes).toContain("modern");
    expect(unclearQuotes).toContain("asap");

    // Hidden dependencies surfaced as decisions to ask, never assumed features
    expect(snap.hiddenDecisions.some((h) => h.triggerFeature === "Delivery")).toBe(true);
    expect(snap.hiddenDecisions.some((h) => h.triggerFeature === "Booking / Scheduling")).toBe(true);
    expect(snap.hiddenDecisions.every((h) => h.isAssumedFeature === false)).toBe(true);

    // 24-section brief lines all carry a valid sourceItemId
    const itemIds = new Set(snap.items.map((i) => i.id));
    expect(snap.brief.length).toBeGreaterThanOrEqual(14);
    expect(snap.brief.every((b) => itemIds.has(b.sourceItemId))).toBe(true);
  });

  test("dynamic quiz branching spawns UPI timing/proof, skips proof on automatic checkout, and keeps Not sure unresolved", () => {
    const paymentQ: Question = {
      id: "Q_HD_PAYMENT",
      text: "Which payment method should customers use first?",
      priority: "blocking",
      type: "single_choice",
      reason: "Clarifies payment flow.",
      linkedItemIds: ["I1"],
      quickOptions: ["UPI", "Automatic checkout", "Cash on Delivery (COD)"],
      allowNotSure: true,
      allowOther: true,
      allowExplanation: true,
      mandatory: false,
      answerStatus: "unanswered",
      tones: { whatsapp: "Q", email: "Q", formal: "Q" },
      branchRules: [
        {
          id: "BR_UPI",
          whenAnswerIncludes: ["upi"],
          whenConfidence: "any",
          spawnQuestionIds: ["Q_BRANCH_UPI_TIMING"],
          skipQuestionIds: [],
        },
        {
          id: "BR_COD",
          whenAnswerIncludes: ["cod"],
          whenConfidence: "any",
          spawnQuestionIds: ["Q_BRANCH_COD_SCOPE"],
          skipQuestionIds: ["Q_BRANCH_UPI_PROOF"],
        },
        {
          id: "BR_AUTO",
          whenAnswerIncludes: ["automatic checkout"],
          whenConfidence: "any",
          spawnQuestionIds: [],
          skipQuestionIds: ["Q_BRANCH_UPI_TIMING", "Q_BRANCH_UPI_PROOF"],
        },
      ],
      selectedForClient: true,
    };

    const items = [
      {
        id: "I1",
        category: "Feature" as const,
        statement: "Online payment flow",
        status: "unclear" as const,
        priority: "unset" as const,
        quote: "payment",
        source: "request" as const,
        spanIds: ["S1"],
        offsets: [0, 7] as [number, number],
        reason: "Unclear method",
        origin: "code" as const,
        verified: true,
        confidence: 0.7,
        relatedItemIds: [],
        userEdited: false,
        versionHistory: [],
      },
    ];

    // 1. UPI -> after order -> spawns proof question
    const upiAfter = evaluateAdaptiveQuiz({
      baseQuestions: [paymentQ],
      responses: [
        { questionId: "Q_HD_PAYMENT", answerValue: "UPI", answerConfidence: "definite" },
        {
          questionId: "Q_BRANCH_UPI_TIMING",
          answerValue: "Pay via UPI QR / ID after placing order",
          answerConfidence: "definite",
        },
      ],
      items,
      tensions: [],
      context: { role: "freelancer", projectType: "website" },
    });
    const upiIds = upiAfter.activeQuestions.map((q) => q.id);
    expect(upiIds).toContain("Q_BRANCH_UPI_TIMING");
    expect(upiIds).toContain("Q_BRANCH_UPI_PROOF");

    // 2. Switching answer to Automatic checkout removes proof & timing follow-ups
    const autoCheck = evaluateAdaptiveQuiz({
      baseQuestions: [paymentQ],
      responses: [
        {
          questionId: "Q_HD_PAYMENT",
          answerValue: "Automatic checkout",
          answerConfidence: "definite",
        },
      ],
      items,
      tensions: [],
      context: { role: "freelancer", projectType: "website" },
    });
    expect(autoCheck.activeQuestions.map((q) => q.id)).not.toContain("Q_BRANCH_UPI_PROOF");
    expect(autoCheck.activeQuestions.map((q) => q.id)).not.toContain("Q_BRANCH_UPI_TIMING");

    // 3. Not sure keeps linked requirement unresolved
    const notSure = evaluateAdaptiveQuiz({
      baseQuestions: [paymentQ],
      responses: [
        {
          questionId: "Q_HD_PAYMENT",
          answerValue: "Not sure yet",
          answerConfidence: "not_sure",
        },
      ],
      items,
      tensions: [],
      context: { role: "freelancer", projectType: "website" },
    });
    expect(notSure.activeQuestions[0].answerStatus).toBe("not_sure");
    expect(notSure.updatedItems[0].status).toBe("unclear");
    expect(notSure.stoppingConditionMet).toBe(false);
  });

  test("conflicting quiz answer raises conflict item and conflict resolution question", async () => {
    const snap = await runPipeline(
      "Build a SaaS portal with 5 pages. Launch in 4 months.",
      { role: "freelancer", projectType: "custom_software" }
    );
    const dateQ = snap.questions.find((q) =>
      q.linkedItemIds.some(
        (id) => snap.items.find((i) => i.id === id)?.category === "Date/Deadline"
      )
    );
    if (dateQ) {
      const nextSnap = rebuildSnapshotAfterQuiz({
        prevSnapshot: snap,
        context: { role: "freelancer", projectType: "custom_software" },
        responses: [
          {
            questionId: dateQ.id,
            answerValue: "Within 1 week",
            answerConfidence: "definite",
          },
        ],
      });
      expect(nextSnap.items.some((i) => i.status === "conflict")).toBe(true);
      expect(nextSnap.questions.some((q) => q.id.startsWith("Q_CONFLICT_"))).toBe(true);
    }
  });
});
