import { VAGUE_LEXICON } from "../rules/lexicons";
import { buildRequirementDependencies, discoverHiddenDecisions, generateAcceptanceCriteria } from "../rules/dependencies";
import { buildDecisionMapAndGaps } from "../pipeline/stage5";
import { generateExpectationReadings } from "../pipeline/stage6";
import { buildToneVariants } from "../pipeline/stage7";
import { computeReadiness } from "../pipeline/stage9";
import { composeBrief } from "../compose/brief";
import type {
  Category,
  ClientAnswerInput,
  ContextConfig,
  Item,
  Question,
  Tension,
  VersionSnapshot,
} from "../schema";

/**
 * Dynamic Branch Question Templates (S8/S9 Adaptive Engine).
 * Only spawned when an answer triggers the branch—never shown upfront as boilerplate.
 */
function createBranchQuestion(
  branchId: string,
  parentQuestion: Question,
  context: ContextConfig
): Question | null {
  const linked = parentQuestion.linkedItemIds;

  switch (branchId) {
    case "Q_BRANCH_DELIVERY_RULES": {
      const text = "Which delivery rule matters most?";
      return {
        id: "Q_BRANCH_DELIVERY_RULES",
        text,
        priority: "blocking",
        type: "single_choice",
        reason: "Delivery rules (radius, fee, time slots) directly change checkout logic and customer expectations.",
        supportingEvidence: "Follow-up from your delivery choice",
        linkedItemIds: linked,
        quickOptions: [
          "Free within 5km, flat fee beyond",
          "Fixed delivery slots (morning/evening)",
          "Minimum order required for delivery",
          "Same-day on-demand only",
        ],
        allowNotSure: true,
        allowOther: true,
        allowExplanation: true,
        mandatory: false,
        answerStatus: "unanswered",
        tones: buildToneVariants(text, context),
        branchRules: [],
        followUpForQuestionId: parentQuestion.id,
        selectedForClient: true,
      };
    }
    case "Q_BRANCH_PAYMENT_METHOD": {
      const text = "How should people pay?";
      return {
        id: "Q_BRANCH_PAYMENT_METHOD",
        text,
        priority: "blocking",
        type: "single_choice",
        reason: "Knowing if payment happens upfront or offline determines whether a payment gateway is needed in v1.",
        supportingEvidence: "Follow-up from your booking/delivery choice",
        linkedItemIds: linked,
        quickOptions: [
          "UPI",
          "Automatic checkout (Card / Stripe / Razorpay)",
          "Cash on Delivery (COD)",
          "Pay at pickup (no online payment in v1)",
        ],
        allowNotSure: true,
        allowOther: true,
        allowExplanation: true,
        mandatory: false,
        answerStatus: "unanswered",
        tones: buildToneVariants(text, context),
        branchRules: [
          {
            id: "BR_UPI_SUB",
            whenAnswerIncludes: ["upi"],
            whenConfidence: "any",
            spawnQuestionIds: ["Q_BRANCH_UPI_TIMING"],
            skipQuestionIds: [],
          },
          {
            id: "BR_COD_SUB",
            whenAnswerIncludes: ["cod", "cash on delivery"],
            whenConfidence: "any",
            spawnQuestionIds: ["Q_BRANCH_COD_SCOPE"],
            skipQuestionIds: ["Q_BRANCH_UPI_PROOF"],
          },
          {
            id: "BR_AUTO_SUB",
            whenAnswerIncludes: ["automatic checkout"],
            whenConfidence: "any",
            spawnQuestionIds: [],
            skipQuestionIds: ["Q_BRANCH_UPI_TIMING", "Q_BRANCH_UPI_PROOF"],
          },
        ],
        followUpForQuestionId: parentQuestion.id,
        selectedForClient: true,
      };
    }
    case "Q_BRANCH_UPI_TIMING": {
      const text = "When should people pay with UPI?";
      return {
        id: "Q_BRANCH_UPI_TIMING",
        text,
        priority: "blocking",
        type: "single_choice",
        reason: "Paying after the order requires manual or screenshot verification, whereas checkout gateway integration verifies automatically.",
        supportingEvidence: "You chose UPI payment",
        linkedItemIds: linked,
        quickOptions: [
          "Automatic gateway at checkout",
          "Pay via UPI QR / ID after placing order",
        ],
        allowNotSure: true,
        allowOther: true,
        allowExplanation: true,
        mandatory: false,
        answerStatus: "unanswered",
        tones: buildToneVariants(text, context),
        branchRules: [
          {
            id: "BR_UPI_AFTER",
            whenAnswerIncludes: ["after"],
            whenConfidence: "any",
            spawnQuestionIds: ["Q_BRANCH_UPI_PROOF"],
            skipQuestionIds: [],
          },
          {
            id: "BR_UPI_CHECKOUT",
            whenAnswerIncludes: ["automatic", "checkout"],
            whenConfidence: "any",
            spawnQuestionIds: [],
            skipQuestionIds: ["Q_BRANCH_UPI_PROOF"],
          },
        ],
        followUpForQuestionId: parentQuestion.id,
        selectedForClient: true,
      };
    }
    case "Q_BRANCH_UPI_PROOF": {
      const text = "How will you check proof of payment?";
      return {
        id: "Q_BRANCH_UPI_PROOF",
        text,
        priority: "important",
        type: "single_choice",
        reason: "Prevents unverified orders from entering your kitchen or fulfillment queue.",
        supportingEvidence: "Follow-up from post-order UPI selection",
        linkedItemIds: linked,
        quickOptions: [
          "Customer uploads screenshot on site",
          "Customer sends screenshot on WhatsApp",
          "Owner checks bank app manually",
        ],
        allowNotSure: true,
        allowOther: true,
        allowExplanation: true,
        mandatory: false,
        answerStatus: "unanswered",
        tones: buildToneVariants(text, context),
        branchRules: [],
        followUpForQuestionId: parentQuestion.id,
        selectedForClient: true,
      };
    }
    case "Q_BRANCH_COD_SCOPE": {
      const text = "Who can pay in cash on delivery?";
      return {
        id: "Q_BRANCH_COD_SCOPE",
        text,
        priority: "important",
        type: "single_choice",
        reason: "Protects against unpaid cancellations on custom or long-distance orders.",
        supportingEvidence: "You chose Cash on Delivery",
        linkedItemIds: linked,
        quickOptions: [
          "All orders",
          "Specific pin codes / areas only",
          "Orders under a maximum value cap",
        ],
        allowNotSure: true,
        allowOther: true,
        allowExplanation: true,
        mandatory: false,
        answerStatus: "unanswered",
        tones: buildToneVariants(text, context),
        branchRules: [],
        followUpForQuestionId: parentQuestion.id,
        selectedForClient: true,
      };
    }
    case "Q_BRANCH_BUDGET_TIER": {
      const text =
        "Which option feels right for your budget?";
      return {
        id: "Q_BRANCH_BUDGET_TIER",
        text,
        priority: "important",
        type: "single_choice",
        reason: "Helps us propose realistic v1 scope options without guessing your price comfort.",
        supportingEvidence: "You marked budget as unsure / needing estimate",
        linkedItemIds: linked,
        quickOptions: [
          "Just the basics",
          "A custom design",
          "More features and tools",
        ],
        allowNotSure: true,
        allowOther: true,
        allowExplanation: true,
        mandatory: false,
        answerStatus: "unanswered",
        tones: buildToneVariants(text, context),
        branchRules: [],
        followUpForQuestionId: parentQuestion.id,
        selectedForClient: true,
      };
    }
    default:
      return null;
  }
}

