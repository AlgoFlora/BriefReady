"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { Check, Copy, Download, Printer, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ProjectTabs } from "@/components/ProjectTabs";
import {
  exportAsMarkdown,
  exportAsWhatsApp,
  exportConfirmedSummaryMessage,
} from "@/lib/compose/exporters";
import { useProjectData } from "@/lib/hooks/useProjectData";

type PassportTheme = "professional" | "creative" | "minimal";

const THEME_STYLES: Record<PassportTheme, { wrap: string; header: string; pill: string }> = {
  professional: {
    wrap: "border-slate-200 bg-white",
    header: "bg-[#1e3a5f] text-white",
    pill: "bg-indigo-50 text-indigo-900 border-indigo-200",
  },
  creative: {
    wrap: "border-indigo-200 bg-gradient-to-br from-white to-indigo-50/40",
    header: "bg-gradient-to-r from-indigo-900 to-violet-800 text-white",
    pill: "bg-violet-100 text-violet-900 border-violet-200",
  },
  minimal: {
    wrap: "border-slate-300 bg-white",
    header: "bg-slate-900 text-white",
    pill: "bg-slate-100 text-slate-800 border-slate-300",
  },
};

export default function ProjectPassportPage() {
  const { id } = useParams<{ id: string }>();
  const { data, loading, error } = useProjectData(id);
  const [theme, setTheme] = useState<PassportTheme>("professional");
  const [copied, setCopied] = useState<string | null>(null);

  const latest = data?.latest;

  const copyText = async (txt: string, label: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      setCopied(label);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      // ignore
    }
  };

  const downloadFile = (content: string, filename: string, mime = "text/markdown") => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const confirmed =
    latest?.items.filter((i) => i.status === "confirmed" || i.status === "approved") ?? [];
  const pending =
    latest?.items.filter((i) => i.status === "unclear" || i.status === "missing") ?? [];
  const t = THEME_STYLES[theme];

  return (
    <AppShell
      requireAuth
      title={data ? `${data.project.name} — Understanding Passport` : "Understanding Passport"}
      description="A shareable one-page visual summary of verified scope, pending decisions, readiness, and approval status."
      breadcrumbs={[
        { label: "Dashboard", href: "/dashboard" },
        { label: data?.project.name ?? "Project", href: `/projects/${id}` },
        { label: "Understanding Passport" },
      ]}
    >
      <ProjectTabs projectId={id} />

      {loading && <div className="text-sm text-slate-500">Loading Passport...</div>}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          {error}
        </div>
      )}

      {data && latest && (
        <div className="space-y-5">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <span className="text-slate-600">Theme:</span>
              {(["professional", "creative", "minimal"] as const).map((th) => (
                <button
                  key={th}
                  type="button"
                  onClick={() => setTheme(th)}
                  className={`rounded-lg px-2.5 py-1 capitalize ${
                    theme === th
                      ? "bg-[#1e3a5f] text-white"
                      : "border border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {th}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  copyText(
                    exportConfirmedSummaryMessage(data.project.name, latest),
                    "Summary"
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {copied === "Summary" ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                Copy Summary
              </button>
              <button
                type="button"
                onClick={() =>
                  copyText(exportAsWhatsApp(latest.questions), "WhatsApp")
                }
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {copied === "WhatsApp" ? "Copied!" : "Copy WhatsApp"}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5" />
                Print
              </button>
              <a
                href={`/api/projects/${id}/pdf?mode=passport`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a5f] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#162d4b]"
              >
                <Download className="h-3.5 w-3.5" />
                Download PDF
              </a>
              <button
                type="button"
                onClick={() =>
                  downloadFile(exportAsMarkdown(latest), `passport-v${latest.n}.md`)
                }
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Markdown
              </button>
            </div>
          </div>

          <article className={`overflow-hidden rounded-2xl border shadow-sm ${t.wrap}`}>
            <div className={`p-6 sm:p-8 ${t.header}`}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider opacity-85">
                    <Sparkles className="h-3.5 w-3.5" />
                    BriefReady Understanding Passport
                  </div>
                  <h2 className="mt-2 text-2xl font-bold">{data.project.name}</h2>
                  <p className="mt-1 text-xs opacity-90">
                    Client: {data.project.client_name || "Unassigned"} · Version v{latest.n} · Date:{" "}
                    {latest.createdAt.slice(0, 10)}
                  </p>
                </div>
                <div className="rounded-xl bg-white/10 px-4 py-3 text-right backdrop-blur-xs">
                  <div className="text-xs opacity-80">Readiness</div>
                  <div className="text-2xl font-bold">{latest.readiness.weightedCoverage}%</div>
                  <div className="text-[11px] opacity-90">
                    {latest.readiness.clientApproved ? "Client Approved" : "Awaiting Sign-Off"}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid gap-6 p-6 sm:grid-cols-2 sm:p-8">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-emerald-800">
                  Confirmed Deliverables &amp; Scope ({confirmed.length})
                </h3>
                {confirmed.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">No confirmed items yet.</p>
                ) : (
                  <ul className="mt-3 space-y-2 text-xs">
                    {confirmed.map((c) => (
                      <li key={c.id} className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-2.5">
                        <span className="font-semibold text-slate-900">{c.statement}</span>
                        {c.quote && (
                          <span className="mt-0.5 block text-[11px] text-emerald-900">
                            Verified: &ldquo;{c.quote}&rdquo;
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-5">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wide text-amber-800">
                    Pending Decisions ({pending.length})
                  </h3>
                  <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
                    {pending.slice(0, 8).map((p) => (
                      <li key={p.id} className="rounded-lg border border-slate-200 bg-white p-2">
                        <span className={`mr-1.5 inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${t.pill}`}>
                          {p.category}
                        </span>
                        {p.statement}
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                    Open Questions ({latest.questions.filter((q) => !q.resolved).length})
                  </h3>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-600">
                    {latest.questions
                      .filter((q) => !q.resolved)
                      .slice(0, 5)
                      .map((q) => (
                        <li key={q.id}>{q.text}</li>
                      ))}
                  </ul>
                </div>
              </div>
            </div>
          </article>
        </div>
      )}
    </AppShell>
  );
}
