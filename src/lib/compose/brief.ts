import {
  BriefLineSchema,
  ChecklistItemSchema,
  type AcceptanceCriterion,
  type BriefLine,
  type Category,
  type ChecklistItem,
  type HiddenDecisionPrompt,
  type Item,
  type Question,
  type RequirementDependency,
  type Tension,
} from "../schema";

interface BriefSectionSpec {
  order: number;
  section: string;
  categories: Category[];
}

export const BRIEF_24_SECTIONS: BriefSectionSpec[] = [
  { order: 1, section: "1. Project Overview", categories: ["Deliverable"] },
  { order: 2, section: "2. Primary Objective", categories: ["Goal"] },
  { order: 3, section: "3. Target Audience", categories: ["Audience"] },
  { order: 4, section: "4. Business Goals", categories: ["Goal"] },
  { order: 5, section: "5. Functional Requirements", categories: ["Feature", "Page/Screen"] },
  { order: 6, section: "6. Non-Functional Requirements", categories: ["Non-functional"] },
  { order: 7, section: "7. Design & Brand Direction", categories: ["Design/Brand"] },
  { order: 8, section: "8. Technical & Platform Stack", categories: ["Platform/Tech"] },
  { order: 9, section: "9. Integrations", categories: ["Integration"] },
  { order: 10, section: "10. Supported Platforms & Devices", categories: ["Platform/Tech"] },
  { order: 11, section: "11. Content & Asset Responsibilities", categories: ["Content"] },
  { order: 12, section: "12. Budget & Commercial Terms", categories: ["Budget"] },
  { order: 13, section: "13. Timeline & Deadlines", categories: ["Date/Deadline"] },
  { order: 14, section: "14. Suggested Milestones", categories: ["Date/Deadline"] },
  { order: 15, section: "15. Confirmed Deliverables", categories: ["Deliverable"] },
  { order: 16, section: "16. Dependencies & Hidden Decisions", categories: ["Feature", "Integration"] },
  { order: 17, section: "17. Open Ambiguities & Clarifications", categories: ["Design/Brand", "Date/Deadline", "Feature"] },
  { order: 18, section: "18. Explicit Exclusions", categories: ["Exclusion"] },
  { order: 19, section: "19. Unresolved Questions", categories: ["Responsibility", "Revision/Process"] },
  { order: 20, section: "20. Detected Conflicts & Tensions", categories: ["Constraint"] },
  { order: 21, section: "21. Project Risks & Rework Warnings", categories: ["Constraint"] },
  { order: 22, section: "22. Acceptance Criteria", categories: ["Acceptance/Done"] },
  { order: 23, section: "23. Final Agreed Scope Summary", categories: ["Deliverable", "Feature"] },
  { order: 24, section: "24. Approval Status", categories: ["Acceptance/Done"] },
];

export interface BriefComposeExtras {
  dependencies?: RequirementDependency[];
  hiddenDecisions?: HiddenDecisionPrompt[];
  tensions?: Tension[];
  acceptanceCriteria?: AcceptanceCriterion[];
  clientApproved?: boolean;
}

