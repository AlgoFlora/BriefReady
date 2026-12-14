"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { GitCompare, Loader2, Reply } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ProjectTabs } from "@/components/ProjectTabs";
import { StatusBadge } from "@/components/StatusBadge";
import { useProjectData } from "@/lib/hooks/useProjectData";
import { SAMPLE_REQUESTS } from "@/lib/samples";

export default function ProjectVersionsPage() {
  const { id } = useParams<{ id: string }>();
  const { data, loading, error, reload } = useProjectData(id, true);

  const [replyText, setReplyText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState<string | null>(null);
  const [selectedVer, setSelectedVer] = useState<number | null>(null);

  const versions = data?.versions ?? [];
  const activeVersion =
    (selectedVer ? versions.find((v) => v.n === selectedVer) : null) ??
    versions[versions.length - 1] ??
    null;

  const handleSubmitReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (replyText.trim().length < 5) return;
    setSubmitting(true);
    setSubmitErr(null);
    try {
      const res = await fetch("/api/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: id, replyText: replyText.trim() }),
      });
      const json = (await res.json()) as { version?: { n: number }; error?: string };
      if (!res.ok) {
        setSubmitErr(json.error ?? "Failed to process client reply.");
        return;
      }
      setReplyText("");
      await reload();
      if (json.version?.n) setSelectedVer(json.version.n);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell
      title={data ? `${data.project.name} — Reply Loop & Versions` : "Reply Loop & Versions"}
      description="Paste a client's emailed or WhatsApp reply to verify quotes against the reply text and generate Brief v2+ with diff tracking."
      breadcrumbs={[
        { label: "Dashboard", href: "/dashboard" },
        { label: data?.project.name ?? "Project", href: `/projects/${id}` },
        { label: "Reply & Versions" },
      ]}
    >
      <ProjectTabs projectId={id} />

      {loading && <div className="text-sm text-slate-500">Loading versions...</div>}
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
        >
          {error}
        </div>
      )}

      {data && (
        <div className="grid gap-6 lg:grid-cols-[1.05fr_1.2fr]">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Reply className="h-4 w-4 text-indigo-700" />
                Add Client Reply (Generates Brief v{versions.length + 1})
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Original request and replies are preserved as separate evidence sources. Quotes from
                replies are never misattributed to the original message.
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                setReplyText(
                  SAMPLE_REQUESTS[0].sampleReply ?? "Need 5 pages. Deadline May 25. Budget INR 40k.",
                )
              }
              className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Load Sample Bakery Reply
            </button>

            {submitErr && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900"
              >
                {submitErr}
              </div>
            )}

            <form onSubmit={handleSubmitReply} className="space-y-3">
              <textarea
                rows={6}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Paste the client's reply here..."
                className="w-full rounded-xl border border-slate-300 p-3 text-sm"
              />
              <button
                type="submit"
                disabled={submitting || replyText.trim().length < 5}
                className="inline-flex items-center gap-2 rounded-xl bg-[#095744] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#063e31] disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <GitCompare className="h-4 w-4" />
                )}
                Verify Reply &amp; Create v{versions.length + 1}
              </button>
            </form>
          </section>

          <section className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {versions.map((v) => (
                <button
                  key={v.n}
                  type="button"
                  onClick={() => setSelectedVer(v.n)}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                    activeVersion?.n === v.n
                      ? "border-[#095744] bg-[#095744] text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Brief v{v.n} · {v.readiness.weightedCoverage}% ready
                </button>
              ))}
            </div>

            {activeVersion && (
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">Version {activeVersion.n} Snapshot</h3>
                  <span className="text-xs text-slate-500">
                    {activeVersion.createdAt.slice(0, 16).replace("T", " ")}
                  </span>
                </div>

                {activeVersion.diff ? (
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-xs space-y-2">
                    <div className="font-bold text-indigo-950">
                      v{activeVersion.n - 1} → v{activeVersion.n} Diff Summary
                    </div>
                    <p className="text-indigo-900">{activeVersion.diff.summary}</p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <span className="rounded bg-white px-2 py-0.5 font-semibold text-emerald-800">
                        Resolved: {activeVersion.diff.resolvedItemIds.length}
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 font-semibold text-indigo-800">
                        Added: {activeVersion.diff.addedItemIds.length}
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 font-semibold text-amber-800">
                        Still open: {activeVersion.diff.stillOpenItemIds.length}
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 font-semibold text-rose-800">
                        New conflicts: {activeVersion.diff.newlyContradictoryIds.length}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">Initial v1 baseline extraction.</p>
                )}

                {activeVersion.replyText && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                    <div className="font-semibold text-slate-800">Separate Reply Source</div>
                    <p className="mt-1 whitespace-pre-wrap text-slate-700">{activeVersion.replyText}</p>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-700">
                    Items in v{activeVersion.n} ({activeVersion.items.length})
                  </div>
                  <ul
                    tabIndex={0}
                    aria-label={`Items in version ${activeVersion.n}`}
                    className="max-h-72 space-y-2 overflow-y-auto pr-1"
                  >
                    {activeVersion.items.map((item) => (
                      <li
                        key={item.id}
                        className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-bold text-slate-500">{item.id}</span>
                          <StatusBadge status={item.status} />
                          <span className="rounded bg-white px-1.5 py-0.5 text-[10px] text-slate-600 ring-1 ring-slate-200">
                            src: {item.source}
                          </span>
                        </div>
                        <p className="mt-1 font-medium text-slate-900">{item.statement}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}
