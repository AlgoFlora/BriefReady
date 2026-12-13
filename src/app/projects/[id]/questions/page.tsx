"use client";
import {PhoneCard,useSharing} from "@/components/Sharing"
import {StylePreview,Score} from "@/components/StylePreview"
import {topicFor} from "@/lib/topics"

import { useState } from "react";
import { useParams } from "next/navigation";
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Pencil,
  RefreshCw,
  ShieldOff,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ProjectTabs } from "@/components/ProjectTabs";
import {
  exportAsEmail,
  exportAsWhatsApp,
  exportQuizReminderMessage,
} from "@/lib/compose/exporters";
import { useProjectData } from "@/lib/hooks/useProjectData";

export default function ProjectQuestionsAndLinksPage() {
  const shareOrigin=useSharing()
  const { id } = useParams<{ id: string }>();
  const { data, loading, error, reload } = useProjectData(id);

  const [tone, setTone] = useState<"whatsapp" | "email" | "formal">("whatsapp");
  const [editingQId, setEditingQId] = useState<string | null>(null);
  const [editQText, setEditQText] = useState("");
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);
  const [publishedPath,setPublishedPath]=useState(""); const publishedUrl=publishedPath?shareOrigin+publishedPath:"";
  const [busy, setBusy] = useState(false);

  const latest = data?.latest;

  const copyText = async (txt: string, label: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedMsg(label);
      setTimeout(() => setCopiedMsg(null), 2500);
    } catch {
      // ignore
    }
  };

  const toggleSelectQuestion = async (qId: string, selected: boolean) => {
    await fetch("/api/questions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_question",
        projectId: id,
        questionId: qId,
        selectedForClient: selected,
      }),
    });
    await reload();
  };

  const saveEditedQuestion = async (qId: string) => {
    if (!editQText.trim()) return;
    setBusy(true);
    try {
      await fetch("/api/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_question",
          projectId: id,
          questionId: qId,
          text: editQText.trim(),
        }),
      });
      setEditingQId(null);
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerate = async () => {
    setBusy(true);
    try {
      await fetch("/api/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "regenerate", projectId: id }),
      });
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const handlePublishLink = async () => {
    if (!latest) return;
    setBusy(true);
    try {
      const selectedIds = latest.questions
        .filter((q) => q.selectedForClient !== false)
        .map((q) => q.id);
      const res = await fetch("/api/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: id,
          expiresInDays: 14,
          selectedQuestionIds: selectedIds,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as { clientPath: string };

        setPublishedPath(json.clientPath);
        await reload();
      } else alert((await res.json()).error||"Could not share. Please try again.")
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (sessionId: string) => {
    if (!confirm("Revoke this client clarification link? The client will no longer be able to access it.")) {
      return;
    }
    await fetch("/api/links", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId: id, sessionId }),
    });
    await reload();
  };

  const selectedIds =
    latest?.questions.filter((q) => q.selectedForClient !== false).map((q) => q.id) ?? [];

  const formattedMessage = latest
    ? tone === "whatsapp"
      ? exportAsWhatsApp(latest.questions, selectedIds)
      : exportAsEmail(latest.questions, selectedIds, tone)
    : "";

  return (
    <AppShell
      requireAuth
      title={data ? `${data.project.name} — Client quiz` : "Question Studio"}
      description="Choose what to ask. Your client can answer on any phone without signing in."
      breadcrumbs={[
        { label: "Dashboard", href: "/dashboard" },
        { label: data?.project.name ?? "Project", href: `/projects/${id}` },
        { label: "Quiz & Client Link" },
      ]}
    >
      <ProjectTabs projectId={id} />{latest?.quizScore&&<Score score={latest.quizScore}/>}

      {loading && <div className="text-sm text-slate-500">Loading Question Studio...</div>}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          {error}
        </div>
      )}

      {copiedMsg && (
        <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
          Copied {copiedMsg} to clipboard!
        </div>
      )}

      {data && latest && (
        <div className="grid gap-6 lg:grid-cols-[1.35fr_0.95fr]">
          {/* Left: Question Studio */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Prioritized Questions ({latest.questions.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Nothing is ever sent automatically. Review, edit, or publish as an interactive link.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRegenerate}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Regenerate
                </button>
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
                  {(["whatsapp", "email", "formal"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTone(t)}
                      className={`rounded-md px-2.5 py-1 capitalize font-medium ${
                        tone === t ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <ul className="space-y-3">
              {latest.questions.map((q) => {
                const checked = q.selectedForClient !== false;
                const isEditing = editingQId === q.id;
                return (
                  <li
                    key={q.id}
                    className={`rounded-xl border p-4 ${
                      q.resolved
                        ? "border-emerald-200 bg-emerald-50/40"
                        : "border-slate-200 bg-slate-50/60"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => toggleSelectQuestion(q.id, e.target.checked)}
                        aria-label={`Include ${q.id} in quiz`}
                        className="mt-1 h-4 w-4 rounded accent-[#1e3a5f]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] font-bold text-slate-500">
                            {q.id}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              q.priority === "blocking"
                                ? "bg-rose-100 text-rose-900"
                                : q.priority === "important"
                                  ? "bg-amber-100 text-amber-900"
                                  : "bg-slate-200 text-slate-800"
                            }`}
                          >
                            {q.priority}
                          </span>
                          <span className="rounded bg-white px-1.5 py-0.5 text-[10px] text-slate-600 ring-1 ring-slate-200">
                            {q.type}
                          </span>
                          {q.resolved && (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-900">
                              Answered
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingQId(q.id);
                              setEditQText(q.text);
                            }}
                            className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-indigo-700 hover:underline"
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>
                        </div>

                        {isEditing ? (
                          <div className="mt-2 space-y-2">
                            <input
                              type="text"
                              value={editQText}
                              onChange={(e) => setEditQText(e.target.value)}
                              className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
                            />
                            <div className="flex gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => saveEditedQuestion(q.id)}
                                className="rounded-lg bg-[#1e3a5f] px-3 py-1 text-xs font-semibold text-white"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingQId(null)}
                                className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className={`mt-2 text-sm font-semibold ${q.resolved ? "line-through text-slate-500" : "text-slate-900"}`}>
                            {q.tones[tone]}
                          </p>
                        )}

                        <p className="mt-1 text-xs text-slate-600">
                          Why: {q.reason} · Linked: {q.linkedItemIds.join(", ")}
                        </p>

                        {q.quickOptions && q.quickOptions.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {q.quickOptions.map((o, idx) => (
                              <span
                                key={idx}
                                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-700"
                              >
                                {o}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Right: Publish Interactive Client Quiz Link + Message Copy */}
          <div className="space-y-6">
            <section className="rounded-xl border border-indigo-200 bg-white p-5 shadow-xs space-y-4">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Link2 className="h-4 w-4 text-indigo-700" />
                  Interactive Client Quiz Link
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  The link lasts 14 days. Clients can pause, return and approve the work.
                </p>
              </div>

              <button
                type="button"
                disabled={busy}
                data-walk="publish" onClick={handlePublishLink}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#1e3a5f] text-xs font-semibold text-white hover:bg-[#162d4b] disabled:opacity-50"
              >
                <Link2 className="h-4 w-4" />
                Publish New Client Quiz Link
              </button>

              {publishedUrl && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs space-y-2">
                  <div className="font-semibold text-emerald-950">Client Link Ready!</div>
                  <div className="break-all rounded bg-white p-2 font-mono text-[11px] text-slate-800 ring-1 ring-emerald-200">
                    {publishedUrl}
                  </div>
                  <PhoneCard url={publishedUrl}/>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => copyText(publishedUrl, "client quiz URL")}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 font-semibold text-white"
                    >
                      <Copy className="h-3 w-3" />
                      Copy URL
                    </button>
                    <a
                      data-walk="launch" href={publishedPath} onClick={()=>sessionStorage.setItem("ownerQuiz",JSON.stringify({id,path:publishedPath}))}
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 font-semibold text-emerald-900"
                    >
                      <ExternalLink className="h-3 w-3" />
                      Preview as Client
                    </a>
                  </div>
                </div>
              )}

              {data.links.length > 0 && (
                <div className="space-y-2 border-t border-slate-100 pt-3">
                  <div className="text-xs font-bold text-slate-800">Published Links ({data.links.length})</div>
                  {data.links.map((lnk) => {
                    const url = lnk.raw_token_encrypted
                      ? `${typeof window !== "undefined" ? shareOrigin : ""}/c/${lnk.raw_token_encrypted}`
                      : "";
                    const isRevoked = Boolean(lnk.revoked_at) || lnk.status === "revoked";
                    return (
                      <div key={lnk.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-semibold text-slate-700">
                            {lnk.token_preview}
                          </span>
                          <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700 ring-1 ring-slate-200">
                            {lnk.quizRevision&&lnk.quizRevision!==latest.n&&lnk.status!=="approved"?"Older version":lnk.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {lnk.responses.length} response(s) saved · Expires {lnk.expires_at.slice(0, 10)}
                        </div>
                        {!isRevoked&&url&&<details><summary className="cursor-pointer font-semibold text-indigo-700">Show QR code</summary><PhoneCard url={url}/></details>}
                        {!isRevoked && url && (
                          <div className="flex flex-wrap gap-1.5">
                            <a
                              href={url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-100"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Open
                            </a>
                            <button
                              type="button"
                              onClick={() => copyText(url, "link")}
                              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-800"
                            >
                              <Copy className="h-3 w-3" />
                              Copy
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                copyText(
                                  exportQuizReminderMessage({
                                    projectName: data.project.name,
                                    linkUrl: url,
                                    remainingCount: Math.max(
                                      1,
                                      latest.questions.length - lnk.responses.length
                                    ),
                                    tone: "whatsapp",
                                  }),
                                  "reminder"
                                )
                              }
                              className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-800"
                            >
                              Copy Reminder
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRevoke(lnk.id)}
                              className="inline-flex items-center gap-1 rounded border border-rose-200 bg-white px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
                            >
                              <ShieldOff className="h-3 w-3" />
                              Revoke
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">
                  Copy Manual Message ({tone})
                </h2>
                <button
                  type="button"
                  onClick={() => copyText(formattedMessage, `${tone} message`)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {copiedMsg ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                  Copy
                </button>
              </div>
              <pre className="max-h-60 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                {formattedMessage}
              </pre>
            </section>
          </div>
        </div>
      )}
    </AppShell>
  );
}
