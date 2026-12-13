import {styles,topicFor} from "../topics";
import { DECISION_DIMENSIONS } from "../rules/decision-map";
import type {
  ContextConfig,
  HiddenDecisionPrompt,
  Item,
  Question,
  QuestionPriority,
  QuestionType,
  Reading,
  Tension,
} from "../schema";

const PRIORITY_RANK: Record<QuestionPriority, number> = {
  blocking: 3,
  important: 2,
  nice: 1,
};

const BLOCKING_CATEGORIES = new Set([
  "Deliverable",
  "Date/Deadline",
  "Page/Screen",
  "Feature",
  "Acceptance/Done",
]);

const IMPORTANT_CATEGORIES = new Set([
  "Content",
  "Design/Brand",
  "Budget",
  "Responsibility",
  "Platform/Tech",
  "Integration",
]);

export function buildToneVariants(
  questionText: string,
  context: ContextConfig
): { whatsapp: string; email: string; formal: string } {
  const senderPrefix = context.role === "small-team" ? "our team" : "I";
  const cleanQ = questionText.trim();
  return {
    whatsapp: cleanQ,
    email: `Could you please clarify: ${cleanQ}`,
    formal: `To ensure ${senderPrefix} scope this accurately before starting, please confirm: ${cleanQ}`,
  };
}

