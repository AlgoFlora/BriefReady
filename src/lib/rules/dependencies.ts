import type {
  AcceptanceCriterion,
  HiddenDecisionPrompt,
  Item,
  RequirementDependency,
  Tension,
} from "../schema";

/**
 * Deterministic requirement dependency edge rules (reused & expanded from BriefReady-main links.py).
 * Edges are inferred structural relationships—never treated as client-confirmed facts.
 */
const EDGE_PATTERNS: Array<{
  sourceMatch: RegExp;
  targetMatch: RegExp;
  relationship: RequirementDependency["relationship"];
  explanation: string;
}> = [
  {
    sourceMatch: /\b(website|web\s+app|portal|site)\b/i,
    targetMatch: /\b(delivery|booking|cart|checkout|search|login|dashboard)\b/i,
    relationship: "requires",
    explanation: "Interactive features run inside and depend on the core site/app foundation.",
  },
  {
    sourceMatch: /\b(cart|shopping\s+cart|order)\b/i,
    targetMatch: /\b(payment|checkout|stripe|razorpay|upi|cod)\b/i,
    relationship: "requires",
    explanation: "Checkout or payment flows depend on the item/cart selection state.",
  },
  {
    sourceMatch: /\b(login|auth|authentication|registration)\b/i,
    targetMatch: /\b(admin|dashboard|role-based|profile|booking)\b/i,
    relationship: "requires",
    explanation: "Protected views or account-linked bookings depend on the authentication mechanism.",
  },
  {
    sourceMatch: /\b(delivery)\b/i,
    targetMatch: /\b(payment|checkout|booking|notification)\b/i,
    relationship: "impacts",
    explanation: "Delivery rules (zones, fees, slots) directly affect checkout totals and notifications.",
  },
  {
    sourceMatch: /\b(brand|visual|design|modern|clean|sleek)\b/i,
    targetMatch: /\b(website|landing\s+page|mobile\s+app|pages?)\b/i,
    relationship: "impacts",
    explanation: "Visual direction governs page templates, typography, and component effort.",
  },
  {
    sourceMatch: /\b(content|copy|photo|logo)\b/i,
    targetMatch: /\b(website|pages?|launch|deadline)\b/i,
    relationship: "impacts",
    explanation: "Missing or delayed content blocks final layout sign-off and launch.",
  },
];

