"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, CircleDashed, Gauge, HelpCircle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ProjectTabs } from "@/components/ProjectTabs";
import { StatusBadge } from "@/components/StatusBadge";
import { useProjectData } from "@/lib/hooks/useProjectData";
import { summarizeWhyNotReady } from "@/lib/pipeline/stage9";
import type { DecisionDimension } from "@/lib/schema";

export default function ProjectReadinessPage() {
  const { id } = useParams<{ id: string }>();
  const { data, loading, error } = useProjectData(id);
  const [selectedDim, setSelectedDim] = useState<DecisionDimension | null>(null);

  const latest = data?.latest;
  const activeDim = latest?.dimensions.find(x=>x.id===selectedDim?.id) ?? latest?.dimensions[0] ?? null;
  const whyNotReady =
    latest ? summarizeWhyNotReady(latest.items, latest.readiness) : [];

  return (
    <AppShell
      requireAuth
      title={data ? `${data.project.name} — What’s still missing?` : "Decision Map"}
      description="Check what we know. Work, dates, who does what and final checks count twice."
      breadcrumbs={[
        { label: "Dashboard", href: "/dashboard" },
        { label: data?.project.name ?? "Project", href: `/projects/${id}` },
        { label: "Decision Map" },
      ]}
    >
      <ProjectTabs projectId={id} />

      {loading && <div className="text-sm text-slate-500">Loading Decision Map...</div>}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          {error}
        </div>
      )}

      {latest && (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Project clarity</span>
                <Gauge className="h-4 w-4 text-indigo-700" />
              </div>
              <div className="mt-2 text-3xl font-bold text-slate-900">
                {latest.readiness.weightedCoverage}%
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-[#1e3a5f]"
                  style={{ width: `${latest.readiness.weightedCoverage}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] text-slate-500">{latest.readiness.disclaimer}</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-semibold text-slate-500">Chance of extra work</div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {latest.readiness.reworkRisk}
              </div>
              <p className="mt-1 text-xs text-slate-600">
                {latest.readiness.settledCount} of 14 topics clear ·{" "}
                {latest.readiness.blockingOpenCount} key topics still open
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-semibold text-slate-500">Client approval</div>
              <div className="mt-2 text-lg font-bold text-slate-900">
                {latest.readiness.clientApproved ? "Approved & Locked" : "Waiting for approval"}
              </div>
              <Link
                href={`/projects/${id}/questions`}
                className="mt-3 inline-block text-xs font-semibold text-indigo-700 hover:underline"
              >
                Manage Client Quiz Link →
              </Link>
            </div>
          </div>

          {whyNotReady.length > 0 && (
            <section className="rounded-xl border border-amber-200 bg-amber-50 p-5">
              <h2 className="flex items-center gap-2 text-sm font-bold text-amber-950">
                <AlertTriangle className="h-4 w-4" />
                Why is this project not ready yet?
              </h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-amber-950">
                {whyNotReady.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
              {latest.readiness.recommendedActions.length > 0 && (
                <div className="mt-3 border-t border-amber-200 pt-2.5 text-xs font-medium text-amber-900">
                  Recommended next: {latest.readiness.recommendedActions.join(" · ")}
                </div>
              )}
            </section>
          )}

          <div className="grid gap-6 lg:grid-cols-[1.3fr_0.9fr]">
            <section className="grid gap-3 sm:grid-cols-2">
              {latest.dimensions.map((dim) => {
                const isSel = activeDim?.id === dim.id;
                const badgeCls =
                  dim.status === "settled"
                    ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                    : dim.status === "partial"
                      ? "border-amber-300 bg-amber-50 text-amber-900"
                      : "border-slate-300 bg-slate-100 text-slate-700";
                const Icon =
                  dim.status === "settled"
                    ? CheckCircle2
                    : dim.status === "partial"
                      ? HelpCircle
                      : CircleDashed;
                return (
                  <button
                    key={dim.id}
                    type="button"
                    onClick={() => setSelectedDim(dim)}
                    className={`rounded-xl border p-4 text-left transition-all ${
                      isSel
                        ? "border-[#1e3a5f] bg-indigo-50/40 ring-1 ring-[#1e3a5f]"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-slate-500">
                        D{dim.number} {dim.weight === 2 ? "· 2x Weight" : ""}
                      </span>
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${badgeCls}`}>
                        <Icon className="h-3 w-3" />
                        {dim.status}
                      </span>
                    </div>
                    <div className="mt-1.5 text-sm font-bold text-slate-900">{dim.name}</div>
                    <div className="mt-1 text-xs text-slate-500">
                      {dim.itemIds.length} linked requirement(s)
                    </div>
                  </button>
                );
              })}
            </section>

            <aside className="rounded-xl border border-slate-200 bg-white p-5 h-fit shadow-xs">
              {activeDim ? (
                <div className="space-y-4">
                  <div>
                    <div className="text-xs font-mono font-bold text-slate-500">
                      Dimension {activeDim.number} · {activeDim.category}
                    </div>
                    <h3 className="mt-1 text-base font-bold text-slate-900">{activeDim.name}</h3>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-700">Linked Items</div>
                    {latest.items
                      .filter((i) => activeDim.itemIds.includes(i.id))
                      .map((item) => (
                        <div key={item.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-bold text-slate-600">{item.id}</span>
                            <StatusBadge status={item.status} />
                          </div>
                          <p className="mt-1.5 font-medium text-slate-900">{item.statement}</p>
                          {item.quote && (
                            <p className="mt-1 text-slate-600">&ldquo;{item.quote}&rdquo;</p>
                          )}
                        </div>
                      ))}
                  </div>

                  <div>
                    <div className="text-xs font-bold text-slate-700">Linked Clarification Question</div>
                    {latest.questions
                      .filter((q) => q.linkedItemIds.some((id) => activeDim.itemIds.includes(id)))
                      .map((q) => (
                        <div key={q.id} className="mt-1.5 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-950">
                          <div className="font-semibold">{q.text}</div>
                          <div className="mt-1 text-[11px] text-indigo-800">{q.reason}</div>
                        </div>
                      ))}
                  </div>
                </div>
              ) : null}
            </aside>
          </div>
        </div>
      )}
    </AppShell>
  );
}