export function composeBrief(
  _originalText: string,
  items: Item[],
  questions: Question[],
  extras: BriefComposeExtras = {}
): { brief: BriefLine[]; checklist: ChecklistItem[] } {
  const brief: BriefLine[] = [];
  const checklist: ChecklistItem[] = [];
  let lineNum = 1;
  let chkNum = 1;

  // Assumption Firewall: ONLY confirmed/approved verified items may populate confirmed brief lines.
  const confirmedItems = items.filter(
    (i) => (i.status === "confirmed" || i.status === "approved") && i.verified === true
  );
  const openItems = items.filter(
    (i) => i.status === "unclear" || i.status === "missing" || i.status === "conflict"
  );
  const fallbackSourceId = items[0]?.id ?? "I1";

  const pushLine = (params: {
    section: string;
    sectionOrder: number;
    text: string;
    devText: string;
    kind: BriefLine["kind"];
    sourceItemId: string;
  }) => {
    brief.push(
      BriefLineSchema.parse({
        id: `B${lineNum++}`,
        section: params.section,
        sectionOrder: params.sectionOrder,
        text: params.text,
        devText: params.devText,
        kind: params.kind === "confirmed" && (!confirmedItems.some(i=>i.id===params.sourceItemId) || [17,19,20,21,22,23,24].includes(params.sectionOrder)) ? "note" : params.kind,
        sourceItemId: params.sourceItemId,
        userEdited: false,
      })
    );
  };

  // Sections 1-13, 15, 18, 22 mapped from verified items
  const categoryMappedSections = BRIEF_24_SECTIONS.filter(
    (s) => ![4, 10, 14, 16, 17, 19, 20, 21, 23, 24].includes(s.order)
  );

  for (const spec of categoryMappedSections) {
    const matched = confirmedItems.filter((i) => spec.categories.includes(i.category));
    if (matched.length > 0) {
      for (const item of matched) {
        const quoteHint = item.quote ? ` (Quote: "${item.quote}")` : "";
        pushLine({
          section: spec.section,
          sectionOrder: spec.order,
          text: item.statement,
          devText: `[${item.id} · ${item.category} · src:${item.source}] ${item.statement}${quoteHint}`,
          kind: "confirmed",
          sourceItemId: item.id,
        });

        if (
          spec.order === 5 &&
          (item.category === "Feature" || item.category === "Page/Screen")
        ) {
          checklist.push(
            ChecklistItemSchema.parse({
              id: `C${chkNum++}`,
              text: item.statement,
              checked: false,
              sourceItemId: item.id,
              userEdited: false,
            })
          );
        }
        if (spec.order === 15 && item.category === "Deliverable") {
          checklist.push(
            ChecklistItemSchema.parse({
              id: `C${chkNum++}`,
              text: item.statement,
              checked: false,
              sourceItemId: item.id,
              userEdited: false,
            })
          );
        }
      }
    } else {
      const refItem = items.find((i) => spec.categories.includes(i.category)) ?? items[0];
      if (refItem) {
        pushLine({
          section: spec.section,
          sectionOrder: spec.order,
          text: "To be confirmed",
          devText: `[${refItem.id}] To be confirmed — awaiting explicit client input.`,
          kind: "to_be_confirmed",
          sourceItemId: refItem.id,
        });
      }
    }
  }

  // 4. Business Goals & 10. Supported Platforms
  const goalItem = confirmedItems.find((i) => i.category === "Goal") ?? items.find((i) => i.category === "Goal") ?? items[0];
  if (goalItem) {
    pushLine({
      section: "4. Business Goals",
      sectionOrder: 4,
      text: goalItem.status === "confirmed" || goalItem.status === "approved" ? goalItem.statement : "To be confirmed",
      devText: `[${goalItem.id}] Goal verification status: ${goalItem.status}`,
      kind: goalItem.status === "confirmed" || goalItem.status === "approved" ? "confirmed" : "to_be_confirmed",
      sourceItemId: goalItem.id,
    });
  }

  const platItem = confirmedItems.find((i) => i.category === "Platform/Tech") ?? items.find((i) => i.category === "Platform/Tech") ?? items[0];
  if (platItem) {
    pushLine({
      section: "10. Supported Platforms & Devices",
      sectionOrder: 10,
      text: platItem.status === "confirmed" || platItem.status === "approved" ? platItem.statement : "To be confirmed (responsive web / mobile targets)",
      devText: `[${platItem.id}] Target platforms: ${platItem.status === "confirmed" ? platItem.statement : "To be confirmed"}`,
      kind: platItem.status === "confirmed" || platItem.status === "approved" ? "confirmed" : "to_be_confirmed",
      sourceItemId: platItem.id,
    });
  }

  // 14. Suggested Milestones (linked to timeline or deliverable item)
  const dateItem = confirmedItems.find((i) => i.category === "Date/Deadline") ?? items.find((i) => i.category === "Date/Deadline") ?? items[0];
  if (dateItem) {
    const confirmedDate = dateItem.status === "confirmed" || dateItem.status === "approved";
    pushLine({
      section: "14. Suggested Milestones",
      sectionOrder: 14,
      text: confirmedDate
        ? `Milestone 1: Scope & visual sign-off -> Milestone 2: Core build & QA -> Milestone 3: Launch (${dateItem.quote ?? dateItem.statement})`
        : "To be confirmed once target launch date is settled",
      devText: `[${dateItem.id}] Milestone schedule ${confirmedDate ? "anchored to client deadline" : "blocked by missing/unclear deadline"}`,
      kind: confirmedDate ? "confirmed" : "to_be_confirmed",
      sourceItemId: dateItem.id,
    });
  }

  // 16. Dependencies & Hidden Decisions
  const deps = extras.dependencies ?? [];
  const hidden = extras.hiddenDecisions ?? [];
  if (deps.length > 0 || hidden.length > 0) {
    for (const d of deps) {
      pushLine({
        section: "16. Dependencies & Hidden Decisions",
        sectionOrder: 16,
        text: `${d.sourceItemId} -> ${d.targetItemId} (${d.relationship}): ${d.explanation}`,
        devText: `[${d.id}] Structural edge ${d.sourceItemId} -> ${d.targetItemId}: ${d.explanation}`,
        kind: "open_decision",
        sourceItemId: d.sourceItemId,
      });
    }
    for (const h of hidden) {
      pushLine({
        section: "16. Dependencies & Hidden Decisions",
        sectionOrder: 16,
        text: `${h.triggerFeature} requires decisions on: ${h.decisionsNeeded.slice(0, 3).join("; ")} (not assumed in scope)`,
        devText: `[${h.id}] Hidden decisions triggered by ${h.sourceItemId} (${h.triggerFeature}): ${h.decisionsNeeded.join(" | ")}`,
        kind: "open_decision",
        sourceItemId: h.sourceItemId,
      });
    }
  } else if (items[0]) {
    pushLine({
      section: "16. Dependencies & Hidden Decisions",
      sectionOrder: 16,
      text: "No cross-requirement dependencies flagged yet.",
      devText: "No structural dependency edges or hidden operational clusters detected.",
      kind: "to_be_confirmed",
      sourceItemId: fallbackSourceId,
    });
  }

  // 17. Open Ambiguities & Clarifications
  const unclearItems = items.filter((i) => i.status === "unclear");
  if (unclearItems.length > 0) {
    for (const u of unclearItems) {
      pushLine({
        section: "17. Open Ambiguities & Clarifications",
        sectionOrder: 17,
        text: `[${u.category}] "${u.quote ?? u.statement}" — ${u.reason}`,
        devText: `[${u.id}] Unclear (${u.vagueTerms?.join(", ") ?? "ambiguous"}): ${u.reason}`,
        kind: "open_decision",
        sourceItemId: u.id,
      });
    }
  } else if (items[0]) {
    pushLine({
      section: "17. Open Ambiguities & Clarifications",
      sectionOrder: 17,
      text: "No vague qualifiers remain.",
      devText: "0 unclear items remaining.",
      kind: "confirmed",
      sourceItemId: confirmedItems[0]?.id ?? fallbackSourceId,
    });
  }

  // 19. Unresolved Questions & Open Decisions
  const activeQuestions = questions.filter((q) => !q.resolved);
  if (activeQuestions.length > 0) {
    for (const q of activeQuestions) {
      pushLine({
        section: "19. Unresolved Questions",
        sectionOrder: 19,
        text: `(${q.priority.toUpperCase()}) ${q.text}`,
        devText: `[${q.id} -> ${q.linkedItemIds.join(",")}] ${q.text} (${q.answerStatus})`,
        kind: "open_decision",
        sourceItemId: q.linkedItemIds[0] ?? fallbackSourceId,
      });
    }
  } else if (openItems.length > 0) {
    for (const oi of openItems) {
      pushLine({
        section: "19. Unresolved Questions",
        sectionOrder: 19,
        text: `[${oi.category}] ${oi.statement}`,
        devText: `[${oi.id}] Open ${oi.status}: ${oi.statement}`,
        kind: "open_decision",
        sourceItemId: oi.id,
      });
    }
  } else if (items[0]) {
    pushLine({
      section: "19. Unresolved Questions",
      sectionOrder: 19,
      text: "All prioritized client clarification questions are resolved.",
      devText: "0 open clarification questions.",
      kind: "confirmed",
      sourceItemId: confirmedItems[0]?.id ?? fallbackSourceId,
    });
  }

  // 20. Detected Conflicts & Tensions
  const tensions = extras.tensions ?? [];
  if (tensions.length > 0) {
    for (const t of tensions) {
      pushLine({
        section: "20. Detected Conflicts & Tensions",
        sectionOrder: 20,
        text: `[${t.severity.toUpperCase()} · ${t.status}] ${t.title}: ${t.explanation}`,
        devText: `[${t.id}] ${t.title} (items: ${t.itemIds.join(", ") || "none"})`,
        kind: "open_decision",
        sourceItemId: t.itemIds[0] ?? fallbackSourceId,
      });
    }
  } else if (items[0]) {
    pushLine({
      section: "20. Detected Conflicts & Tensions",
      sectionOrder: 20,
      text: "No contradictions detected across client statements.",
      devText: "0 tensions detected.",
      kind: "confirmed",
      sourceItemId: confirmedItems[0]?.id ?? fallbackSourceId,
    });
  }

  // 21. Project Risks & Rework Warnings
  const missingCount = items.filter((i) => i.status === "missing").length;
  pushLine({
    section: "21. Project Risks & Rework Warnings",
    sectionOrder: 21,
    text:
      missingCount > 0 || unclearItems.length > 0
        ? `${missingCount} missing dimension(s) and ${unclearItems.length} unclear phrase(s) carry rework risk if building starts before client confirmation.`
        : "Low scope ambiguity risk across verified items.",
    devText: `[Risk Check] Missing=${missingCount}, Unclear=${unclearItems.length}, UnresolvedTensions=${tensions.filter((t) => t.status === "unresolved").length}`,
    kind: missingCount > 0 || unclearItems.length > 0 ? "open_decision" : "confirmed",
    sourceItemId: openItems[0]?.id ?? confirmedItems[0]?.id ?? fallbackSourceId,
  });

  // 22. Acceptance Criteria extra generated rows
  for (const ac of extras.acceptanceCriteria ?? []) {
    pushLine({
      section: "22. Acceptance Criteria",
      sectionOrder: 22,
      text: `${ac.description} (Verification: ${ac.verificationMethod})`,
      devText: `[${ac.id} · ${ac.priority.toUpperCase()} · src:${ac.requirementId}] ${ac.description} [${ac.verificationMethod}]`,
      kind: "confirmed",
      sourceItemId: ac.requirementId,
    });
  }

  // 23. Final Agreed Scope Summary
  if (confirmedItems.length > 0) {
    pushLine({
      section: "23. Final Agreed Scope Summary",
      sectionOrder: 23,
      text: `${confirmedItems.length} verified requirement(s) confirmed from client input/answers. ${openItems.length} item(s) remain To be confirmed.`,
      devText: `Verified scope items: ${confirmedItems.map((i) => i.id).join(", ")}`,
      kind: "confirmed",
      sourceItemId: confirmedItems[0].id,
    });
  } else if (items[0]) {
    pushLine({
      section: "23. Final Agreed Scope Summary",
      sectionOrder: 23,
      text: "To be confirmed — no verified confirmed deliverables yet.",
      devText: "0 confirmed items; brief remains in discovery state.",
      kind: "to_be_confirmed",
      sourceItemId: fallbackSourceId,
    });
  }

  // 24. Approval Status
  if (items[0]) {
    pushLine({
      section: "24. Approval Status",
      sectionOrder: 24,
      text: extras.clientApproved
        ? "Client-approved scope baseline is locked."
        : "Draft awaiting client clarification and final scope approval.",
      devText: `Approval state: ${extras.clientApproved ? "APPROVED_BASELINE_LOCKED" : "PENDING_CLIENT_APPROVAL"}`,
      kind: extras.clientApproved ? "confirmed" : "to_be_confirmed",
      sourceItemId: confirmedItems[0]?.id ?? fallbackSourceId,
    });
  }

  return { brief, checklist };
}