export function curateQuestions(
  items: Item[],
  tensions: Tension[],
  readings: Reading[],
  context: ContextConfig = { role: "freelancer", projectType: "general", language: "auto" },
  hiddenDecisions: HiddenDecisionPrompt[] = []
): Question[] {
  const validIds = new Set(items.map((i) => i.id));
  const rawQuestions: Question[] = [];

  // 1. Questions from unresolved Tensions (always Blocking)
  for (const tension of tensions) {
    if (tension.status !== "unresolved") continue;
    const linked = tension.itemIds.filter((id) => validIds.has(id));
    if (linked.length === 0) continue;
    const qText = `We noticed "${tension.title}"—what is the priority between speed, scope, and budget for v1?`;
    rawQuestions.push({
      id: `Q_T_${rawQuestions.length + 1}`,
      text: qText,
      priority: "blocking",
      type: "single_choice",
      reason: tension.explanation,
      supportingEvidence: tension.quotes.join(" · "),
      linkedItemIds: linked,
      quickOptions: ["Reduce v1 scope", "Extend timeline", "Phased rollout (v1 + v2)"],
      allowNotSure: true,
      allowOther: true,
      allowExplanation: true,
      mandatory: true,
      answerStatus: "unanswered",
      tones: buildToneVariants(qText, context),
      branchRules: [],
      selectedForClient: true,
    });
  }

  // 2. Questions from Hidden Dependencies (e.g. Delivery / Booking / Payment decisions)
  for (const hd of hiddenDecisions) {
    if (!validIds.has(hd.sourceItemId)) continue;
    if (hd.triggerFeature === "Delivery") {
      const qText = "How should customers get their orders?";
      rawQuestions.push({
        id: `Q_HD_DELIVERY`,
        text: qText,
        priority: "blocking",
        type: "single_choice",
        reason: "This helps us plan how orders will reach customers.",
        supportingEvidence: `Triggered by "${hd.triggerFeature}"`,
        linkedItemIds: [hd.sourceItemId],
        quickOptions: [
          "We deliver to local homes",
          "A delivery company handles it",
          "Pickup and local delivery",
        ],
        allowNotSure: true,
        allowOther: true,
        allowExplanation: true,
        mandatory: false,
        answerStatus: "unanswered",
        tones: buildToneVariants(qText, context),
        branchRules: [
          {
            id: "BR_DELIVERY_DETAIL",
            whenAnswerIncludes: ["local", "in-house", "limited"],
            whenConfidence: "any",
            spawnQuestionIds: ["Q_BRANCH_DELIVERY_RULES"],
            skipQuestionIds: [],
            note: "Ask delivery fee, minimum order, and time slots",
          },
        ],
        selectedForClient: true,
      });
    } else if (hd.triggerFeature === "Booking / Scheduling") {
      const clinic=topicFor((context.projectName||'')+' '+items.map(i=>i.quote).join(' '))==='clinic'
      const qText = clinic?"How should patients book a visit?":"How should bookings work?";
      rawQuestions.push({
        id: `Q_HD_BOOKING`,
        text: qText,
        priority: "blocking",
        type: "single_choice",
        reason: "This tells us when to confirm a booking.",
        supportingEvidence: `Triggered by "${hd.triggerFeature}"`,
        linkedItemIds: [hd.sourceItemId],
        quickOptions: [
          "Time-slot booking with instant confirmation",
          "I will confirm each booking myself",
          clinic?"Call the clinic":"Pre-order for pickup",
        ],
        allowNotSure: true,
        allowOther: true,
        allowExplanation: true,
        mandatory: false,
        answerStatus: "unanswered",
        tones: buildToneVariants(qText, context),
        branchRules: [
          {
            id: "BR_BOOKING_PAYMENT",
            whenAnswerIncludes: ["instant", "time-slot", "pre-order", "inquiry"],
            whenConfidence: "any",
            spawnQuestionIds: ["Q_BRANCH_PAYMENT_METHOD"],
            skipQuestionIds: [],
            note: "Check whether booking/delivery requires online payment",
          },
        ],
        selectedForClient: true,
      });
    } else if (hd.triggerFeature === "Online Payments") {
      const qText = "Which payment method should customers use first?";
      rawQuestions.push({
        id: `Q_HD_PAYMENT`,
        text: qText,
        priority: "blocking",
        type: "single_choice",
        reason: "This tells us how people will pay.",
        supportingEvidence: `Triggered by "${hd.triggerFeature}"`,
        linkedItemIds: [hd.sourceItemId],
        quickOptions: [
          "UPI",
          "Automatic checkout (Card / Stripe / Razorpay)",
          "Cash on Delivery (COD)",
          "Pay on pickup / invoice",
        ],
        allowNotSure: true,
        allowOther: true,
        allowExplanation: true,
        mandatory: false,
        answerStatus: "unanswered",
        tones: buildToneVariants(qText, context),
        branchRules: [
          {
            id: "BR_PAY_UPI",
            whenAnswerIncludes: ["upi"],
            whenConfidence: "any",
            spawnQuestionIds: ["Q_BRANCH_UPI_TIMING"],
            skipQuestionIds: [],
          },
          {
            id: "BR_PAY_COD",
            whenAnswerIncludes: ["cod", "cash on delivery"],
            whenConfidence: "any",
            spawnQuestionIds: ["Q_BRANCH_COD_SCOPE"],
            skipQuestionIds: ["Q_BRANCH_UPI_PROOF"],
          },
          {
            id: "BR_PAY_AUTO",
            whenAnswerIncludes: ["automatic checkout"],
            whenConfidence: "any",
            spawnQuestionIds: [],
            skipQuestionIds: ["Q_BRANCH_UPI_TIMING", "Q_BRANCH_UPI_PROOF"],
          },
        ],
        selectedForClient: true,
      });
    }
  }

  // 3. Questions from Unclear items
  const unclearByCategory = new Map<string, Item[]>();
  for (const item of items) {
    if (item.status !== "unclear") continue;
    const list = unclearByCategory.get(item.category) ?? [];
    list.push(item);
    unclearByCategory.set(item.category, list);
  }

  for (const [category, catItems] of unclearByCategory.entries()) {
    const linked = catItems.map((i) => i.id).filter((id) => validIds.has(id));
    if (linked.length === 0) continue;

    const terms = Array.from(new Set(catItems.flatMap((i) => i.vagueTerms ?? [])));
    const quoteSample = catItems[0].quote ?? terms[0] ?? category;
    const readingMatch = readings.find((r) => linked.includes(r.itemId ?? ""));
    const dimMatch = DECISION_DIMENSIONS.find((d) => d.category === category);

    let qText = "";
    let quickOptions: string[] | undefined;
    let qType: QuestionType = dimMatch?.questionType ?? "single_choice";

    if (category === "Date/Deadline") {
      qText = "When do you need it ready?";
      quickOptions = ["Within 1 week", "2-3 weeks", "1 month", "Flexible"];
      qType = "date";
    } else if (category === "Design/Brand") {
      qText = "Which look do you like best?";
      quickOptions = styles;
      qType = "single_choice";
    } else if (category === "Budget") {
      qText = "How much can you spend?";
      quickOptions = ["Under ₹25,000","₹25,000 to ₹50,000","Over ₹50,000","Need estimate first"];
      qType = "budget_range";
    } else if (category === "Page/Screen") {
      qText = "Which pages should we make first?";
      quickOptions = ["1 landing page", "3-5 pages", "6+ pages"];
      qType = "single_choice";
    } else {
      qText = `What do you mean by “${quoteSample}”?`;
      quickOptions = readingMatch?.readings.map((r) => r.label);
    }

    const priority: QuestionPriority = BLOCKING_CATEGORIES.has(category)
      ? "blocking"
      : IMPORTANT_CATEGORIES.has(category)
        ? "important"
        : "nice";

    rawQuestions.push({
      id: `Q_U_${rawQuestions.length + 1}`,
      text: qText,
      priority,
      type: qType,
      reason: category==="Design/Brand"?"Your choice helps us pick colors, fonts and pictures.":"This helps us understand what you want before we start.",
      supportingEvidence: quoteSample,
      linkedItemIds: linked,
      dimensionId: dimMatch?.id,
      quickOptions,
      allowNotSure: true,
      allowOther: true,
      allowExplanation: true,
      mandatory: priority === "blocking",
      answerStatus: "unanswered",
      tones: buildToneVariants(qText, context),
      branchRules:
        category === "Budget"
          ? [
              {
                id: "BR_BUDGET_HELP",
                whenAnswerIncludes: ["need estimate", "not sure"],
                whenConfidence: "not_sure",
                spawnQuestionIds: ["Q_BRANCH_BUDGET_TIER"],
                skipQuestionIds: [],
              },
            ]
          : [],
      selectedForClient: true,
    });
  }

  // 4. Questions from Missing dimensions
  for (const dim of DECISION_DIMENSIONS) {
    const missingItems = items.filter(
      (i) => i.category === dim.category && i.status === "missing"
    );
    if (missingItems.length === 0) continue;
    if (unclearByCategory.has(dim.category)) continue;

    const linked = missingItems.map((i) => i.id).filter((id) => validIds.has(id));
    if (linked.length === 0) continue;

    const priority: QuestionPriority = BLOCKING_CATEGORIES.has(dim.category)
      ? "blocking"
      : IMPORTANT_CATEGORIES.has(dim.category)
        ? "important"
        : "nice";

    rawQuestions.push({
      id: `Q_M_${rawQuestions.length + 1}`,
      text: dim.blockingQuestion,
      priority,
      type: dim.questionType,
      reason: dim.category==="Design/Brand"?"Pick the colors and style that feel right for you.":"We need this detail to plan the work with you.",
      supportingEvidence: "Missing from initial message",
      linkedItemIds: linked,
      dimensionId: dim.id,
      quickOptions: dim.quickOptions,
      allowNotSure: true,
      allowOther: true,
      allowExplanation: true,
      mandatory: false,
      answerStatus: "unanswered",
      tones: buildToneVariants(dim.blockingQuestion, context),
      branchRules:
        dim.category === "Budget"
          ? [
              {
                id: "BR_MISSING_BUDGET_TIER",
                whenAnswerIncludes: ["need estimate", "not sure"],
                whenConfidence: "not_sure",
                spawnQuestionIds: ["Q_BRANCH_BUDGET_TIER"],
                skipQuestionIds: [],
              },
            ]
          : [],
      selectedForClient: true,
    });
  }

  const seenText = new Set<string>();
  const filtered = rawQuestions
    .map((q) => ({
      ...q,
      linkedItemIds: q.linkedItemIds.filter((id) => validIds.has(id)),
    }))
    .filter((q) => {
      if (q.linkedItemIds.length === 0) return false;
      const norm = q.text.toLowerCase();
      if (seenText.has(norm)) return false;
      seenText.add(norm);
      return true;
    });

  filtered.sort((a, b) => {
    const pDiff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
    const visual=Number(b.quickOptions?.includes(styles[0])||false)-Number(a.quickOptions?.includes(styles[0])||false)
    if (pDiff === 0 && visual) return visual
    if (pDiff !== 0) return pDiff;
    return b.linkedItemIds.length - a.linkedItemIds.length;
  });

  // Cap initial batch at 8 high-value decision questions
  return filtered.slice(0, 8).map((q, idx) => ({
    ...q,
    id: q.id.startsWith("Q_HD_") ? q.id : `Q${idx + 1}`,
  }));
}

