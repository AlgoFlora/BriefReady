"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, FlaskConical, Loader2, Play, XCircle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import type { EvalSummary } from "@/lib/eval/runner";

export default function ProofCenterPage() {
  const [summary, setSummary] = useState<EvalSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterCat, setFilterCat] = useState("all");

  const runEval = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/eval", { method: "POST" });
      const json = (await res.json()) as { summary?: EvalSummary; error?: string };
      if (!res.ok || !json.summary) {
        throw new Error(json.error ?? "Evaluation failed.");
      }
      setSummary(json.summary);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Evaluation failed.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runEval();
  }, []);

  const categories = summary
    ? ["all", ...Array.from(new Set(summary.cases.map((c) => c.category)))]
    : ["all"];

  const visibleCases =
    summary?.cases.filter((c) => filterCat === "all" || c.category === filterCat) ?? [];

  return (
    <AppShell
      title="Proof Center — Live Golden-Set Verification"
      description="Executes the 30-case Golden Set in real time and reports actual measured reliability metrics (never fabricated)."
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "Proof Center" }]}
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-900">
          <FlaskConical className="h-3.5 w-3.5" />
          30-Case Golden Set (One-liners, Hinglish, Sarcasm, Contradictions, Injections)
        </div>
        <button
          type="button"
          onClick={runEval}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl bg-[#1e3a5f] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162d4b] disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
          {loading ? "Running Golden Set..." : "Re-run Live Evaluation"}
        </button>
      </div>

      {error && (
        <div role="alert" className="mb-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          {error}
        </div>
      )}

      {summary && (
        <>
          <section className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-[11px] font-semibold uppercase text-slate-500">Quote Validity</div>
              <div className="mt-1 font-mono text-2xl font-bold text-emerald-700">
                {Math.round(summary.quoteValidityRate * 100)}%
              </div>
              <div className="text-[11px] text-slate-500">Target: 100%</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-[11px] font-semibold uppercase text-slate-500">Unsupported Confirmed</div>
              <div className="mt-1 font-mono text-2xl font-bold text-emerald-700">
                {summary.unsupportedConfirmedCount}
              </div>
              <div className="text-[11px] text-slate-500">Target: 0</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-[11px] font-semibold uppercase text-slate-500">Fact Recall</div>
              <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
                {Math.round(summary.factRecall * 100)}%
              </div>
              <div className="text-[11px] text-slate-500">Target: &ge;90%</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-[11px] font-semibold uppercase text-slate-500">Vague Recall</div>
              <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
                {Math.round(summary.vagueRecall * 100)}%
              </div>
              <div className="text-[11px] text-slate-500">Target: &ge;90%</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-[11px] font-semibold uppercase text-slate-500">Brief Source IDs</div>
              <div className="mt-1 font-mono text-2xl font-bold text-emerald-700">
                {Math.round(summary.briefSourceCoverage * 100)}%
              </div>
              <div className="text-[11px] text-slate-500">Target: 100%</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-[11px] font-semibold uppercase text-slate-500">Avg Latency</div>
              <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
                {summary.avgLatencyMs}ms
              </div>
              <div className="text-[11px] text-slate-500">
                {summary.passedCases}/{summary.totalCases} passed
              </div>
            </div>
          </section>

          <div className="mb-4 flex flex-wrap gap-2">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setFilterCat(c)}
                className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${
                  filterCat === c
                    ? "bg-[#1e3a5f] text-white"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">Case</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Facts</th>
                  <th className="px-4 py-3">Vague</th>
                  <th className="px-4 py-3">Brief Src</th>
                  <th className="px-4 py-3">Latency</th>
                  <th className="px-4 py-3">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleCases.map((tc) => (
                  <tr key={tc.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <span className="mr-2 font-mono text-slate-500">{tc.id}</span>
                      {tc.label}
                    </td>
                    <td className="px-4 py-3 capitalize text-slate-600">{tc.category}</td>
                    <td className="px-4 py-3 font-mono">
                      {tc.factHits}/{tc.factTotal}
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {tc.vagueHits}/{tc.vagueTotal}
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {tc.briefLinesWithSource}/{tc.briefLinesTotal}
                    </td>
                    <td className="px-4 py-3 font-mono">{tc.latencyMs}ms</td>
                    <td className="px-4 py-3">
                      {tc.passed ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Pass
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 font-semibold text-rose-800">
                          <XCircle className="h-3.5 w-3.5" />
                          Fail
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </AppShell>
  );
}
