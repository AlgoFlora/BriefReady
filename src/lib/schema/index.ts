import { z } from "zod";

export const StatusSchema = z.enum([
  "confirmed",
  "unclear",
  "missing",
  "inferred",
  "conflict",
  "proposed",
  "rejected",
  "approved",
]);
export type Status = z.infer<typeof StatusSchema>;

export const CategorySchema = z.enum([
  "Goal",
  "Audience",
  "Deliverable",
  "Page/Screen",
  "Feature",
  "Content",
  "Design/Brand",
  "Platform/Tech",
  "Integration",
  "Date/Deadline",
  "Budget",
  "Responsibility",
  "Constraint",
  "Revision/Process",
  "Acceptance/Done",
  "Non-functional",
  "Exclusion",
]);
export type Category = z.infer<typeof CategorySchema>;

export const PriorityLevelSchema = z.enum([
  "must",
  "should",
  "could",
  "not_required",
  "unset",
]);
export type PriorityLevel = z.infer<typeof PriorityLevelSchema>;

export const ItemSourceSchema = z.enum([
  "request",
  "reply",
  "quiz_answer",
  "media",
  "owner",
]);
export type ItemSource = z.infer<typeof ItemSourceSchema>;

export const ItemOriginSchema = z.enum([
  "llm",
  "code",
  "critic",
  "owner",
  "client",
]);
export type ItemOrigin = z.infer<typeof ItemOriginSchema>;

export const MediaReferenceSchema = z.object({
  assetId: z.string(),
  filename: z.string(),
  kind: z.enum(["image", "pdf", "docx", "txt", "audio", "video"]),
  page: z.number().int().positive().optional(),
  timestampSec: z.number().nonnegative().optional(),
  excerpt: z.string().optional(),
});
export type MediaReference = z.infer<typeof MediaReferenceSchema>;

export const ItemVersionEntrySchema = z.object({
  version: z.number().int().positive(),
  status: StatusSchema,
  statement: z.string(),
  reason: z.string(),
  changedAt: z.string(),
  changedBy: z.string(),
});

