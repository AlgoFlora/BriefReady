"use client";
import {PhoneCard,useSharing} from "@/components/Sharing"

import { useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  PlusCircle,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ProjectTabs } from "@/components/ProjectTabs";
import { useProjectData } from "@/lib/hooks/useProjectData";
import type { ScopeCheckResult } from "@/lib/schema";

export default function ProjectScopeGuardPage() {
  const shareOrigin=useSharing()
  const { id } = useParams<{ id: string }>();
  const { data, loading, error, reload } = useProjectData(id);

  const [laterMessage, updateMessage] = useState("");
  const [crTitle, setCrTitle] = useState("");
  const [checkResult, setCheckResult] = useState<ScopeCheckResult | null>(null);
  function setLaterMessage(text:string){updateMessage(text);setCheckResult(null)}
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const latest = data?.latest;
  const baseline = data?.latestBaseline;

  const handleLockBaseline = async () => {
    if (
      baseline &&
      !confirm(
        "Create a new immutable Scope Baseline version from current confirmed items? Previous baselines remain archived in history."
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "approve_baseline",
          label: `Approved Brief v${latest?.n ?? 1} (${new Date().toLocaleDateString()})`,
        }),
      });
      if (!res.ok){setStatusMsg((await res.json()).error??"Could not save a baseline.");return}
      if (res.ok) {
        setStatusMsg("Scope baseline saved.");
        await reload();
      }
    } catch { setStatusMsg("Could not reach the server. Refresh before retrying."); } finally {
      setBusy(false);
    }
  };

  const handleRunTripwire = async (e: React.FormEvent) => {
    e.preventDefault();
    if (laterMessage.trim().length < 5) return;
    setBusy(true);
    setCheckResult(null);
    try {
      const res = await fetch("/api/scope-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: id, laterMessage: laterMessage.trim() }),
      });
      const json = (await res.json()) as { result?: ScopeCheckResult; error?: string };
      if (res.ok && json.result) {
        setCheckResult(json.result);
        setCrTitle(laterMessage.trim().slice(0, 60));
      } else {
        setStatusMsg(json.error ?? "Scope check failed.");
      }
    } catch { setStatusMsg("Could not reach the server. Refresh before retrying."); } finally {
      setBusy(false);
    }
  };

  const handleLogChangeRequest = async () => {
    if (!laterMessage.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/change-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: id,
          title: crTitle.trim() || "Client scope change",
          newRequestText: laterMessage.trim(),
          requestedBy: data?.project.client_name || "client",
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setStatusMsg(json.error ?? "Could not create Change Request.");
        return;
      }
      setStatusMsg("Change Request logged—never automatically added to approved scope.");
      setLaterMessage("");
      setCheckResult(null);
      await reload();
    } catch { setStatusMsg("Could not reach the server. Refresh before retrying."); } finally {
      setBusy(false);
    }
  };

  const handleDecideCr = async (
    crId: string,
    status: "proposed" | "awaiting_client" | "accepted" | "rejected"
  ) => {
    setBusy(true);
    try {
      const response=await fetch("/api/change-requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: id, changeRequestId: crId, status }),
      });
      const result=await response.json();
      if(!response.ok){setStatusMsg(result.error);return}
      setStatusMsg(result.clientPath ? "Review link ready. Copy it below and send it privately." : "Change request updated.");
      await reload();
    } catch { setStatusMsg("Could not reach the server. Refresh before retrying."); } finally {
      setBusy(false);
    }
  };

  const unapprovedCount =
    data?.changeRequests.filter((c) => c.status === "proposed" || c.status === "awaiting_client")
      .length ?? 0;

  return (
    <AppShell
      title={data ? `${data.project.name} — Scope Guard & Change Requests` : "Scope Guard"}
      description="Compare a new request with the agreed brief. Send changes to the client for approval."
      breadcrumbs={[
        { label: "Dashboard", href: "/dashboard" },
        { label: data?.project.name ?? "Project", href: `/projects/${id}` },
        { label: "Scope Guard" },
      ]}
    >
      <ProjectTabs projectId={id} />

      {loading && <div className="text-sm text-slate-500">Loading Scope Guard...</div>}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          {error}
        </div>
      )}

      {statusMsg && (
        <div role="status" className="mb-4 rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs font-medium text-indigo-950">
          {statusMsg}
        </div>
      )}

      {data && latest && (
        <div className="space-y-6">
          {/* Baseline Banner */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Lock className="h-4 w-4 text-[#095744]" />
                  {baseline
                    ? `Approved Scope Baseline v${baseline.version_number} (${baseline.label})`
                    : "No Scope Baseline Locked Yet"}
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  {baseline
                    ? `Approved by ${baseline.approved_by} on ${baseline.created_at.slice(0, 10)}. Immutable—newly mentioned features never silently overwrite this baseline.`
                    : "Lock the confirmed brief as an immutable baseline once the client agrees (or have the client approve via their quiz link)."}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleLockBaseline}
                className="inline-flex items-center gap-2 rounded-xl bg-[#095744] px-4 py-2 text-xs font-semibold text-white hover:bg-[#063e31]"
              >
                <ShieldCheck className="h-4 w-4" />
                {baseline ? "Lock New Baseline Version" : "Approve & Lock Baseline"}
              </button>
            </div>
          </section>

          {unapprovedCount > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs font-medium text-amber-950">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
              <span>
                Warning: {unapprovedCount} unapproved Change Request(s) exist. They remain outside agreed scope until explicitly accepted.
              </span>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-[1.05fr_1.2fr]">
            {/* Scope-Creep Tripwire */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <ShieldAlert className="h-4 w-4 text-amber-600" />
                  Scope-Creep Tripwire
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Paste any later client WhatsApp or email (e.g. &ldquo;Can we also add a mobile app and admin panel?&rdquo;) to check it against the confirmed brief.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setLaterMessage(
                      "Hey, also can you add a React Native mobile app and an admin panel with loyalty subscriptions?"
                    )
                  }
                  className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  Try Out-of-Scope Example
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setLaterMessage("Quick clarification on the bakery delivery—can we keep it local?")
                  }
                  className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  Try In-Scope Clarification
                </button>
              </div>

              <form onSubmit={handleRunTripwire} className="space-y-3">
                <textarea
                  rows={4}
                  value={laterMessage}
                  onChange={(e) => setLaterMessage(e.target.value)}
                  aria-label="Later client message" placeholder="Paste the later client message here..."
                  className="w-full rounded-xl border border-slate-300 p-3 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy || laterMessage.trim().length < 5}
                  className="rounded-xl bg-[#095744] px-4 py-2 text-xs font-semibold text-white hover:bg-[#063e31] disabled:opacity-50"
                >
                  Check Against Scope
                </button>
              </form>

              {checkResult && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">Verdict</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                        checkResult.verdict === "in_scope" || checkResult.verdict === "clarification"
                          ? "bg-emerald-100 text-emerald-900"
                          : checkResult.verdict === "out_of_scope" || checkResult.verdict === "conflicting_change"
                            ? "bg-rose-100 text-rose-900"
                            : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {checkResult.verdict.replace(/_/g, " ")}
                    </span>
                  </div>
                  <p className="text-slate-700">{checkResult.reason}</p>
                  <p className="text-slate-600">
                    <strong>Impact:</strong> {checkResult.impactEstimate}
                  </p>
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                    <div className="font-semibold text-slate-800">Suggested Client Reply</div>
                    <p className="mt-1 text-slate-600">{checkResult.suggestedReply}</p>
                  </div>

                  {baseline && (
                    <div className="pt-1 space-y-2">
                      <input
                        type="text"
                        value={crTitle}
                        onChange={(e) => setCrTitle(e.target.value)}
                        aria-label="Change request title" placeholder="Change Request title"
                        className="h-8 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleLogChangeRequest}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700"
                      >
                        <PlusCircle className="h-3.5 w-3.5" />
                        Log as Change Request
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Change Requests & Audit History */}
            <div className="space-y-6">
              <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                <h2 className="text-sm font-bold text-slate-900">
                  Change Requests ({data.changeRequests.length})
                </h2>
                {data.changeRequests.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500">
                    No Change Requests logged yet. Check a message with the Tripwire on the left to log one.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-3">
                    {data.changeRequests.map((cr) => (
                      <li key={cr.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">{cr.title}</span>
                          <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-slate-800 ring-1 ring-slate-200">
                            {cr.status.replace(/_/g, " ")} · v{cr.version}
                          </span>
                        </div>
                        <p className="text-slate-700">{cr.new_request_text}</p>
                        <div className="text-[11px] text-slate-500">
                          Classification: <strong>{cr.classification}</strong> · {cr.impact_summary}
                        </div>
                        {cr.reviewPath && shareOrigin && <div className="space-y-2 rounded-lg bg-white p-3">
                          <strong>Private review link</strong>
                          <p>Valid for 14 days. Creating another link cancels this one.</p>
                          <PhoneCard url={shareOrigin+cr.reviewPath}/>
                          <a className="block font-semibold text-indigo-700 underline" target="_blank" rel="noreferrer" href={cr.reviewPath}>Open client review</a>
                          <button type="button" className="rounded-lg bg-indigo-700 px-3 py-2 font-semibold text-white" onClick={async()=>{
                            try{await navigator.clipboard.writeText(shareOrigin+cr.reviewPath);setStatusMsg("Review link copied.")}
                            catch{prompt("Copy this review link",shareOrigin+cr.reviewPath)}
                          }}>Copy review link</button>
                        </div>}
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          
                          <button
                            type="button"
                            disabled={busy || ["accepted","rejected"].includes(cr.status)}
                            onClick={() => handleDecideCr(cr.id, "awaiting_client")}
                            className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-40"
                          >
                            {cr.reviewPath?"Replace review link":"Request Client Approval"}
                          </button>
                          <button
                            type="button"
                            disabled={busy || ["accepted","rejected"].includes(cr.status)}
                            onClick={() => handleDecideCr(cr.id, "rejected")}
                            className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 font-semibold text-rose-800 hover:bg-rose-50 disabled:opacity-40"
                          >
                            Reject
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                <h2 className="text-sm font-bold text-slate-900">Scope &amp; Approval Audit History</h2>
                {data.auditLogs.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">No audit entries yet.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {data.auditLogs.slice(0, 10).map((a) => (
                      <li key={a.id} className="flex items-start gap-2 text-xs">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <div>
                          <div className="font-medium text-slate-800">{a.detail}</div>
                          <div className="text-[11px] text-slate-400">
                            {a.actor_type} · {a.created_at.slice(0, 16).replace("T", " ")}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
