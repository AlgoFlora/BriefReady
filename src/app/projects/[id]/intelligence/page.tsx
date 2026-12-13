"use client";
import {Hours} from "@/components/Hours"
import {ProjectMap} from "@/components/ProjectGuide"

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  type Edge,
  type Node,
} from "@xyflow/react";
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  GitBranch,
  Network,
  Sliders,
  Sparkles,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ProjectTabs } from "@/components/ProjectTabs";
import { useProjectData } from "@/lib/hooks/useProjectData";
import { computeIllustrativeEstimate, type EstimateSettings } from "@/lib/rules/dependencies";

const STATUS_COLORS: Record<string, string> = {
  confirmed: "#0f766e",
  approved: "#0f766e",
  unclear: "#d97706",
  missing: "#64748b",
  conflict: "#be123c",
  proposed: "#2563eb",
};

export default function ProjectIntelligencePage() {
  const { id } = useParams<{ id: string }>();
  const { data, loading, error, reload } = useProjectData(id);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Estimation settings
  const [settings, setSettings] = useState<EstimateSettings>({
    hourlyRate: 60,
    teamSize: 1,
    hoursPerDay: 6,
    complexity: "medium",
  });

  // Isolated What-If Scope Simulator toggles (never touches saved brief!)
  const [whatIfExtras, setWhatIfExtras] = useState<string[]>([]);

  const latest = data?.latest;

  const graphData = useMemo(() => {
    if (!latest) return { nodes: [] as Node[], edges: [] as Edge[], impacted: new Set<string>() };
    const deps = latest.dependencies ?? [];
    const kids: Record<string, string[]> = {};
    const parents: Record<string, string[]> = {};
    for (const d of deps) {
      (kids[d.sourceItemId] ??= []).push(d.targetItemId);
      (parents[d.targetItemId] ??= []).push(d.sourceItemId);
    }

    const activeItems = latest.items.filter((i) => i.status !== "missing");
    const connectedIds = new Set<string>();
    for (const d of deps) {
      connectedIds.add(d.sourceItemId);
      connectedIds.add(d.targetItemId);
    }

    const impacted = new Set<string>();
    if (selectedNodeId) {
      const walk = (cur: string) => {
        for (const k of kids[cur] ?? []) {
          if (!impacted.has(k)) {
            impacted.add(k);
            walk(k);
          }
        }
      };
      walk(selectedNodeId);
    }

    const listToRender =
      connectedIds.size > 0
        ? activeItems.filter((i) => connectedIds.has(i.id))
        : activeItems.slice(0, 8);

    const depth: Record<string, number> = {};
    const getDepth = (nid: string, seen: string[] = []): number => {
      if (seen.includes(nid)) return 0;
      if (depth[nid] !== undefined) return depth[nid];
      const d = Math.max(-1, ...(parents[nid] ?? []).map((p) => getDepth(p, [...seen, nid]))) + 1;
      depth[nid] = d;
      return d;
    };
    const rowCounts: Record<number, number> = {};

    const nodes: Node[] = listToRender.map((item) => {
      const x = getDepth(item.id);
      const y = (rowCounts[x] = (rowCounts[x] ?? -1) + 1);
      const highlight =
        !selectedNodeId || item.id === selectedNodeId || impacted.has(item.id);
      const col = STATUS_COLORS[item.status] ?? "#475569";
      return {
        id: item.id,
        position: { x: x * 260 + 20, y: y * 92 + 20 },
        data: { label: `${item.id}: ${item.statement.slice(0, 42)}` },
        style: {
          width: 225,
          fontSize: 11,
          borderRadius: 10,
          border: `${item.id === selectedNodeId ? 2 : 1}px solid ${col}`,
          background: "#ffffff",
          opacity: highlight ? 1 : 0.35,
        },
      };
    });

    const edges: Edge[] = deps.map((d) => ({
      id: d.id,
      source: d.sourceItemId,
      target: d.targetItemId,
      label: d.relationship,
      markerEnd: { type: MarkerType.ArrowClosed },
      style: { stroke: "#64748b" },
    }));

    return { nodes, edges, impacted };
  }, [latest, selectedNodeId]);

  const baseEstimate = useMemo(() => {
    if (!latest) return null;
    return computeIllustrativeEstimate(latest.items, latest.tensions, settings);
  }, [latest, settings]);

  const whatIfDelta = useMemo(() => {
    const map: Record<string, { hours: number; risk: string }> = {
      "Admin Dashboard": { hours: 32, risk: "Adds role-based access & CRUD screens" },
      "Online Payments (Stripe/Razorpay)": { hours: 28, risk: "Requires checkout & webhook testing" },
      "Mobile App (iOS & Android)": { hours: 100, risk: "Doubles QA & store release timeline" },
      "Rush 1-Week Deadline": { hours: 0, risk: "Requires cutting secondary features or adding team" },
    };
    const extraHours = whatIfExtras.reduce((s, k) => s + (map[k]?.hours ?? 0), 0);
    const notes = whatIfExtras.map((k) => `${k}: ${map[k]?.risk}`);
    return { extraHours, notes };
  }, [whatIfExtras]);

  const resolveTension = async (tensionId: string, status: "resolved" | "tradeoff" | "unresolved") => {
    setSaving(true);
    try {
      await fetch(`/api/projects/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resolve_tension", tensionId, status }),
      });
      await reload();
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      requireAuth
      title={data ? `${data.project.name} — Project map` : "Intelligence"}
      description="See how each choice affects the project."
      breadcrumbs={[
        { label: "Dashboard", href: "/dashboard" },
        { label: data?.project.name ?? "Project", href: `/projects/${id}` },
        { label: "Project map" },
      ]}
    >
      <ProjectTabs projectId={id} />

      {loading && <div className="text-sm text-slate-500">Loading intelligence...</div>}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          {error}
        </div>
      )}

      {latest && (
        <div className="space-y-6">
          <ProjectMap version={latest} id={id} selected={selectedNodeId} select={setSelectedNodeId}/>
          {baseEstimate&&<Hours estimate={baseEstimate}/>}
          <details><summary className="cursor-pointer font-semibold text-indigo-800">More project details</summary>
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Network className="h-4 w-4 text-indigo-700" />
                  How details connect
                </h2>
                <p className="text-xs text-slate-500">
                  Pick a box to see what else may change. These links are suggestions.
                </p>
              </div>
              {selectedNodeId && (
                <button
                  type="button"
                  onClick={() => setSelectedNodeId(null)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Clear selection ({selectedNodeId})
                </button>
              )}
            </div>

            <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
              <div className="h-[380px] rounded-xl border border-slate-200 bg-slate-50">
                {graphData.nodes.length > 0 ? (
                  <ReactFlow
                    nodes={graphData.nodes}
                    edges={graphData.edges}
                    onNodeClick={(_, node) => setSelectedNodeId(node.id)}
                    onPaneClick={() => setSelectedNodeId(null)}
                    fitView
                    proOptions={{ hideAttribution: true }}
                  >
                    <Background color="#cbd5e1" />
                    <Controls showInteractive={false} />
                  </ReactFlow>
                ) : (
                  <div className="grid h-full place-items-center p-6 text-xs text-slate-500">
                    No structural dependencies detected between extracted items yet.
                  </div>
                )}
              </div>

              <aside className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs space-y-3">
                <div className="font-bold text-slate-900">What may change</div>
                {selectedNodeId ? (
                  <>
                    <div className="font-semibold text-indigo-900">
                      Selected: {selectedNodeId}
                    </div>
                    <div>
                      <div className="font-medium text-slate-700">If this changes, review:</div>
                      {graphData.impacted.size > 0 ? (
                        <ul className="mt-1 list-disc pl-4 text-slate-700">
                          {Array.from(graphData.impacted).map((nid) => {
                            const it = latest.items.find((x) => x.id === nid);
                            return <li key={nid}>{nid}: {it?.statement ?? nid}</li>;
                          })}
                        </ul>
                      ) : (
                        <p className="mt-1 text-slate-500">No other linked items yet.</p>
                      )}
                    </div>
                  </>
                ) : (
                  <p className="text-slate-600">
                    Tap any box to see its connections.
                  </p>
                )}
              </aside>
            </div>
          </section>


          {/* 2. Hidden Dependency Discovery & What the client might mean */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <GitBranch className="h-4 w-4 text-indigo-700" />
                Things to check ({latest.hiddenDecisions.length})
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Surfaced strictly as questions to ask—never inserted as assumed features.
              </p>

              {latest.hiddenDecisions.length === 0 ? (
                <p className="mt-4 text-xs text-slate-500">No hidden operational clusters triggered.</p>
              ) : (
                <div className="mt-4 space-y-3">
                  {latest.hiddenDecisions.map((hd) => (
                    <div key={hd.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">{hd.triggerFeature}</span>
                        <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-900">
                          Decision to ask · src {hd.sourceItemId}
                        </span>
                      </div>
                      <ul className="mt-2 list-disc space-y-1 pl-4 text-slate-700">
                        {hd.decisionsNeeded.map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                      <p className="mt-2 text-[11px] text-slate-500">{hd.whyItMatters}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Sparkles className="h-4 w-4 text-amber-600" />
                Expectation Gap Simulator ({latest.readings.length})
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Contrasting interpretations of vague words. Labelled <strong>Illustrative, not assumptions</strong>—never enters the brief.
              </p>

              {latest.readings.length === 0 ? (
                <p className="mt-4 text-xs text-slate-500">No vague qualifiers need simulation.</p>
              ) : (
                <div className="mt-4 space-y-3">
                  {latest.readings.map((r) => (
                    <div key={r.id} className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">&ldquo;{r.term}&rdquo;</span>
                        <span className="rounded-full border border-amber-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                          Illustrative, not assumption
                        </span>
                      </div>
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        {r.readings.map((opt, idx) => (
                          <div key={idx} className="rounded-lg border border-amber-200 bg-white p-2">
                            <div className="font-semibold text-slate-900">{opt.label}</div>
                            <div className="mt-0.5 text-[11px] text-slate-600">{opt.impact}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* 3. Tension Radar + Illustrative Estimator + Isolated What-If Simulator */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <AlertTriangle className="h-4 w-4 text-rose-600" />
                Tension Radar ({latest.tensions.length})
              </h2>
              {latest.tensions.length === 0 ? (
                <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                  <CheckCircle2 className="h-4 w-4" />
                  No contradictions detected across client statements.
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {latest.tensions.map((t) => (
                    <div key={t.id} className="rounded-xl border border-rose-200 bg-rose-50/50 p-3.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-rose-950">{t.title}</span>
                        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-rose-800 ring-1 ring-rose-200">
                          {t.status}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-700">{t.explanation}</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => resolveTension(t.id, "resolved")}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-800 hover:bg-slate-50"
                        >
                          Mark Resolved
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => resolveTension(t.id, "tradeoff")}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-800 hover:bg-slate-50"
                        >
                          Accept Trade-off
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Calculator className="h-4 w-4 text-indigo-700" />
                  Illustrative Effort &amp; What-If Simulator
                </h2>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                  Never alters approved scope
                </span>
              </div>

              {baseEstimate && (
                <>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <label className="block">
                      Hourly Rate ($)
                      <input
                        type="number"
                        value={settings.hourlyRate}
                        onChange={(e) =>
                          setSettings((s) => ({ ...s, hourlyRate: Number(e.target.value) || 0 }))
                        }
                        className="mt-1 h-8 w-full rounded-lg border border-slate-300 px-2"
                      />
                    </label>
                    <label className="block">
                      Team Size
                      <input
                        type="number"
                        min={1}
                        value={settings.teamSize}
                        onChange={(e) =>
                          setSettings((s) => ({ ...s, teamSize: Math.max(1, Number(e.target.value) || 1) }))
                        }
                        className="mt-1 h-8 w-full rounded-lg border border-slate-300 px-2"
                      />
                    </label>
                    <label className="block">
                      Complexity
                      <select
                        value={settings.complexity}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            complexity: e.target.value as EstimateSettings["complexity"],
                          }))
                        }
                        className="mt-1 h-8 w-full rounded-lg border border-slate-300 bg-white px-2"
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-center text-xs">
                    <div>
                      <div className="text-slate-500">Hours</div>
                      <div className="mt-0.5 font-bold text-slate-900">
                        {baseEstimate.hours[0] + whatIfDelta.extraHours}–{baseEstimate.hours[1] + whatIfDelta.extraHours}h
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Est. Days</div>
                      <div className="mt-0.5 font-bold text-slate-900">
                        {baseEstimate.days[0]}–{baseEstimate.days[1]}d
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Illustrative Cost</div>
                      <div className="mt-0.5 font-bold text-slate-900">
                        ${(baseEstimate.hours[0] + whatIfDelta.extraHours) * settings.hourlyRate}–${(baseEstimate.hours[1] + whatIfDelta.extraHours) * settings.hourlyRate}
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500">{baseEstimate.disclaimer}</p>

                  {baseEstimate.blockers.length > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                      <strong>Why estimate is provisional:</strong> {baseEstimate.blockers.join(" ")}
                    </div>
                  )}

                  <div className="border-t border-slate-100 pt-3">
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-800">
                      <Sliders className="h-3.5 w-3.5" />
                      What-If Scope Simulator (Sandboxed)
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {[
                        "Admin Dashboard",
                        "Online Payments (Stripe/Razorpay)",
                        "Mobile App (iOS & Android)",
                        "Rush 1-Week Deadline",
                      ].map((opt) => {
                        const on = whatIfExtras.includes(opt);
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() =>
                              setWhatIfExtras((prev) =>
                                prev.includes(opt) ? prev.filter((x) => x !== opt) : [...prev, opt]
                              )
                            }
                            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                              on
                                ? "border-[#1e3a5f] bg-[#1e3a5f] text-white"
                                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                            }`}
                          >
                            {on ? "✓ " : "+ "}
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {whatIfDelta.notes.length > 0 && (
                      <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[11px] text-indigo-900">
                        {whatIfDelta.notes.map((n, i) => (
                          <li key={i}>{n}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </>
              )}
            </section>
          </div>
          </details>
        </div>
      )}
    </AppShell>
  );
}