export function isVagueAnswer(answerText: string): string | null {
  const trimmed = answerText.trim().toLowerCase();
  if (!trimmed) return null;
  if (trimmed === "other" || trimmed === "maybe" || trimmed === "depends" || trimmed === "tbd") {
    return trimmed;
  }
  for (const v of VAGUE_LEXICON) {
    const escaped = v.term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`^${escaped}$|\\b${escaped}\\b`, "i").test(trimmed) && trimmed.split(/\s+/).length <= 5) {
      return v.term;
    }
  }
  return null;
}

export interface AdaptiveQuizState {
  activeQuestions: Question[];
  skippedQuestionIds: string[];
  updatedItems: Item[];
  updatedTensions: Tension[];
  stoppingConditionMet: boolean;
  stoppingReason: string;
}

/**
 * Evaluates all client answers (supporting back/edit/recalculate) to:
 * - Spawn conditional branches & hidden-dependency follow-ups
 * - Skip obsolete branches when answers change
 * - Detect vague answers and spawn a gentle clarifying follow-up
 * - Keep "Not sure" and "Skipped" strictly unresolved
 * - Detect conflicts against earlier statements and ask the client to resolve
 * - Update linked requirements with verified source="quiz_answer"
 */
export function evaluateAdaptiveQuiz(params: {
  baseQuestions: Question[];
  responses: ClientAnswerInput[];
  items: Item[];
  tensions: Tension[];
  context: ContextConfig;
}): AdaptiveQuizState {
  const responseMap = new Map<string, ClientAnswerInput>();
  for (const r of params.responses) {
    responseMap.set(r.questionId, r);
  }

  const queue: Question[] = params.baseQuestions
    .filter((q) => q.selectedForClient !== false)
    .map((q) => ({ ...q }));

  const spawnedMap = new Map<string, Question>();
  const skipSet = new Set<string>();
  const resolvedItemsMap = new Map<string, Item>(params.items.map((i) => [i.id, { ...i }]));
  const updatedTensions = params.tensions.map((t) => ({ ...t }));
  let nextIdNum =
    params.items.reduce((max, i) => {
      const n = Number(i.id.replace(/\D/g, ""));
      return !Number.isNaN(n) && n > max ? n : max;
    }, 0) + 1;

  // Iterate dynamically so newly spawned branch questions can also match later responses
  const visitedIds = new Set<string>();
  let idx = 0;

  while (idx < queue.length) {
    const q = queue[idx];
    idx += 1;
    if (visitedIds.has(q.id) || skipSet.has(q.id)) continue;
    visitedIds.add(q.id);

    const resp = responseMap.get(q.id);
    if (!resp) continue;

    const answerStr = Array.isArray(resp.answerValue)
      ? resp.answerValue.join(", ")
      : resp.answerValue;
    const fullAnswer = [answerStr, resp.explanation].filter(Boolean).join(" — ").trim();
    const lowerAnswer = answerStr.toLowerCase();

    // Update answer status on question
    if (resp.answerConfidence === "not_sure") {
      q.answerStatus = "not_sure";
      q.resolved = false;
    } else if (resp.answerConfidence === "skipped") {
      q.answerStatus = "skipped";
      q.resolved = false;
    } else {
      const vagueHit = q.quickOptions?.includes(answerStr) && !/^(Other|Not sure|Need estimate first|Mix . TBD)$/i.test(answerStr) ? null : isVagueAnswer(fullAnswer);
      if (vagueHit || /^(need estimate first|please help me choose)$/i.test(answerStr) || resp.answerConfidence === "guess" || /^(not sure|skipped|unsure|unknown|no idea|i don.t know)$/i.test(answerStr.trim())) {
        if (!q.followUpForQuestionId && !/need estimate first/i.test(answerStr)) {
          const detail = "Could you give a specific example or detail for this decision? " + q.text;
          queue.splice(idx,0,{...q,id:"Q_DETAIL_"+q.id,text:detail,quickOptions:[],type:"short_text",followUpForQuestionId:q.id,branchRules:[],mandatory:false});
        }
        q.answerStatus = "needs_followup";
        q.resolved = false;
      } else if (
        (answerStr === "Other" || lowerAnswer === "other") &&
        (!resp.explanation || resp.explanation.trim().length < 4)
      ) {
        q.answerStatus = "needs_followup";
        q.resolved = false;
        const followId = `Q_FOLLOW_${q.id}`;
        if (!spawnedMap.has(followId)) {
          const fq: Question = {
            id: followId,
            text: `You selected "Other" for "${q.text}"—could you share a brief detail in your own words?`,
            priority: q.priority,
            type: "short_text",
            reason: "Clarifies your custom choice so nothing is guessed.",
            supportingEvidence: "Selected 'Other' without detail",
            linkedItemIds: q.linkedItemIds,
            allowNotSure: true,
            allowOther: false,
            allowExplanation: false,
            mandatory: false,
            answerStatus: "unanswered",
            tones: buildToneVariants(
              `Could you share a brief detail for: ${q.text}`,
              params.context
            ),
            branchRules: [],
            followUpForQuestionId: q.id,
            selectedForClient: true,
          };
          spawnedMap.set(followId, fq);
          queue.splice(idx, 0, fq);
        }
      } else {
        q.answerStatus = "resolved";
        q.resolved = true;
        if(q.id.startsWith("Q_DETAIL_")){const parent=queue.find(x=>x.id===q.followUpForQuestionId);if(parent){parent.answerStatus="resolved";parent.resolved=true}}

        // Check if answer conflicts with an existing item (e.g. 4 months vs within 1 week)
        const conflictCheck = q.id.startsWith("Q_CONFLICT_") ? null : checkAnswerConflict(q, fullAnswer, Array.from(resolvedItemsMap.values()));
        if (conflictCheck) {
          q.resolved=false; q.answerStatus="needs_followup";
          const conflictItemId = `I${nextIdNum++}`;
          const linkedFirst = resolvedItemsMap.get(q.linkedItemIds[0]);
          const category: Category = linkedFirst?.category ?? "Constraint";
          resolvedItemsMap.set(conflictItemId, {
            id: conflictItemId,
            category,
            statement: `Conflict raised: "${fullAnswer}" vs earlier "${conflictCheck.earlierQuote}"`,
            status: "conflict",
            priority: "must",
            quote: fullAnswer,
            source: "quiz_answer",
            spanIds: [],
            reason: conflictCheck.explanation,
            origin: "client",
            verified: true,
            confidence: 0.9,
            relatedItemIds: [conflictCheck.earlierItemId],
            userEdited: false,
            versionHistory: [],
          });
          updatedTensions.push({
            id: `T${updatedTensions.length + 1}`,
            title: `Answer conflicts with earlier request ("${conflictCheck.earlierQuote}")`,
            explanation: conflictCheck.explanation,
            severity: "high",
            itemIds: [conflictCheck.earlierItemId, conflictItemId],
            quotes: [conflictCheck.earlierQuote, fullAnswer],
            status: "unresolved",
          });
          const resolveId = `Q_CONFLICT_${q.id}`;
          if (!spawnedMap.has(resolveId)) {
            const cq: Question = {
              id: resolveId,
              text: `Earlier your message noted "${conflictCheck.earlierQuote}", and now you selected "${fullAnswer}". Which one should we follow?`,
              priority: "blocking",
              type: "single_choice",
              reason: "BriefReady never picks silently between conflicting client statements.",
              supportingEvidence: `${conflictCheck.earlierQuote} vs ${fullAnswer}`,
              linkedItemIds: [conflictCheck.earlierItemId, conflictItemId],
              quickOptions: [
                `Keep "${fullAnswer}"`,
                `Keep "${conflictCheck.earlierQuote}"`,
                "Phased approach for both",
              ],
              allowNotSure: false,
              allowOther: true,
              allowExplanation: true,
              mandatory: true,
              answerStatus: "unanswered",
              tones: buildToneVariants(
                `Which should we follow: "${fullAnswer}" or "${conflictCheck.earlierQuote}"?`,
                params.context
              ),
              branchRules: [],
              followUpForQuestionId: q.id,
              selectedForClient: true,
            };
            spawnedMap.set(resolveId, cq);
            queue.splice(idx, 0, cq);
          }
        } else {
          // Promote / record verified quiz answer item
          if(q.id.startsWith("Q_CONFLICT_")){
            const conflictId=q.linkedItemIds[1];
            resolvedItemsMap.delete(conflictId);
            for(const t of updatedTensions) if(t.itemIds.includes(conflictId)) t.status="resolved";
            const prior=resolvedItemsMap.get(q.linkedItemIds[0]);
            if(prior) prior.status="unclear";
            const parent=queue.find(x=>x.id===q.followUpForQuestionId);
            if(parent){parent.resolved=true;parent.answerStatus="resolved"}
          }
          const targetId = q.linkedItemIds[0];
          const targetItem = resolvedItemsMap.get(targetId);
          if (targetItem) {
            if (q.id!=="Q_BRANCH_BUDGET_TIER" && (targetItem.status === "missing" || targetItem.status === "unclear" || targetItem.status === "conflict")) {
              resolvedItemsMap.set(targetId, {
                ...targetItem,
                status: "confirmed",
                statement: `${targetItem.category}: ${fullAnswer}`,
                quote: fullAnswer,
                source: "quiz_answer", offsets:undefined, spanIds:[],
                origin: "client",
                verified: true,
                confidence: resp.answerConfidence === "definite" ? 1 : 0.85,
                reason: `Confirmed by client answer to ${q.id}`,
                vagueTerms: undefined,
                updatedAt: new Date().toISOString(),
              });
            } else {
              // Add complementary confirmed item from follow-up question
              const extraId = `I${nextIdNum++}`;
              resolvedItemsMap.set(extraId, {
                id: extraId,
                category: q.id==="Q_BRANCH_BUDGET_TIER"?"Constraint":targetItem.category,
                statement: q.id==="Q_BRANCH_BUDGET_TIER"?"Preferred level: "+fullAnswer:`${targetItem.category} detail: ${fullAnswer}`,
                status: "confirmed",
                priority: "unset",
                quote: fullAnswer,
                source: "quiz_answer",
                spanIds: [],
                reason: `Confirmed by client answer to ${q.id}`,
                origin: "client",
                verified: true,
                confidence: 0.95,
                relatedItemIds: [targetId],
                userEdited: false,
                versionHistory: [],
              });
            }
            q.resolvedByItemId = targetId;
          }
        }
      }
    }

    // Apply branching rules on this question
    for (const rule of q.branchRules ?? []) {
      const confidenceMatch =
        rule.whenConfidence === "any" ||
        (rule.whenConfidence === "not_sure" && (resp.answerConfidence === "not_sure" || /need estimate first/i.test(answerStr))) ||
        (rule.whenConfidence === "vague" && Boolean(isVagueAnswer(fullAnswer)));

      const textMatch =
        rule.whenAnswerIncludes.length === 0 ||
        rule.whenAnswerIncludes.some((kw) => lowerAnswer.includes(kw.toLowerCase()));

      if (confidenceMatch && textMatch && (q.resolved || rule.whenConfidence!=="any")) {
        for (const skipId of rule.skipQuestionIds) {
          skipSet.add(skipId);
        }
        for (const spawnId of rule.spawnQuestionIds) {
          if (spawnId==="Q_BRANCH_PAYMENT_METHOD" && queue.some(x=>x.id==="Q_HD_PAYMENT")) continue; if (skipSet.has(spawnId) || spawnedMap.has(spawnId)) continue;
          const branchQ = createBranchQuestion(spawnId, q, params.context);
          if (branchQ) {
            spawnedMap.set(spawnId, branchQ);
            queue.splice(idx, 0, branchQ);
          }
        }
      }
    }
  }

  const activeQuestions = queue.filter((q) => !skipSet.has(q.id));
  const unansweredBlocking = activeQuestions.filter(
    (q) => q.priority === "blocking" && q.answerStatus !== "resolved"
  );
  const unansweredImportant = activeQuestions.filter(
    (q) => q.priority === "important" && q.answerStatus !== "resolved"
  );

  const stoppingConditionMet =
    unansweredBlocking.length === 0 && unansweredImportant.length === 0;
  const stoppingReason = stoppingConditionMet
    ? "All essential blocking and important project decisions have been addressed."
    : `${unansweredBlocking.length} blocking and ${unansweredImportant.length} important decision(s) still need clarity.`;

  return {
    activeQuestions,
    skippedQuestionIds: Array.from(skipSet),
    updatedItems: Array.from(resolvedItemsMap.values()),
    updatedTensions,
    stoppingConditionMet,
    stoppingReason,
  };
}

