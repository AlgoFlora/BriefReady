"use client";
import {WorkList} from "@/components/ProjectGuide"

import { useState } from "react";
import { useParams } from "next/navigation";
import {
  CheckCircle2,
  Code2,
  Download,
  FileText,
  Pencil,
  RefreshCw,
  RotateCcw,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ProjectTabs } from "@/components/ProjectTabs";
import {
  exportAsMarkdown,
  exportClientConfirmationSheet,
} from "@/lib/compose/exporters";
import { useProjectData } from "@/lib/hooks/useProjectData";

export default function ProjectBriefBuilderPage() {
  const { id } = useParams<{ id: string }>();
  const { data, loading, error, reload } = useProjectData(id);

  const [viewMode, setViewMode] = useState<"client" | "developer">("client");
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState("");
  const [draftNote, setDraftNote] = useState("");
  const [busy, setBusy] = useState(false);

  const latest = data?.latest;

  const downloadFile = (content: string, filename: string, type = "text/markdown") => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveLine = async (lineId: string) => {
    if (!draftText.trim()) return;
    setBusy(true);
    try {
      await fetch("/api/briefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "edit_line",
          projectId: id,
          lineId,
          text: draftText.trim(),
          note: draftNote.trim(),
        }),
      });
      setEditingLineId(null);
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreLine = async (lineId: string) => {
    setBusy(true);
    try {
      await fetch("/api/briefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore_line", projectId: id, lineId }),
      });
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerate = async () => {
    if (!confirm("Regenerate all 24 sections from current verified requirements? Unsaved manual line edits will be reset.")) {
      return;
    }
    setBusy(true);
    try {
      await fetch("/api/briefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "regenerate", projectId: id }),
      });
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const handleToggleChecklist = async (checklistId: string) => {
    const result=await fetch("/api/briefs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_checklist", projectId: id, checklistId, version:latest?.n }),
    });
    if(!result.ok)throw Error("Save failed");
    await reload();
  };

  const handleCriterionStatus = async (
    criterionId: string,
    status: "pending" | "passed" | "failed"
  ) => {
    await fetch(`/api/projects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_criterion", criterionId, status }),
    });
    await reload();
  };

  const sections = latest ? Array.from(new Set(latest.brief.map((b) => b.section))) : [];

  return (
    <AppShell
      requireAuth
      title={data ? `${data.project.name} — Project brief` : "Brief Builder"}
      description="Check the plan, mark work as done or download a copy."
      breadcrumbs={[
        { label: "Dashboard", href: "/dashboard" },
        { label: data?.project.name ?? "Project", href: `/projects/${id}` },
        { label: "Brief Builder" },
      ]}
    >
      <ProjectTabs projectId={id} />

      {loading && <div className="text-sm text-slate-500">Loading Brief Builder...</div>}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          {error}
        </div>
      )}

      {latest&&<div data-walk="brief" className="my-4 rounded-xl bg-indigo-50 p-4 text-sm"><strong>{latest.items.filter(i=>i.status==="confirmed").length} details confirmed</strong> · {latest.quizScore?.ready??latest.readiness.weightedCoverage}% clear. Check open questions before sharing.</div>}
      {data && latest && (
        <div className="space-y-6">
          {/* Toolbar */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setViewMode("client")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
                  viewMode === "client" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                Client-Friendly View
              </button>
              <button
                type="button"
                onClick={() => setViewMode("developer")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
                  viewMode === "developer" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                Developer-Ready View
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleRegenerate}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Regenerate
              </button>
              <a
                href={`/api/projects/${id}/pdf?mode=${viewMode}`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a5f] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#162d4b]"
              >
                <Download className="h-3.5 w-3.5" />
                Download PDF
              </a>
              <button
                type="button"
                onClick={() =>
                  downloadFile(
                    exportAsMarkdown(latest, viewMode),
                    `${data.project.name.toLowerCase().replace(/\s+/g, "-")}-brief-v${latest.n}.md`
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <FileText className="h-3.5 w-3.5" />
                Markdown
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadFile(
                    JSON.stringify(latest, null, 2),
                    `${data.project.name.toLowerCase().replace(/\s+/g, "-")}-brief-v${latest.n}.json`,
                    "application/json"
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                JSON
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadFile(
                    exportClientConfirmationSheet(latest),
                    `confirmation-sheet-v${latest.n}.md`
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Confirmation Sheet
              </button>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-[1.4fr_0.9fr]">
            {/* 24 Sections */}
            <div className="space-y-3">
              {sections.map((section) => {
                const lines = latest.brief.filter((b) => b.section === section);
                return (
                  <section key={section} className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                    <h2 className="text-xs font-bold uppercase tracking-wide text-[#1e3a5f]">
                      {section}
                    </h2>
                    <ul className="mt-2.5 space-y-2.5">
                      {lines.map((line) => {
                        const isEditing = editingLineId === line.id;
                        return (
                          <li key={line.id} className="rounded-lg border border-slate-100 bg-slate-50/70 p-3 text-xs">
                            {isEditing ? (
                              <div className="space-y-2">
                                <textarea
                                  rows={2}
                                  value={draftText}
                                  onChange={(e) => setDraftText(e.target.value)}
                                  className="w-full rounded-lg border border-slate-300 bg-white p-2 text-xs"
                                />
                                <input
                                  type="text"
                                  value={draftNote}
                                  onChange={(e) => setDraftNote(e.target.value)}
                                  placeholder="Optional internal note..."
                                  className="h-8 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"
                                />
                                <div className="flex gap-2">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleSaveLine(line.id)}
                                    className="rounded-lg bg-[#1e3a5f] px-3 py-1 font-semibold text-white"
                                  >
                                    Save Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingLineId(null)}
                                    className="rounded-lg border border-slate-200 bg-white px-3 py-1"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-start justify-between gap-3">
                                <div className="space-y-1">
                                  <p
                                    className={
                                      line.kind === "to_be_confirmed"
                                        ? "italic text-slate-500"
                                        : "font-medium text-slate-900"
                                    }
                                  >
                                    {viewMode === "developer" && line.devText
                                      ? line.devText
                                      : line.text}
                                  </p>
                                  {line.note && (
                                    <p className="text-[11px] text-indigo-800">Note: {line.note}</p>
                                  )}
                                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                    <span className="rounded bg-white px-1.5 py-0.5 font-mono text-slate-600 ring-1 ring-slate-200">
                                      src: {line.sourceItemId}
                                    </span>
                                    {line.userEdited && (
                                      <span className="rounded-full bg-indigo-100 px-2 py-0.5 font-semibold text-indigo-900">
                                        User-edited
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="no-print flex shrink-0 items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingLineId(line.id);
                                      setDraftText(line.text);
                                      setDraftNote(line.note ?? "");
                                    }}
                                    aria-label={`Edit ${line.id}`}
                                    className="rounded p-1 text-slate-500 hover:bg-white hover:text-indigo-700"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  {line.userEdited && line.originalText && (
                                    <button
                                      type="button"
                                      onClick={() => handleRestoreLine(line.id)}
                                      title="Restore generated text"
                                      aria-label={`Restore ${line.id}`}
                                      className="rounded p-1 text-slate-500 hover:bg-white hover:text-amber-700"
                                    >
                                      <RotateCcw className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>

            {/* Right: Deliverable Checklist + Acceptance Criteria */}
            <aside className="space-y-6">
              <WorkList version={latest} save={handleToggleChecklist}/>

              <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                  Final checks ({latest.acceptanceCriteria.length})
                </h2>
                {latest.acceptanceCriteria.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    Checks appear when the client confirms the work.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2.5">
                    {latest.acceptanceCriteria.map((ac) => (
                      <li key={ac.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-2">
                        <div className="font-medium text-slate-900">{ac.description}</div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span>{ac.verificationMethod} · src {ac.requirementId}</span>
                          <select
                            value={ac.status}
                            onChange={(e) =>
                              handleCriterionStatus(
                                ac.id,
                                e.target.value as "pending" | "passed" | "failed"
                              )
                            }
                            aria-label={`Status for ${ac.id}`}
                            className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-800"
                          >
                            <option value="pending">Pending</option>
                            <option value="passed">Passed</option>
                            <option value="failed">Failed</option>
                          </select>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </aside>
          </div>
        </div>
      )}
    </AppShell>
  );
}
