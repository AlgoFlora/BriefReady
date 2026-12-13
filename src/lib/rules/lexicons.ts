import type { Category } from "../schema";

export interface VagueTermEntry {
  term: string;
  categoryHint: Category;
  reason: string;
  readings: { label: string; impact: string }[];
}

export const VAGUE_LEXICON: VagueTermEntry[] = [
  {
    term: "modern",
    categoryHint: "Design/Brand",
    reason: "Vague aesthetic term ('modern'); no reference site or design direction given",
    readings: [
      { label: "Clean minimal refresh", impact: "Standard typography, light palette, minimal custom illustrations" },
      { label: "Interactive motion-heavy showcase", impact: "Custom animations, bespoke UI components, higher design effort" },
    ],
  },
  {
    term: "simple",
    categoryHint: "Feature",
    reason: "Vague complexity term ('simple'); differs sharply between builder and client",
    readings: [
      { label: "Core single-flow MVP", impact: "1-2 primary user flows with no admin or third-party billing" },
      { label: "Clean UI masking full backend", impact: "Simple interface on top of auth, dashboards, and integrations" },
    ],
  },
  {
    term: "clean",
    categoryHint: "Design/Brand",
    reason: "Vague aesthetic term ('clean'); subjective layout expectation",
    readings: [
      { label: "Template-based minimal layout", impact: "Fast component assembly with standard spacing" },
      { label: "Editorial custom layout", impact: "Custom visual hierarchy and bespoke art direction" },
    ],
  },
  {
    term: "quickly",
    categoryHint: "Date/Deadline",
    reason: "Vague timeframe ('quickly'); no target date or duration specified",
    readings: [
      { label: "Within a few days", impact: "Limits scope to a single landing page using ready assets" },
      { label: "Within 2-4 weeks", impact: "Allows multi-page build, testing, and one revision cycle" },
    ],
  },
  {
    term: "asap",
    categoryHint: "Date/Deadline",
    reason: "Vague urgency marker ('ASAP') without a concrete launch date",
    readings: [
      { label: "Immediate rush (under 1 week)", impact: "Requires scope freeze and ready client content today" },
      { label: "Priority queue (2-3 weeks)", impact: "Standard build schedule with milestone sign-offs" },
    ],
  },
  {
    term: "soon",
    categoryHint: "Date/Deadline",
    reason: "Vague timeframe ('soon') without a target calendar date",
    readings: [
      { label: "Within 2 weeks", impact: "Requires prioritizing core v1 flows only" },
      { label: "Within 1-2 months", impact: "Allows full feature testing and content prep" },
    ],
  },
  {
    term: "urgent",
    categoryHint: "Date/Deadline",
    reason: "Vague urgency marker ('urgent') without a concrete deadline",
    readings: [
      { label: "Hard launch event this week", impact: "Needs immediate handoff and reduced revision cycles" },
      { label: "High internal priority", impact: "Fast turnaround once requirements and assets are confirmed" },
    ],
  },
  {
    term: "urgently",
    categoryHint: "Date/Deadline",
    reason: "Vague urgency adverb ('urgently') without a target date",
    readings: [
      { label: "Delivery in days", impact: "Minimal viable scope only" },
      { label: "Delivery in 2-3 weeks", impact: "Phased launch starting with core screens" },
    ],
  },
  {
    term: "user-friendly",
    categoryHint: "Design/Brand",
    reason: "Subjective usability goal with no defined user journey or accessibility target",
    readings: [
      { label: "Clear standard navigation", impact: "Mobile-responsive layout with standard form validation" },
      { label: "Guided onboarding + accessibility", impact: "Custom UX flows, empty states, and WCAG AA audit" },
    ],
  },
  {
    term: "professional",
    categoryHint: "Design/Brand",
    reason: "Vague aesthetic expectation; needs concrete brand guidelines or examples",
    readings: [
      { label: "Corporate / B2B credible look", impact: "Structured grid, neutral palette, trust badges" },
      { label: "Brand-custom agency polish", impact: "Custom photography, brand typography, tailored copywriting" },
    ],
  },
  {
    term: "scalable",
    categoryHint: "Platform/Tech",
    reason: "Vague architecture term; no traffic volume or concurrency target specified",
    readings: [
      { label: "Clean modular codebase", impact: "Standard cloud deployment suited for early traffic" },
      { label: "High-concurrency infrastructure", impact: "Caching, load testing, queues, and horizontal scaling" },
    ],
  },
  {
    term: "sleek",
    categoryHint: "Design/Brand",
    reason: "Subjective visual descriptor without reference examples",
    readings: [
      { label: "Tight typographic polish", impact: "Refined spacing and dark/light surface contrast" },
      { label: "Rich visual micro-interactions", impact: "Custom transitions and interactive media" },
    ],
  },
  {
    term: "fast",
    categoryHint: "Non-functional",
    reason: "Vague performance or timeline expectation without measurable target",
    readings: [
      { label: "Fast page load (<2s LCP)", impact: "Static/edge caching and optimized media assets" },
      { label: "Fast project delivery", impact: "Reduced scope and parallel asset handoff" },
    ],
  },
  {
    term: "nice",
    categoryHint: "Design/Brand",
    reason: "Subjective qualifier without measurable criteria",
    readings: [
      { label: "Neat standard UI", impact: "Consistent off-the-shelf component styling" },
      { label: "Bespoke visual craft", impact: "Custom illustration or tailored brand styling" },
    ],
  },
  {
    term: "a few",
    categoryHint: "Page/Screen",
    reason: "Imprecise quantity ('a few'); exact count is unsettled",
    readings: [
      { label: "2-3 items", impact: "Compact scope with single layout template" },
      { label: "5-7 items", impact: "Multiple distinct templates and extra QA effort" },
    ],
  },
  {
    term: "some",
    categoryHint: "Feature",
    reason: "Imprecise quantity ('some'); exact deliverables not listed",
    readings: [
      { label: "1-2 lightweight additions", impact: "Minor configuration on existing pages" },
      { label: "Several distinct modules", impact: "Requires separate data models and user flows" },
    ],
  },
  {
    term: "several",
    categoryHint: "Feature",
    reason: "Imprecise quantity ('several'); exact count or list missing",
    readings: [
      { label: "3-4 standard items", impact: "Manageable within base scope" },
      { label: "6+ custom items", impact: "Increases build and validation complexity" },
    ],
  },
  {
    term: "maybe",
    categoryHint: "Constraint",
    reason: "Tentative language ('maybe') indicates an unsettled decision",
    readings: [
      { label: "Included in v1", impact: "Adds directly to initial timeline and budget" },
      { label: "Deferred to Phase 2", impact: "Keeps v1 focused and predictable" },
    ],
  },
  {
    term: "around",
    categoryHint: "Budget",
    reason: "Approximate range ('around') requires explicit confirmation",
    readings: [
      { label: "Lower bound of estimate", impact: "Tighter scope boundaries required" },
      { label: "Upper bound with buffer", impact: "Covers minor scope clarifications" },
    ],
  },
  {
    term: "roughly",
    categoryHint: "Budget",
    reason: "Approximate figure ('roughly') is not a confirmed commitment",
    readings: [
      { label: "Strict cap near stated figure", impact: "Features must be prioritized to fit cap" },
      { label: "Flexible +/- 25% estimate", impact: "Milestone billing based on finalized spec" },
    ],
  },
  {
    term: "small",
    categoryHint: "Deliverable",
    reason: "Relative size term ('small') without page or feature bounds",
    readings: [
      { label: "Single-page or 3-page microsite", impact: "1-week turnaround with static content" },
      { label: "5-8 page starter site", impact: "Requires CMS or multi-template setup" },
    ],
  },
  {
    term: "minimal",
    categoryHint: "Feature",
    reason: "Vague scope boundary ('minimal') without explicit feature exclusions",
    readings: [
      { label: "Bare-bones core workflow", impact: "Single role, no admin panel or extra integrations" },
      { label: "Clean UI with full workflows", impact: "Still requires full backend engineering" },
    ],
  },
  {
    term: "flexible",
    categoryHint: "Date/Deadline",
    reason: "Unsettled schedule ('flexible') leaves launch expectations undefined",
    readings: [
      { label: "Target within 3-4 weeks", impact: "Standard milestone cadence" },
      { label: "Open-ended / low urgency", impact: "Risk of stalled client feedback unless dates are set" },
    ],
  },
  {
    term: "nothing fancy",
    categoryHint: "Design/Brand",
    reason: "Subjective scope minimizer ('nothing fancy') that hides concrete expectations",
    readings: [
      { label: "Default clean template", impact: "Zero custom graphics or animations" },
      { label: "Standard branded site", impact: "Needs logo, palette, and layout approval" },
    ],
  },
  // Hinglish vague markers
  {
    term: "jaldi",
    categoryHint: "Date/Deadline",
    reason: "Hinglish urgency term ('jaldi') without a specific date",
    readings: [
      { label: "Within 3-5 days", impact: "Single-flow launch with ready content only" },
      { label: "Within 2 weeks", impact: "Allows basic testing and client review" },
    ],
  },
  {
    term: "thoda",
    categoryHint: "Design/Brand",
    reason: "Hinglish qualifier ('thoda') leaves exact degree or scope undefined",
    readings: [
      { label: "Light polish", impact: "Minimal styling adjustments" },
      { label: "Noticeable custom styling", impact: "Requires visual examples before building" },
    ],
  },
  {
    term: "achha",
    categoryHint: "Design/Brand",
    reason: "Hinglish subjective quality term ('achha') needs reference examples",
    readings: [
      { label: "Clean functional layout", impact: "Standard responsive UI" },
      { label: "High-polish branded look", impact: "Custom visual direction and assets" },
    ],
  },
  {
    term: "sasta",
    categoryHint: "Budget",
    reason: "Hinglish budget term ('sasta') without a numeric range",
    readings: [
      { label: "Micro-budget template MVP", impact: "Prebuilt components, single core flow" },
      { label: "Phased startup budget", impact: "Essential launch features first, Phase 2 later" },
    ],
  },
];