function checkAnswerConflict(
  question: Question,
  answer: string,
  items: Item[]
): { earlierItemId: string; earlierQuote: string; explanation: string } | null {
  const lower = answer.toLowerCase();
  if (question.id.startsWith("Q_CONFLICT_")) return null;

  // Timeline contradiction: e.g. client previously said "4 months" and now picks "Within 1 week"
  if (/\bwithin\s+1\s+week\b|\b3-5\s+days\b/i.test(lower)) {
    const longTimeline = items.find(
      (i) =>
        i.category === "Date/Deadline" &&
        i.source !== "quiz_answer" &&
        /\b([2-9]|1[0-2])\s+months?\b/i.test(i.quote ?? "")
    );
    if (longTimeline && longTimeline.quote) {
      return {
        earlierItemId: longTimeline.id,
        earlierQuote: longTimeline.quote,
        explanation: `Selected "${answer}" conflicts with earlier timeline statement "${longTimeline.quote}".`,
      };
    }
  }
  return null;
}

export function rebuildSnapshotAfterQuiz(params: {
  prevSnapshot: VersionSnapshot;
  context: ContextConfig;
  responses: ClientAnswerInput[];
  clientApproved?: boolean;
}): VersionSnapshot {
  const evaluated = evaluateAdaptiveQuiz({
    baseQuestions: params.prevSnapshot.questions,
    responses: params.responses,
    items: params.prevSnapshot.items,
    tensions: params.prevSnapshot.tensions,
    context: params.context,
  });

  const { dimensions, itemsWithMissing } = buildDecisionMapAndGaps(
    evaluated.updatedItems
  );
  const dependencies = buildRequirementDependencies(itemsWithMissing);
  const hiddenDecisions = discoverHiddenDecisions(itemsWithMissing);
  const readings = generateExpectationReadings(itemsWithMissing);
  const acceptanceCriteria = generateAcceptanceCriteria(itemsWithMissing);
  const { brief, checklist } = composeBrief(
    params.prevSnapshot.requestText,
    itemsWithMissing,
    evaluated.activeQuestions,
    {
      dependencies,
      hiddenDecisions,
      tensions: evaluated.updatedTensions,
      acceptanceCriteria,
      clientApproved: Boolean(params.clientApproved),
    }
  );
  const readiness = computeReadiness(
    dimensions,
    evaluated.updatedTensions,
    Boolean(params.clientApproved)
  );

  const start=params.prevSnapshot.readiness.weightedCoverage
  const clear=evaluated.activeQuestions.filter(q=>q.answerStatus==="resolved").length
  const total=evaluated.activeQuestions.length
  // Each root has equal credit. A new follow-up cannot take away earned points on unrelated questions.
  const roots=evaluated.activeQuestions.filter(q=>!q.followUpForQuestionId)
  function credit(id:string):number{
    const q=evaluated.activeQuestions.find(x=>x.id===id)
    if(q?.answerStatus!=="resolved")return 0
    const children=evaluated.activeQuestions.filter(x=>x.followUpForQuestionId===id)
    return children.length?0.6+0.4*children.reduce((sum,x)=>sum+credit(x.id),0)/children.length:1
  }
  const fraction=roots.reduce((sum,q)=>sum+credit(q.id),0)/Math.max(1,roots.length)
  const bonus=Math.round(Math.min(3*roots.length,(92-start)*0.25)*fraction)
  const addedPenalty=Math.max(0,readiness.unresolvedConflictPenalty-params.prevSnapshot.readiness.unresolvedConflictPenalty)
  readiness.weightedCoverage=Math.min(params.clientApproved?100:92,Math.max(readiness.weightedCoverage,start+bonus-addedPenalty))
  return {
    ...params.prevSnapshot, quizScore:{start,ready:readiness.weightedCoverage,clear,total},
    diff: {
      addedItemIds: itemsWithMissing.filter(i=>!params.prevSnapshot.items.some(x=>x.id===i.id)).map(i=>i.id),
      stillOpenItemIds: itemsWithMissing.filter(i=>["missing","unclear","conflict"].includes(i.status)).map(i=>i.id),
      resolvedItemIds: itemsWithMissing.filter(i=>i.source==="quiz_answer" && i.status==="confirmed" && params.prevSnapshot.items.some(x=>x.id===i.id && x.status!=="confirmed")).map(i=>i.id),
      modifiedItemIds: itemsWithMissing.filter(i=>params.prevSnapshot.items.some(x=>x.id===i.id && x.statement!==i.statement)).map(i=>i.id),
      newlyContradictoryIds:evaluated.updatedTensions.filter(t=>t.status==="unresolved" && !params.prevSnapshot.tensions.some(x=>x.id===t.id)).map(t=>t.id),
      summary:"Quiz changes since publication · "+params.responses.length+" responses"
    },
    n: params.prevSnapshot.n + 1,
    createdAt: new Date().toISOString(),
    items: itemsWithMissing,
    dimensions,
    tensions: evaluated.updatedTensions,
    dependencies,
    hiddenDecisions,
    readings,
    brief,
    checklist,
    acceptanceCriteria,
    questions: evaluated.activeQuestions,
    readiness,
  };
}


