"use client";
import { hosted, maxUploadMB, MAX_UPLOAD_BYTES } from "@/lib/uploadLimits";
import {PhoneCard,useSharing} from "@/components/Sharing"
import {Score} from "@/components/StylePreview"

import { useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FileUp,
  Link2,
  MessageSquare,
  Paperclip,
  Save,
  Send,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { HighlightedSourcePane } from "@/components/HighlightedSourcePane";
import { ProjectTabs } from "@/components/ProjectTabs";
import { PriorityBadge, StatusBadge } from "@/components/StatusBadge";
import { useProjectData } from "@/lib/hooks/useProjectData";
import type { Item, PriorityLevel, Status } from "@/lib/schema";

export default function ProjectRequirementsPage() {
  const shareOrigin=useSharing()
  const { id } = useParams<{ id: string }>();
  const { data, loading, error, reload } = useProjectData(id);

  const [selectedItem, setSelectedItem] = useState<Item | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    confirmed: true,
    unclear: true,
    conflict: true,
    missing: true,
    proposed: true,
  });
  const [editStatement, setEditStatement] = useState("");
  const [editStatus, setEditStatus] = useState<Status>("confirmed");
  const [editPriority, setEditPriority] = useState<PriorityLevel>("unset");
  const [commentText, setCommentText] = useState("");
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Media upload state
  const [uploadConsent, setUploadConsent] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  const selectItem = (item: Item) => {
    setSelectedItem(item);
    setEditStatement(item.statement);
    setEditStatus(item.status);
    setEditPriority(item.priority ?? "unset");
  };

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const handleSaveItem = async () => {
    if (!selectedItem) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/projects/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_item",
          itemId: selectedItem.id,
          statement: editStatement,
          status: editStatus,
          priority: editPriority,
        }),
      });
      if(!res.ok){flash((await res.json()).error ?? "The update failed. Refresh and retry.");return}
      if (res.ok) {
        await reload();
        flash("Saved requirement update (tagged User-edited).");
      }
    } catch {flash("Could not reach the server. Refresh and check your changes.");} finally {
      setSaving(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem || !commentText.trim()) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/projects/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_comment",
          itemId: selectedItem.id,
          body: commentText.trim(),
        }),
      });
      if(!res.ok){flash((await res.json()).error ?? "The update failed. Refresh and retry.");return}
      if (res.ok) {
        setCommentText("");
        await reload();
        flash("Comment added.");
      }
    } catch {flash("Could not reach the server. Refresh and check your changes.");} finally {
      setSaving(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      e.target.value = "";
      setUploadStatus(`Choose a file up to ${maxUploadMB} MB.`);
      return;
    }
    setSaving(true);
    setUploadStatus("Reading your file… This may take a minute.");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("consent", uploadConsent ? "true" : "false");
      const res = await fetch(`/api/projects/${id}/upload`, {
        method: "POST",
        body: fd,
      });
      const json = (await res.json()) as {
        error?: string;
        asset?: { filename: string; notice: string };
      };
      if (!res.ok) {
        setUploadStatus(json.error ?? "Upload failed.");
        return;
      }
      setUploadStatus(json.asset?.notice ?? "File uploaded.");
      await reload();
    } catch {setUploadStatus("Could not upload the file. Check your connection and retry.");} finally {
      setSaving(false);
      e.target.value = "";
    }
  };

  const latest = data?.latest;
  const activeItem =
    selectedItem && latest
      ? latest.items.find((i) => i.id === selectedItem.id) ?? selectedItem
      : latest?.items[0] ?? null;

  const groups: Array<{ key: Status; label: string }> = [
    { key: "conflict", label: "Conflicts" },
    { key: "confirmed", label: "Confirmed (Client Stated)" },
    { key: "unclear", label: "Unclear (Needs Clarification)" },
    { key: "proposed", label: "Proposed (Awaiting Approval)" },
    { key: "missing", label: "Missing Decisions" },
  ];

  const itemComments =
    data?.comments.filter((c) => c.item_id === activeItem?.id) ?? [];

  return (
    <AppShell
      title={data?.project.name ?? "Project Requirements"}
      description={
        data
          ? `${data.project.client_name || "Client"} · Brief v${data.project.latest_version} · Readiness ${latest?.quizScore?.ready ?? latest?.readiness.weightedCoverage ?? 0}%`
          : undefined
      }
      breadcrumbs={[
        { label: "Dashboard", href: "/dashboard" },
        { label: "Projects", href: "/projects" },
        { label: data?.project.name ?? "Project" },
      ]}
    >
      <ProjectTabs projectId={id} />
      {latest?.quizScore && <Score score={latest.quizScore}/>}
      {latest?.localAI&&<p className="mb-3 text-xs text-slate-600">Local AI sorted the questions · {latest.localAI.topic} examples</p>}

      {loading && <div className="text-sm text-slate-500">Loading requirements...</div>}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          {error}
        </div>
      )}

      {toast && (
        <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
          {toast}
        </div>
      )}

      {data && latest && (
        <div className="space-y-6">
          {(() => {
            const openCount = latest.items.filter(
              (i) => i.status === "missing" || i.status === "unclear" || i.status === "conflict"
            ).length;
            const activeLink = data.links.find(
              (l) => l.quizRevision===latest.n && Date.parse(l.expires_at)>Date.now() && !l.revoked_at && l.status !== "revoked" && l.clientToken
            );
            const clientPath = activeLink?.clientToken
              ? `/c/${activeLink.clientToken}`
              : null;
            return <><div data-walk="progress" className="rounded-xl border border-indigo-100 bg-white p-5">
                <h2 className="font-bold">Project details · {(latest.quizScore?.ready??latest.readiness.weightedCoverage)}% clear</h2>
                <progress className="my-2 w-full accent-indigo-600" max={100} value={(latest.quizScore?.ready??latest.readiness.weightedCoverage)}/>
                <p className="text-sm">{openCount ? openCount+" details still need an answer. "+(latest.quizScore?"Use another quiz if you need more information.":"Send the quiz or try it here."):"All details are clear. No more questions needed."}</p>
                <div className="mt-3 flex gap-5 text-sm font-semibold text-indigo-700">{!!openCount&&<Link href={"/projects/"+id+"/questions"}>{latest.quizScore?"Review follow-up questions":"Review questions"}</Link>}<Link href={"/projects/"+id+"/intelligence"}>Project map →</Link></div>
              </div>{openCount > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs">
                <div className="flex items-center gap-2 text-indigo-950">
                  <Link2 className="h-4 w-4 shrink-0 text-indigo-700" />
                  <div>
                    <strong>{openCount} details to check</strong> · Review the quiz before you share it.
                    {clientPath&&shareOrigin&&<PhoneCard url={shareOrigin+clientPath}/>}
                    {clientPath && (
                      <div className="mt-0.5 break-all font-mono text-[11px] text-indigo-800">
                        {typeof window !== "undefined" ? `${shareOrigin}${clientPath}` : clientPath}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {clientPath && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const full = `${shareOrigin}${clientPath}`;
                          if(navigator.clipboard)navigator.clipboard.writeText(full).then(()=>flash("Link copied")).catch(()=>prompt("Copy this link",full));else prompt("Copy this link",full);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 font-semibold text-indigo-900 hover:bg-indigo-100"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Copy Quiz Link
                      </button>
                      <a
                        data-walk="launch" href={clientPath}
                        onClick={()=>sessionStorage.setItem("ownerQuiz",JSON.stringify({id,path:clientPath}))}
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-[#095744] px-3 py-1.5 font-semibold text-white hover:bg-[#063e31]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Launch Interactive Quiz
                      </a>
                    </>
                  )}
                  <Link
                    href={`/projects/${id}/questions`}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Manage Questions
                  </Link>
                </div>
              </div>
            ) : null}</>;
          })()}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs">
            <div className="text-slate-600">
              Check each detail against the original message.
            </div>
            <Link
              href={`/projects/${id}/questions`}
              className="rounded-lg bg-[#095744] px-3 py-1.5 font-semibold text-white hover:bg-[#063e31]"
            >
              Open Quiz &amp; Client Link →
            </Link>
          </div>

          <div className="grid gap-6 lg:grid-cols-[1fr_1.15fr_0.95fr]">
            {/* Left: Highlighted Original Input + Files and recordings Uploads */}
            <div className="space-y-4">
              <HighlightedSourcePane
                text={latest.requestText}
                items={latest.items}
                selectedItem={activeItem}
                onSelectItem={selectItem}
              />

              <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
                    <Paperclip className="h-3.5 w-3.5" />
                    Supporting Media ({data.mediaAssets.length})
                  </h3>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {hosted
                    ? "Add a TXT, MD, PDF or DOCX file. For photos or recordings, paste the text or transcript."
                    : "Add notes, a PDF, a photo or a recording. We read images and transcribe up to 5 minutes of English speech here. Check the text before sharing."}
                </p>

                {!hosted && <label className="mt-3 flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={uploadConsent}
                    onChange={(e) => setUploadConsent(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  My client agreed to share this recording.
                </label>}

                <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                  <FileUp className="h-4 w-4 text-indigo-700" />
                  <span>Upload File (Max {maxUploadMB} MB)</span>
                  <input
                    type="file"
                    accept={hosted ? ".txt,.md,.pdf,.docx" : undefined}
                    onChange={handleFileUpload}
                    disabled={saving}
                    className="hidden"
                  />
                </label>

                {uploadStatus && (
                  <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs text-slate-700">
                    {uploadStatus}
                  </div>
                )}

                {data.mediaAssets.length > 0 && (
                  <ul className="mt-3 space-y-2">
                    {data.mediaAssets.map((m) => (
                      <li key={m.id} className="rounded-lg border border-slate-200 p-2.5 text-xs">
                        <div className="font-semibold text-slate-900">{m.filename}</div>
                        <div className="text-[11px] text-slate-500">
                          {m.kind.toUpperCase()} · {m.extraction_status}{m.extracted_text&&<details><summary className="cursor-pointer text-indigo-700">Check text</summary><p className="whitespace-pre-wrap text-sm">{m.extracted_text}</p></details>}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {/* Middle: Categorized Requirements */}
            <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
              <div className="border-b border-slate-100 px-4 py-3">
                <h2 className="text-sm font-bold text-slate-900">
                  Project details ({latest.items.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Click any item to highlight its quote or inspect &ldquo;Why?&rdquo;
                </p>
              </div>

              <div className="divide-y divide-slate-100">
                {groups.map(({ key, label }) => {
                  const groupItems = latest.items.filter((i) => i.status === key);
                  const open = expandedGroups[key] ?? true;
                  return (
                    <div key={key}>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedGroups((p) => ({ ...p, [key]: !open }))
                        }
                        className="flex w-full items-center justify-between bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-100"
                      >
                        <span className="flex items-center gap-1.5">
                          {open ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                          {label}
                        </span>
                        <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[11px] text-slate-600 ring-1 ring-slate-200">
                          {groupItems.length}
                        </span>
                      </button>

                      {open && groupItems.length === 0 && (
                        <p className="px-4 py-3 text-xs text-slate-400">No items in this group.</p>
                      )}

                      {open &&
                        groupItems.map((item) => {
                          const isSel = activeItem?.id === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => selectItem(item)}
                              className={`block w-full border-t border-slate-100 px-4 py-3 text-left transition-colors ${
                                isSel ? "bg-indigo-50/70" : "hover:bg-slate-50"
                              }`}
                            >
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-[11px] font-bold text-slate-500">
                                  {item.id}
                                </span>
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                                  {item.category}
                                </span>
                                <StatusBadge
                                  status={item.status}
                                  userEdited={item.userEdited}
                                />
                                <PriorityBadge priority={item.priority} />
                              </div>
                              <p className="mt-1.5 text-xs font-medium text-slate-900">
                                {item.statement}
                              </p>
                              {item.quote && (
                                <p className="mt-1 text-[11px] text-slate-500">
                                  Quote: &ldquo;{item.quote}&rdquo;
                                </p>
                              )}
                            </button>
                          );
                        })}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Right: Inspector, Why-This-Label, Edit & Comments */}
            <aside className="space-y-4">
              {activeItem ? (
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-4">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-slate-500">
                        {activeItem.id} · {activeItem.category}
                      </span>
                      <StatusBadge
                        status={activeItem.status}
                        reason={activeItem.reason}
                        userEdited={activeItem.userEdited}
                        showWhyButton
                      />
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                    <div className="font-semibold text-slate-800">Verified Evidence</div>
                    {activeItem.quote ? (
                      <p className="mt-1 text-slate-700">
                        &ldquo;{activeItem.quote}&rdquo;
                        {activeItem.offsets && (
                          <span className="ml-1 font-mono text-[10px] text-slate-500">
                            [chars {activeItem.offsets[0]}..{activeItem.offsets[1]}]
                          </span>
                        )}
                      </p>
                    ) : (
                      <p className="mt-1 text-slate-500">
                        No quote (item was not stated in client text).
                      </p>
                    )}
                    <div className="mt-2 text-[11px] text-slate-600">
                      Source: <span className="font-semibold">{activeItem.source}</span> · Origin:{" "}
                      <span className="font-semibold">{activeItem.origin}</span>
                    </div>
                  </div>

                  <div className="space-y-2.5 border-t border-slate-100 pt-3">
                    <label className="block text-xs font-semibold text-slate-700">
                      Statement
                      <textarea
                        rows={2}
                        value={editStatement}
                        onChange={(e) => setEditStatement(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs font-normal"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block text-xs font-semibold text-slate-700">
                        Status
                        <select
                          value={editStatus}
                          onChange={(e) => setEditStatus(e.target.value as Status)}
                          className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs font-normal"
                        >
                          <option value="confirmed">Confirmed</option>
                          <option value="unclear">Unclear</option>
                          <option value="missing">Missing</option>
                          <option value="proposed">Proposed</option>
                          <option value="conflict">Conflict</option>
                          <option value="rejected">Rejected</option>
                        </select>
                      </label>
                      <label className="block text-xs font-semibold text-slate-700">
                        Priority
                        <select
                          value={editPriority}
                          onChange={(e) => setEditPriority(e.target.value as PriorityLevel)}
                          className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs font-normal"
                        >
                          <option value="unset">Unset</option>
                          <option value="must">Must</option>
                          <option value="should">Should</option>
                          <option value="could">Could</option>
                          <option value="not_required">Not required</option>
                        </select>
                      </label>
                    </div>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleSaveItem}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#095744] py-2 text-xs font-semibold text-white hover:bg-[#063e31]"
                    >
                      <Save className="h-3.5 w-3.5" />
                      Save Requirement Edit
                    </button>
                  </div>

                  <div className="border-t border-slate-100 pt-3">
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-800">
                      <MessageSquare className="h-3.5 w-3.5" />
                      Requirement Notes ({itemComments.length})
                    </div>
                    {itemComments.length > 0 && (
                      <ul className="mb-2 space-y-1.5">
                        {itemComments.map((c) => (
                          <li key={c.id} className="rounded-lg bg-slate-50 p-2 text-xs text-slate-700">
                            <span className="font-semibold text-slate-900">{c.author_name}: </span>
                            {c.body}
                          </li>
                        ))}
                      </ul>
                    )}
                    <form onSubmit={handleAddComment} className="flex gap-1.5">
                      <input
                        type="text"
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder="Add owner note..."
                        className="h-8 flex-1 rounded-lg border border-slate-300 px-2.5 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={saving || !commentText.trim()}
                        aria-label="Post note"
                        className="rounded-lg border border-slate-300 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-white p-6 text-xs text-slate-500">
                  Select a requirement to view evidence and edit details.
                </div>
              )}
            </aside>
          </div>
        </div>
      )}
    </AppShell>
  );
}
