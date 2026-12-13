"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FilePlus2,
  FolderKanban,
  Lock,
  MessageSquare,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";

interface DashboardData {
  projects: Array<{
    id: string;
    name: string;
    client_name: string;
    project_type: string;
    latest_version: number;
    readiness: number;
    reworkRisk: string;
    confirmedCount: number;
    unclearCount: number;
    missingCount: number;
    hasBaseline: boolean;
    activeQuizStatus: string | null;
    openChangeRequests: number;
    updated_at: string;
  }>;
  metrics: {
    activeProjects: number;
    pendingResponses: number;
    completedQuizzes: number;
    expiringLinksCount: number;
    unresolvedCriticalCount: number;
    openChangeRequests: number;
    approvedBaselines: number;
    completionRate: number;
    conflictsResolved: number;
  };
  unresolvedCategoryCounts: Record<string, number>;
  auditLogs: Array<{
    id: string;
    project_id: string | null;
    actor_type: string;
    action: string;
    detail: string;
    created_at: string;
  }>;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load=()=>fetch("/api/projects")
      .then(async (r) => {
        if (!r.ok) throw new Error("Unable to load dashboard.");
        setData((await r.json()) as DashboardData);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load"))
      .finally(() => setLoading(false));
    void load();const interval=setInterval(()=>{if(!document.hidden)void load()},6000);return ()=>clearInterval(interval)
  }, []);

  const [recent,setRecent]=useState("")
  useEffect(()=>{setRecent(new URLSearchParams(location.search).get("recent")||"")},[])
  const recentQuiz=data?.auditLogs.find(a=>a.project_id===recent&&a.action==="quiz_completed")
  const topCategories = data
    ? Object.entries(data.unresolvedCategoryCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
    : [];

  return (
    <AppShell
      requireAuth
      title="Dashboard"
      description="From the first message to client approval. Start here."
      breadcrumbs={[{ label: "Dashboard" }]}
    >
      <nav className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="How to start">
        {[["Add a message","Paste what your client sent.","/analysis/new"],["Check the details","See what is clear or missing.",""],["Share the quiz","Send a link or show a QR code.","/questions"],["Review the brief","Check answers and agree on the work.","/brief"]].map(([label,tip,url],i)=>{
        const project=data?.projects[0]
        return <Link key={i} className="rounded-2xl border border-indigo-100 bg-white p-5 hover:border-indigo-400 hover:shadow-sm" href={!i?url:project?"/projects/"+project.id+url:"/analysis/new"}>
        <span className="inline-grid size-7 place-items-center rounded-full bg-indigo-100 font-bold text-indigo-800">{i+1}</span>
        <h2 className="mt-3 font-semibold">{label} →</h2><p className="mt-1 text-sm text-slate-600">{tip}</p></Link>})}
      </nav>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-600">
          Next step ·{" "}
          <span className="font-semibold text-slate-900">
            {data && data.projects.length > 0
              ? "Steps 2–4 open your latest project. Pick another project below."
              : "Add your first project to get started."}
          </span>
        </div>
        <Link
          data-walk="new" href="/analysis/new"
          className="inline-flex items-center gap-2 rounded-xl bg-[#1e3a5f] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162d4b]"
        >
          <FilePlus2 className="h-4 w-4" />
          New project
        </Link>
      </div>

      {loading && <div className="text-sm text-slate-500">Loading workspace analytics...</div>}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          {error}
        </div>
      )}

      {data && (
        <>
          <section aria-label="Workspace KPIs" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Active Projects</span>
                <FolderKanban className="h-4 w-4 text-indigo-700" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">{data.metrics.activeProjects}</div>
              <div className="mt-1 text-xs text-slate-500">{data.metrics.approvedBaselines} approved projects</div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Waiting for answers</span>
                <Clock className="h-4 w-4 text-amber-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">{data.metrics.pendingResponses}</div>
              <div className="mt-1 text-xs text-slate-500">
                {data.metrics.completedQuizzes} completed ({data.metrics.completionRate}% rate)
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Important questions left</span>
                <AlertTriangle className="h-4 w-4 text-rose-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">{data.metrics.unresolvedCriticalCount}</div>
              <div className="mt-1 text-xs text-slate-500">{data.metrics.conflictsResolved} conflict(s) resolved</div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Open Scope Changes</span>
                <Lock className="h-4 w-4 text-emerald-700" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">{data.metrics.openChangeRequests}</div>
              <div className="mt-1 text-xs text-slate-500">{data.metrics.expiringLinksCount} link(s) expiring soon</div>
            </div>
          </section>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_0.9fr]">
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">Recent Projects</h2>
                <Link href="/projects" className="text-xs font-semibold text-indigo-700 hover:underline">
                  View all
                </Link>
              </div>

              {data.projects.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
                  <p className="text-sm font-medium text-slate-800">No projects yet</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Paste a messy WhatsApp message, email, or upload a brief document to begin.
                  </p>
                  <Link
                    href="/analysis/new?sample=bakery-worked"
                    className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#1e3a5f] px-4 py-2 text-xs font-semibold text-white"
                  >
                    Try Worked Bakery Sample
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {data.projects.slice(0, 6).map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div>
                        <Link
                          href={`/projects/${p.id}`}
                          className="text-sm font-semibold text-slate-900 hover:text-indigo-700"
                        >
                          {p.name}
                        </Link>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span>{p.client_name || "No client named"}</span>
                          <span>·</span>
                          <span>v{p.latest_version}</span>
                          <span>·</span>
                          <span className="text-emerald-700">{p.confirmedCount} confirmed</span>
                          <span className="text-amber-700">{p.unclearCount} unclear</span>
                          <span>{p.missingCount} missing</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
                          {p.readiness}% ready
                        </span>
                        {p.hasBaseline && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-900">
                            <CheckCircle2 className="h-3 w-3" />
                            Baseline
                          </span>
                        )}
                        <Link
                          href={`/projects/${p.id}/questions`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <MessageSquare className="h-3 w-3" />
                          Quiz
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="space-y-6">
              <section className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-sm font-bold text-slate-900">Common missing details</h2>
                {topCategories.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500">No unresolved categories across projects.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {topCategories.map(([cat, count]) => (
                      <li key={cat} className="flex items-center justify-between text-xs">
                        <span className="text-slate-700">{cat}</span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono font-semibold text-slate-800">
                          {count}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 data-walk="activity" className="text-sm font-bold text-slate-900">Recent activity</h2>
                {data.auditLogs.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500">No recorded events yet.</p>
                ) : (
                  <ul className="mt-3 space-y-2.5">
                    {[...data.auditLogs].sort((a,b)=>Number(b.project_id===recent&&b.action==="quiz_completed")-Number(a.project_id===recent&&a.action==="quiz_completed")).slice(0, 6).map((a) => (
                      <li key={a.id} data-walk={a.id===recentQuiz?.id?"recent":undefined} className="text-xs data-[walk=recent]:bg-indigo-50 data-[walk=recent]:p-3 rounded-lg">
                        <div className="font-medium text-slate-800">{a.action==="quiz_completed"?"Quiz submitted · "+(data.projects.find(p=>p.id===a.project_id)?.name||a.detail):a.detail}</div>
                        <div className="text-[11px] text-slate-400">
                          {a.actor_type} · {a.created_at.slice(0, 16).replace("T", " ")}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        </>
      )}
    </AppShell>
  );
}