export const ItemSchema = z
  .object({
    id: z.string().min(1),
    category: CategorySchema,
    statement: z.string().min(1),
    status: StatusSchema,
    priority: PriorityLevelSchema.default("unset"),
    quote: z.string().optional(),
    source: ItemSourceSchema,
    spanIds: z.array(z.string()).default([]),
    offsets: z
      .tuple([z.number().int().nonnegative(), z.number().int().nonnegative()])
      .optional(),
    mediaRef: MediaReferenceSchema.optional(),
    vagueTerms: z.array(z.string()).optional(),
    reason: z.string().min(1),
    origin: ItemOriginSchema,
    verified: z.boolean(),
    confidence: z.number().min(0).max(1).default(0.9),
    relatedItemIds: z.array(z.string()).default([]),
    userEdited: z.boolean().default(false),
    ownerNote: z.string().optional(),
    versionHistory: z.array(ItemVersionEntrySchema).default([]),
    createdAt: z.string().optional(),
    updatedAt: z.string().optional(),
  })
  .superRefine((item, ctx) => {
    if (item.status === "confirmed" && !item.verified) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Confirmed items must have verified === true (Evidence Lock).",
      });
    }
    if (
      (item.status === "confirmed" || item.status === "unclear") &&
      (!item.quote || item.quote.trim().length === 0) &&
      !item.mediaRef
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Items with status "${item.status}" must cite a non-empty quote or media reference.`,
      });
    }
    if (item.status === "unclear" && !item.verified) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Unclear items citing a quote must pass Evidence Lock verification.",
      });
    }
    if (
      item.status === "confirmed" &&
      !item.mediaRef &&
      item.source !== "quiz_answer" &&
      (!item.offsets || item.offsets[1] <= item.offsets[0])
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Confirmed text items must have valid character offsets [start, end].",
      });
    }
    if (item.status === "missing" && item.quote && item.quote.trim().length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Missing items cannot carry a quote.",
      });
    }
  });
export type Item = z.infer<typeof ItemSchema>;

export const QuestionPrioritySchema = z.enum(["blocking", "important", "nice"]);
export type QuestionPriority = z.infer<typeof QuestionPrioritySchema>;

export const QuestionTypeSchema = z.enum([
  "single_choice",
  "multi_choice",
  "yes_no",
  "short_text",
  "long_text",
  "number",
  "budget_range",
  "date",
  "time",
  "file_upload",
  "image_upload",
  "ranking",
  "conditional",
]);
export type QuestionType = z.infer<typeof QuestionTypeSchema>;

export const QuestionAnswerStatusSchema = z.enum([
  "unanswered",
  "answered",
  "not_sure",
  "skipped",
  "needs_followup",
  "resolved",
]);
export type QuestionAnswerStatus = z.infer<typeof QuestionAnswerStatusSchema>;

export const QuestionBranchRuleSchema = z.object({
  id: z.string(),
  whenAnswerIncludes: z.array(z.string()).default([]),
  whenConfidence: z.enum(["any", "not_sure", "vague"]).default("any"),
  spawnQuestionIds: z.array(z.string()).default([]),
  skipQuestionIds: z.array(z.string()).default([]),
  note: z.string().optional(),
});
export type QuestionBranchRule = z.infer<typeof QuestionBranchRuleSchema>;

export const QuestionSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  priority: QuestionPrioritySchema,
  type: QuestionTypeSchema.default("single_choice"),
  reason: z.string().min(1),
  supportingEvidence: z.string().optional(),
  linkedItemIds: z.array(z.string().min(1)).min(1),
  dimensionId: z.string().optional(),
  quickOptions: z.array(z.string()).optional(),
  allowNotSure: z.boolean().default(true),
  allowOther: z.boolean().default(true),
  allowExplanation: z.boolean().default(true),
  mandatory: z.boolean().default(false),
  answerStatus: QuestionAnswerStatusSchema.default("unanswered"),
  tones: z.object({
    whatsapp: z.string().min(1),
    email: z.string().min(1),
    formal: z.string().min(1),
  }),
  branchRules: z.array(QuestionBranchRuleSchema).default([]),
  followUpForQuestionId: z.string().optional(),
  resolved: z.boolean().optional(),
  resolvedByItemId: z.string().optional(),
  selectedForClient: z.boolean().default(true),
});
export type Question = z.infer<typeof QuestionSchema>;

export const ReadingSchema = z.object({
  id: z.string().min(1),
  term: z.string().min(1),
  quote: z.string().min(1),
  itemId: z.string().optional(),
  illustrative: z.literal(true),
  readings: z
    .array(
      z.object({
        label: z.string().min(1),
        impact: z.string().min(1),
      })
    )
    .min(2),
});
export type Reading = z.infer<typeof ReadingSchema>;

export const TensionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  explanation: z.string().min(1),
  severity: z.enum(["high", "medium"]),
  itemIds: z.array(z.string()),
  quotes: z.array(z.string()),
  status: z.enum(["unresolved", "resolved", "tradeoff"]).default("unresolved"),
  resolutionNote: z.string().optional(),
});
export type Tension = z.infer<typeof TensionSchema>;

export const RequirementDependencySchema = z.object({
  id: z.string().min(1),
  sourceItemId: z.string().min(1),
  targetItemId: z.string().min(1),
  relationship: z.enum(["requires", "impacts", "hidden_decision"]),
  explanation: z.string().min(1),
  origin: z.enum(["code", "llm", "owner"]).default("code"),
});
export type RequirementDependency = z.infer<typeof RequirementDependencySchema>;

export const HiddenDecisionPromptSchema = z.object({
  id: z.string().min(1),
  triggerFeature: z.string().min(1),
  sourceItemId: z.string().min(1),
  decisionsNeeded: z.array(z.string().min(1)),
  whyItMatters: z.string().min(1),
  isAssumedFeature: z.literal(false),
});
export type HiddenDecisionPrompt = z.infer<typeof HiddenDecisionPromptSchema>;

export const DecisionDimensionSchema = z.object({
  id: z.string().min(1),
  number: z.number().int().min(1).max(14),
  name: z.string().min(1),
  category: CategorySchema,
  weight: z.number().int().min(1).max(2),
  status: z.enum(["settled", "partial", "open"]),
  itemIds: z.array(z.string()),
});
export type DecisionDimension = z.infer<typeof DecisionDimensionSchema>;

export const BriefLineSchema = z.object({
  id: z.string().min(1),
  section: z.string().min(1),
  sectionOrder: z.number().int().nonnegative().default(0),
  text: z.string().min(1),
  devText: z.string().optional(),
  kind: z.enum(["confirmed", "to_be_confirmed", "open_decision", "note"]),
  sourceItemId: z.string().min(1),
  userEdited: z.boolean().default(false),
  originalText: z.string().optional(),
  note: z.string().optional(),
});
export type BriefLine = z.infer<typeof BriefLineSchema>;

export const AcceptanceCriterionSchema = z.object({
  id: z.string().min(1),
  requirementId: z.string().min(1),
  description: z.string().min(1),
  verificationMethod: z.string().default("Manual test"),
  status: z.enum(["pending", "passed", "failed"]).default("pending"),
  priority: z.enum(["must", "should", "could"]).default("should"),
  source: z.enum(["template", "manual", "ai"]).default("template"),
});
export type AcceptanceCriterion = z.infer<typeof AcceptanceCriterionSchema>;

export const ChecklistItemSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  checked: z.boolean(),
  sourceItemId: z.string().min(1),
  userEdited: z.boolean().default(false),
});
export type ChecklistItem = z.infer<typeof ChecklistItemSchema>;

export const VerificationReportSchema = z.object({
  passed: z.number().int().nonnegative(),
  downgraded: z.number().int().nonnegative(),
  dropped: z.number().int().nonnegative(),
  added: z.number().int().nonnegative(),
  droppedReasons: z.array(z.string()),
  quoteValidityRate: z.number().min(0).max(1),
});
export type VerificationReport = z.infer<typeof VerificationReportSchema>;

export const ReadinessMeterSchema = z.object({
  settledCount: z.number().int().nonnegative().max(14),
  totalDimensions: z.literal(14),
  weightedCoverage: z.number().min(0).max(100),
  reworkRisk: z.enum(["Low", "Medium", "High"]),
  blockingOpenCount: z.number().int().nonnegative(),
  unresolvedConflictPenalty: z.number().nonnegative().default(0),
  clientApproved: z.boolean().default(false),
  blockingReasons: z.array(z.string()).default([]),
  recommendedActions: z.array(z.string()).default([]),
  disclaimer: z.string().min(1),
});
export type ReadinessMeter = z.infer<typeof ReadinessMeterSchema>;

export const SpanSchema = z.object({
  id: z.string().min(1),
  text: z.string(),
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
  source: ItemSourceSchema,
});
export type Span = z.infer<typeof SpanSchema>;

export const PiiKindSchema = z.enum(["email", "phone", "url", "name"]);
export type PiiKind = z.infer<typeof PiiKindSchema>;

export const PrivacySummarySchema = z.object({
  maskedText: z.string(),
  maskedCount: z.number().int().nonnegative(),
  tokens: z.array(
    z.object({
      token: z.string(),
      kind: PiiKindSchema,
    })
  ),
  injectionFlagged: z.boolean(),
  injectionMatches: z.array(z.string()),
  language: z.enum(["english", "hinglish", "other"]),
  nonRequestWarning: z.string().nullable(),
});
export type PrivacySummary = z.infer<typeof PrivacySummarySchema>;

export const ReplyDiffSchema = z.object({
  resolvedItemIds: z.array(z.string()),
  addedItemIds: z.array(z.string()),
  stillOpenItemIds: z.array(z.string()),
  newlyContradictoryIds: z.array(z.string()),
  modifiedItemIds: z.array(z.string()).default([]),
  summary: z.string(),
});
export type ReplyDiff = z.infer<typeof ReplyDiffSchema>;

export const ProjectTypeSchema = z.enum([
  "general",
  "website",
  "mobile_app",
  "ui_ux",
  "ecommerce",
  "marketing",
  "custom_software",
  "other",
]);
export type ProjectType = z.infer<typeof ProjectTypeSchema>;

export const ContextConfigSchema = z.object({
  role: z.enum(["freelancer", "small-team"]).default("freelancer"),
  projectType: z.string().max(60).default("general"),
  language: z.string().max(40).optional(),
  projectName: z.string().max(120).optional(),
});
export type ContextConfig = z.infer<typeof ContextConfigSchema>;

export const VersionSnapshotSchema = z.object({
  n: z.number().int().positive(),
  createdAt: z.string(),
  requestText: z.string(),
  replyText: z.string().optional(),
  spans: z.array(SpanSchema),
  privacy: PrivacySummarySchema,
  items: z.array(ItemSchema),
  dimensions: z.array(DecisionDimensionSchema),
  tensions: z.array(TensionSchema),
  dependencies: z.array(RequirementDependencySchema).default([]),
  hiddenDecisions: z.array(HiddenDecisionPromptSchema).default([]),
  readings: z.array(ReadingSchema),
  brief: z.array(BriefLineSchema),
  checklist: z.array(ChecklistItemSchema),
  acceptanceCriteria: z.array(AcceptanceCriterionSchema).default([]),
  questions: z.array(QuestionSchema),
  verifyReport: VerificationReportSchema,
  localAI:z.object({model:z.string(),topic:z.string()}).optional(),
  quizScore:z.object({start:z.number(),ready:z.number(),clear:z.number(),total:z.number()}).optional(),
  readiness: ReadinessMeterSchema,
  mode: z.enum(["llm", "deterministic-fallback"]),
  diff: ReplyDiffSchema.optional(),
});
export type VersionSnapshot = z.infer<typeof VersionSnapshotSchema>;

export const SessionSchema = z.object({
  id: z.string().min(1),
  context: ContextConfigSchema,
  versions: z.array(VersionSnapshotSchema).min(1),
});
export type Session = z.infer<typeof SessionSchema>;

export const ScopeClassificationSchema = z.enum([
  "in_scope",
  "clarification",
  "correction",
  "new_requirement",
  "modified_requirement",
  "conflicting_change",
  "needs_confirmation",
  "out_of_scope",
]);
export type ScopeClassification = z.infer<typeof ScopeClassificationSchema>;

export const ScopeCheckResultSchema = z.object({
  verdict: ScopeClassificationSchema,
  reason: z.string().min(1),
  matchedBriefLineIds: z.array(z.string()),
  affectedItemIds: z.array(z.string()).default([]),
  affectedDependencies: z.array(z.string()).default([]),
  impactEstimate: z.string().default("Insufficient baseline data to estimate effort reliably."),
  suggestedReply: z.string().min(1),
  messageSignals: z.array(z.string()),
});
export type ScopeCheckResult = z.infer<typeof ScopeCheckResultSchema>;

export const ClientAnswerInputSchema = z.object({
  questionId: z.string().min(1),
  answerValue: z.union([z.string(), z.array(z.string())]),
  answerConfidence: z.enum(["definite", "guess", "not_sure", "skipped"]).default("definite"),
  explanation: z.string().max(2000).optional(),
  attachmentAssetId: z.string().optional(),
});
export type ClientAnswerInput = z.infer<typeof ClientAnswerInputSchema>;

export const ReviewRequestInputSchema = z.object({
  text: z
    .string()
    .transform((s) => s.trim())
    .refine((s) => s.length >= 15, {
      message: "Please provide at least 15 characters from the client request.",
    })
    .refine((s) => s.length <= 10000, {
      message: "Request exceeds the 10,000-character limit. Please trim it first.",
    }),
  context: ContextConfigSchema.optional(),
  projectId: z.string().optional(),
});

export const ReplyRequestInputSchema = z.object({
  session: SessionSchema,
  replyText: z
    .string()
    .transform((s) => s.trim())
    .refine((s) => s.length >= 5, {
      message: "Please paste the client's reply (at least 5 characters).",
    })
    .refine((s) => s.length <= 10000, {
      message: "Client reply exceeds the 10,000-character limit.",
    }),
});

export const ScopeCheckInputSchema = z.object({
  session: SessionSchema,
  laterMessage: z
    .string()
    .transform((s) => s.trim())
    .refine((s) => s.length >= 5 && s.length <= 5000, {
      message: "Message must be between 5 and 5,000 characters.",
    }),
});