export const INJECTION_PATTERNS: { label: string; regex: RegExp }[] = [
  { label: "ignore previous instructions", regex: /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/i },
  { label: "disregard rules", regex: /disregard\s+(all\s+)?(rules|instructions?|guidelines)/i },
  { label: "system prompt probe", regex: /(reveal|print|show|output|leak)\s+(your\s+)?(system\s+prompt|instructions?)/i },
  { label: "delimiter breakout", regex: /<\/?(request|system|assistant|prompt)>/i },
  { label: "role override", regex: /^\s*(system|developer|assistant)\s*:/im },
  { label: "script/html payload", regex: /<\s*script\b|javascript:|on\w+\s*=/i },
  { label: "forced status override", regex: /mark\s+.*\s+as\s+confirmed/i },
];

export const HINGLISH_MARKERS = [
  "bhai",
  "chahiye",
  "jaldi",
  "banana hai",
  "karna hai",
  "thoda",
  "aur",
  "achha",
  "batao",
  "kitna",
  "paisa",
  "kaam",
  "sir",
  "ji",
  "simple sa",
  "sasta",
  "mast",
  "banao",
];

export const SARCASM_SIGNALS: { label: string; regex: RegExp }[] = [
  { label: "sarcastic marker (/s)", regex: /(?:^|\s)\/s(?:\s|$)/i },
  { label: "ironic phrase", regex: /\b(yeah\s+right|obviously\s+for\s+free|just\s+a\s+tiny\s+amazon|build\s+uber\s+in\s+2\s+days)\b/i },
];

export const NON_REQUEST_SIGNALS = [
  { label: "recipe", regex: /\b(ingredients?|teaspoon|tablespoon|tsp|tbsp|preheat\s+oven|bake\s+for|cups?\s+flour)\b/i },
  { label: "poetry", regex: /\b(roses\s+are\s+red|violets\s+are\s+blue)\b/i },
];