export function buildRequirementDependencies(items: Item[]): RequirementDependency[] {
  const deps: RequirementDependency[] = [];
  const seen = new Set<string>();
  const active = items.filter((i) => i.status !== "missing" && i.status !== "rejected");

  for (const rule of EDGE_PATTERNS) {
    const sources = active.filter((i) =>
      rule.sourceMatch.test(`${i.statement} ${i.quote ?? ""}`)
    );
    const targets = active.filter((i) =>
      rule.targetMatch.test(`${i.statement} ${i.quote ?? ""}`)
    );
    for (const s of sources) {
      for (const t of targets) {
        if (s.id === t.id) continue;
        const key = `${s.id}->${t.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        deps.push({
          id: `DEP_${deps.length + 1}`,
          sourceItemId: s.id,
          targetItemId: t.id,
          relationship: rule.relationship,
          explanation: rule.explanation,
          origin: "code",
        });
      }
    }
  }
  return deps;
}

interface HiddenCluster {
  triggerRegex: RegExp;
  triggerFeature: string;
  decisionsNeeded: string[];
  whyItMatters: string;
}

const HIDDEN_DECISION_CLUSTERS: HiddenCluster[] = [
  {
    triggerRegex: /\bdelivery\b/i,
    triggerFeature: "Delivery",
    decisionsNeeded: [
      "Delivery area / pin codes / radius",
      "Delivery fee vs free-delivery threshold & minimum order",
      "Scheduled time slots vs on-demand dispatch",
      "In-house riders vs third-party delivery partner",
      "Order status updates & customer notifications",
    ],
    whyItMatters:
      "Asking for 'delivery' hides operational rules. BriefReady surfaces these as questions to confirm—never as assumed features.",
  },
  {
    triggerRegex: /\b(booking|appointment|table\s+ordering|reservation)\b/i,
    triggerFeature: "Booking / Scheduling",
    decisionsNeeded: [
      "What is being booked (tables, consultations, custom orders, pickup slots)",
      "Slot duration, buffer time, and daily capacity limits",
      "Instant confirmation vs manual owner approval",
      "Prepayment / deposit vs pay-on-arrival, and cancellation policy",
    ],
    whyItMatters:
      "Booking flows vary hugely between a simple inquiry form and real-time calendar inventory.",
  },
  {
    triggerRegex: /\b(payment|checkout|stripe|razorpay|upi|billing|subscription)\b/i,
    triggerFeature: "Online Payments",
    decisionsNeeded: [
      "Pay at checkout vs pay after order / pay on delivery (COD)",
      "Preferred gateway (UPI, Razorpay, Stripe, cards)",
      "How payment proof or failed payments are handled",
      "Invoice/receipt emails and refund workflow",
    ],
    whyItMatters:
      "Payment gateway choice and timing directly affect compliance, UX, and testing effort.",
  },
  {
    triggerRegex: /\b(auth|authentication|login|sso|role-based)\b/i,
    triggerFeature: "User Accounts & Login",
    decisionsNeeded: [
      "Sign-in method (email+password, phone OTP, Google/social, SSO)",
      "Password recovery / account verification",
      "User roles and what each role can access",
    ],
    whyItMatters:
      "Authentication requirements alter database schema, security rules, and onboarding screens.",
  },
  {
    triggerRegex: /\b(admin|dashboard|portal|cms)\b/i,
    triggerFeature: "Admin / Management Panel",
    decisionsNeeded: [
      "Exact tasks admins need (orders, content edits, user management, exports)",
      "Single owner login vs multi-staff permissions",
    ],
    whyItMatters:
      "An unspecified admin panel can quietly double project effort.",
  },
];

/**
 * S6 Dependency & Hidden-Dependency Discovery:
 * Surfaces operational decisions implied by stated features as open questions—NEVER assumed scope.
 */
export function discoverHiddenDecisions(items: Item[]): HiddenDecisionPrompt[] {
  const prompts: HiddenDecisionPrompt[] = [];
  const seenTriggers = new Set<string>();

  for (const item of items) {
    if (item.status === "missing" || item.status === "rejected") continue;
    const corpus = `${item.statement} ${item.quote ?? ""}`;
    for (const cluster of HIDDEN_DECISION_CLUSTERS) {
      if (seenTriggers.has(cluster.triggerFeature)) continue;
      if (cluster.triggerRegex.test(corpus)) {
        seenTriggers.add(cluster.triggerFeature);
        prompts.push({
          id: `HD_${prompts.length + 1}`,
          triggerFeature: cluster.triggerFeature,
          sourceItemId: item.id,
          decisionsNeeded: cluster.decisionsNeeded,
          whyItMatters: cluster.whyItMatters,
          isAssumedFeature: false,
        });
      }
    }
  }
  return prompts;
}

const ACCEPTANCE_TEMPLATES: Array<{
  regex: RegExp;
  items: Array<{ description: string; verificationMethod: string; priority: "must" | "should" }>;
}> = [
  {
    regex: /\b(website|site|landing\s+page|web\s+app)\b/i,
    items: [
      { description: "Site is live over HTTPS and renders cleanly on mobile (375px) and desktop (1280px+).", verificationMethod: "Cross-device check", priority: "must" },
      { description: "All navigation links and primary CTAs reach their intended destinations with no 404 errors.", verificationMethod: "Manual QA", priority: "must" },
    ],
  },
  {
    regex: /\bdelivery\b/i,
    items: [
      { description: "Customer can select or enter a delivery address/zone within the agreed service area.", verificationMethod: "Functional test", priority: "must" },
      { description: "Order summary clearly displays delivery fee (or free threshold) and chosen time slot before confirmation.", verificationMethod: "Functional test", priority: "must" },
    ],
  },
  {
    regex: /\b(booking|appointment|reservation)\b/i,
    items: [
      { description: "Visitor can select an available date/time slot and submit required contact details.", verificationMethod: "End-to-end test", priority: "must" },
      { description: "Booking submission displays confirmation details and prevents double-booking if slots are limited.", verificationMethod: "Functional test", priority: "should" },
    ],
  },
  {
    regex: /\b(payment|checkout|stripe|razorpay|upi)\b/i,
    items: [
      { description: "Successful payment displays order confirmation and records transaction reference.", verificationMethod: "Sandbox test", priority: "must" },
      { description: "Failed or cancelled payment shows a clear retry message without losing user inputs.", verificationMethod: "Sandbox test", priority: "must" },
    ],
  },
  {
    regex: /\b(login|auth|authentication|role-based)\b/i,
    items: [
      { description: "Valid credentials grant access; invalid credentials display an error without leaking account existence.", verificationMethod: "Security test", priority: "must" },
    ],
  },
  {
    regex: /\b(contact\s+form|newsletter)\b/i,
    items: [
      { description: "Form validates required fields and delivers submission to the agreed recipient or inbox.", verificationMethod: "Manual QA", priority: "must" },
    ],
  },
];

export function generateAcceptanceCriteria(items: Item[]): AcceptanceCriterion[] {
  const criteria: AcceptanceCriterion[] = [];
  const seenDesc = new Set<string>();

  for (const item of items) {
    if (item.status !== "confirmed" && item.status !== "approved") continue;
    const corpus = `${item.statement} ${item.quote ?? ""}`;
    for (const tpl of ACCEPTANCE_TEMPLATES) {
      if (!tpl.regex.test(corpus)) continue;
      for (const entry of tpl.items) {
        if (seenDesc.has(entry.description)) continue;
        seenDesc.add(entry.description);
        criteria.push({
          id: `AC_${criteria.length + 1}`,
          requirementId: item.id,
          description: entry.description,
          verificationMethod: entry.verificationMethod,
          status: "pending",
          priority: entry.priority,
          source: "template",
        });
      }
    }
  }
  return criteria;
}

export interface EstimateSettings {
  hourlyRate: number;
  teamSize: number;
  hoursPerDay: number;
  complexity: "low" | "medium" | "high";
}

export interface IllustrativeEstimate {
  disclaimer: string;
  reliable: boolean;
  blockers: string[];
  uncertaintyNotes: string[];
  hours: [number, number];
  days: [number, number];
  cost: [number, number];
  breakdown: Array<{
    itemId: string;
    statement: string;
    status: string;
    lowHours: number;
    highHours: number;
  }>;
}

const EFFORT_TABLE: Array<{ regex: RegExp; range: [number, number] }> = [
  { regex: /\b(website|site|landing\s+page)\b/i, range: [16, 32] },
  { regex: /\b(mobile\s+app|ios\s+and\s+android)\b/i, range: [80, 160] },
  { regex: /\b(delivery)\b/i, range: [14, 28] },
  { regex: /\b(booking|appointment|reservation)\b/i, range: [12, 24] },
  { regex: /\b(payment|checkout|stripe|razorpay|upi)\b/i, range: [16, 36] },
  { regex: /\b(login|auth|authentication|sso)\b/i, range: [10, 22] },
  { regex: /\b(admin|dashboard|portal)\b/i, range: [20, 44] },
  { regex: /\b(chat|real-time)\b/i, range: [24, 48] },
  { regex: /\b(search|filter|csv)\b/i, range: [8, 16] },
];

export function computeIllustrativeEstimate(
  items: Item[],
  tensions: Tension[],
  settings: EstimateSettings = {
    hourlyRate: 60,
    teamSize: 1,
    hoursPerDay: 6,
    complexity: "medium",
  }
): IllustrativeEstimate {
  const mult = settings.complexity === "low" ? 0.8 : settings.complexity === "high" ? 1.3 : 1.0;
  const breakdown: IllustrativeEstimate["breakdown"] = [];
  let loTotal = 0;
  let hiTotal = 0;

  for (const item of items) {
    if (
      item.status === "missing" ||
      item.status === "rejected" ||
      item.status === "inferred"
    ) {
      continue;
    }
    if (
      !["Deliverable", "Feature", "Page/Screen", "Integration", "Platform/Tech"].includes(
        item.category
      )
    ) {
      continue;
    }
    const corpus = `${item.statement} ${item.quote ?? ""}`;
    const matched = EFFORT_TABLE.find((e) => e.regex.test(corpus));
    const [baseLo, baseHi] = matched ? matched.range : [6, 14];
    const uncMult = item.status === "unclear" ? 1.25 : 1.0;
    const lowHours = Math.round(baseLo * mult * 10) / 10;
    const highHours = Math.round(baseHi * mult * uncMult * 10) / 10;
    loTotal += lowHours;
    hiTotal += highHours;
    breakdown.push({
      itemId: item.id,
      statement: item.statement,
      status: item.status,
      lowHours,
      highHours,
    });
  }

  const blockers: string[] = [];
  const missingCritical = items.filter(
    (i) =>
      i.status === "missing" &&
      ["Deliverable", "Date/Deadline", "Acceptance/Done", "Budget"].includes(i.category)
  );
  for (const m of missingCritical) {
    blockers.push(`${m.category} is missing (${m.statement}), which materially impacts effort.`);
  }
  const unresolvedTensions = tensions.filter((t) => t.status === "unresolved");
  if (unresolvedTensions.length > 0) {
    blockers.push(`${unresolvedTensions.length} unresolved conflict(s) could alter architecture.`);
  }

  const uncertaintyNotes = items
    .filter((i) => i.status === "unclear")
    .map((i) => `"${i.quote ?? i.statement}" is unclear, so its upper band carries a +25% buffer.`);

  const dailyCap = Math.max(settings.teamSize, 1) * Math.max(settings.hoursPerDay, 1);

  return {
    disclaimer:
      "Illustrative planning range only—not a binding quote, budget guarantee, or delivery commitment.",
    reliable: blockers.length === 0 && breakdown.length > 0,
    blockers,
    uncertaintyNotes,
    hours: [Math.round(loTotal), Math.round(hiTotal)],
    days: [
      Math.round((loTotal / dailyCap) * 10) / 10,
      Math.round((hiTotal / dailyCap) * 10) / 10,
    ],
    cost: [
      Math.round(loTotal * settings.hourlyRate),
      Math.round(hiTotal * settings.hourlyRate),
    ],
    breakdown,
  };
}
