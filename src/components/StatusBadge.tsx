"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  HelpCircle,
  Lock,
  Pencil,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import type { PriorityLevel, Status } from "@/lib/schema";

const STATUS_META: Record<
  Status,
  {
    label: string;
    meaning: string;
    classes: string;
    Icon: typeof CheckCircle2;
  }
> = {
  confirmed: {
    label: "Confirmed",
    meaning:
      "Explicitly stated in the client's words or confirmed via their quiz answer. Note: means 'client said it', not 'engineering feasibility verified'.",
    classes: "border-emerald-300 bg-emerald-50 text-emerald-900",
    Icon: CheckCircle2,
  },
  unclear: {
    label: "Unclear",
    meaning:
      "Mentioned by the client with a real quote, but uses subjective or ambiguous wording that needs clarification.",
    classes: "border-amber-300 bg-amber-50 text-amber-900",
    Icon: HelpCircle,
  },
  missing: {
    label: "Missing",
    meaning:
      "Not provided by the client yet. BriefReady never fabricates quotes or fills missing decisions with guesses.",
    classes: "border-slate-300 bg-slate-100 text-slate-800",
    Icon: CircleDashed,
  },
  inferred: {
    label: "Inferred",
    meaning:
      "Possible implication only. Never approved and never enters the confirmed brief or scope baseline.",
    classes: "border-indigo-200 bg-indigo-50 text-indigo-800",
    Icon: Sparkles,
  },
  conflict: {
    label: "Conflict",
    meaning:
      "Contradicts another client statement or answer. Must be resolved by the client—never resolved silently.",
    classes: "border-rose-300 bg-rose-50 text-rose-900",
    Icon: ShieldAlert,
  },
  proposed: {
    label: "Proposed",
    meaning:
      "Suggested by owner or AI for review; awaiting explicit client approval before becoming scope.",
    classes: "border-blue-300 bg-blue-50 text-blue-900",
    Icon: AlertTriangle,
  },
  rejected: {
    label: "Rejected",
    meaning: "Explicitly excluded or declined from v1 scope.",
    classes: "border-slate-300 bg-slate-200 text-slate-700 line-through",
    Icon: XCircle,
  },
  approved: {
    label: "Approved",
    meaning: "Locked in an immutable client-approved Scope Baseline.",
    classes: "border-teal-400 bg-teal-50 text-teal-950 font-semibold",
    Icon: Lock,
  },
};

export function StatusBadge({
  status,
  reason,
  userEdited = false,
  showWhyButton = false,
}: {
  status: Status;
  reason?: string;
  userEdited?: boolean;
  showWhyButton?: boolean;
}) {
  const [openWhy, setOpenWhy] = useState(false);
  const meta = STATUS_META[status] ?? STATUS_META.unclear;
  const Icon = meta.Icon;

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.classes}`}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{meta.label}</span>
      </span>

      {userEdited && (
        <span className="inline-flex items-center gap-1 rounded-full border border-indigo-300 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-900">
          <Pencil className="h-3 w-3" aria-hidden="true" />
          User-edited
        </span>
      )}

      {showWhyButton && (
        <button
          type="button"
          onClick={() => setOpenWhy((prev) => !prev)}
          aria-expanded={openWhy}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:border-indigo-300 hover:text-indigo-900"
        >
          <HelpCircle className="h-3 w-3" aria-hidden="true" />
          Why?
        </button>
      )}

      {openWhy && (
        <div className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-700">
          <div className="font-semibold text-slate-900">
            Why &ldquo;{meta.label}&rdquo;?
          </div>
          <p className="mt-0.5">{reason || meta.meaning}</p>
          <p className="mt-1 text-[11px] text-slate-500">{meta.meaning}</p>
        </div>
      )}
    </div>
  );
}

const PRIORITY_LABELS: Record<PriorityLevel, { label: string; cls: string }> = {
  must: { label: "Must", cls: "border-rose-200 bg-rose-50 text-rose-800" },
  should: { label: "Should", cls: "border-amber-200 bg-amber-50 text-amber-800" },
  could: { label: "Could", cls: "border-sky-200 bg-sky-50 text-sky-800" },
  not_required: { label: "Not required", cls: "border-slate-200 bg-slate-100 text-slate-600" },
  unset: { label: "Priority unset", cls: "border-slate-200 bg-white text-slate-500" },
};

export function PriorityBadge({ priority }: { priority?: PriorityLevel }) {
  const p = PRIORITY_LABELS[priority ?? "unset"];
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${p.cls}`}>
      {p.label}
    </span>
  );
}
