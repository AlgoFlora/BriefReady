"use client";

import { useEffect, useState } from "react";
import { useLiveRead } from "@/lib/hooks/useLiveRead";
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
  const { data, loading, error, reload } = useLiveRead<DashboardData>(
    "/api/projects",
    "Unable to load dashboard.",
  );
  const [recent, setRecent] = useState("");
  useEffect(() => {
    setRecent(new URLSearchParams(location.search).get("recent") || "");
  }, []);
  const recentQuiz = data?.auditLogs.find(
    (a) => a.project_id === recent && a.action === "quiz_completed",
  );
  const topCategories = data
    ? Object.entries(data.unresolvedCategoryCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
    : [];

  return (
    <AppShell
      title="Dashboard"
      description="Track client replies, approvals and changes across your projects."
      breadcrumbs={[{ label: "Dashboard" }]}
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-600">
          {data?.projects.length
            ? "Open a project below to review its quiz or brief."
            : "Start with a client message or a sample."}
        </div>
        <Link
          data-walk="new"
          href="/analysis/new"
          className="inline-flex items-center gap-2 rounded-xl bg-[#095744] px-4 py-2 text-xs font-semibold text-white hover:bg-[#063e31]"
        >
          <FilePlus2 className="h-4 w-4" />
          New project
        </Link>
      </div>

      {loading && (
        <div role="status" className="text-sm text-slate-500">
          Loading your projects…
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
        >
          {error}{" "}
          <button onClick={() => void reload()} className="underline">
            Retry
          </button>
        </div>
      )}

      {data &&
        (data.projects.length === 0 && data.auditLogs.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-5 py-10 text-center">
            <FolderKanban className="mx-auto mb-4 size-9 text-indigo-700" aria-hidden="true" />
            <h2 className="text-xl font-bold text-slate-800">No projects yet</h2>
            <p className="mt-1 text-xs text-slate-500">
              Create a project to keep its quiz, client replies and brief together.
            </p>
            <Link
              href="/analysis/new?sample=bakery-worked"
              className="mt-4 inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-800"
            >
              Start with a bakery example
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : (
          <>
            <section aria-label="Workspace KPIs" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Active projects</span>
                  <FolderKanban className="h-4 w-4 text-indigo-700" />
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900">
                  {data.metrics.activeProjects}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {data.metrics.approvedBaselines} approved{" "}
                  {data.metrics.approvedBaselines === 1 ? "project" : "projects"}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Waiting for answers</span>
                  <Clock className="h-4 w-4 text-amber-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900">
                  {data.metrics.pendingResponses}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {data.metrics.completedQuizzes} completed ({data.metrics.completionRate}% rate)
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Key decisions left</span>
                  <AlertTriangle className="h-4 w-4 text-rose-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900">
                  {data.metrics.unresolvedCriticalCount}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {data.metrics.conflictsResolved} conflicts resolved
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Open scope changes</span>
                  <Lock className="h-4 w-4 text-emerald-700" />
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900">
                  {data.metrics.openChangeRequests}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {data.metrics.expiringLinksCount} links expiring soon
                </div>
              </div>
            </section>

            <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_0.9fr]">
              <section className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900">Recent projects</h2>
                  <Link
                    href="/projects"
                    className="text-xs font-semibold text-indigo-700 hover:underline"
                  >
                    View all
                  </Link>
                </div>

                {data.projects.length === 0 && <p>No projects yet</p>}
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
                          <span>Brief v{p.latest_version}</span>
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
              </section>

              <div className="space-y-6">
                <section className="rounded-xl border border-slate-200 bg-white p-5">
                  <h2 className="text-sm font-bold text-slate-900">Common missing details</h2>
                  {topCategories.length === 0 ? (
                    <p className="mt-3 text-xs text-slate-500">
                      No unresolved categories across projects.
                    </p>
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
                  <h2 data-walk="activity" className="text-sm font-bold text-slate-900">
                    Recent activity
                  </h2>
                  {data.auditLogs.length === 0 ? (
                    <p className="mt-3 text-xs text-slate-500">No recorded events yet.</p>
                  ) : (
                    <ul className="mt-3 space-y-2.5">
                      {[...data.auditLogs]
                        .sort(
                          (a, b) =>
                            Number(b.project_id === recent && b.action === "quiz_completed") -
                            Number(a.project_id === recent && a.action === "quiz_completed"),
                        )
                        .slice(0, 6)
                        .map((a) => (
                          <li
                            key={a.id}
                            data-walk={a.id === recentQuiz?.id ? "recent" : undefined}
                            className="text-xs data-[walk=recent]:bg-indigo-50 data-[walk=recent]:p-3 rounded-lg"
                          >
                            <div className="font-medium text-slate-800">
                              {a.action === "quiz_completed"
                                ? "Quiz submitted · " +
                                  (data.projects.find((p) => p.id === a.project_id)?.name || a.detail)
                                : a.detail}
                            </div>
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
        ))}
    </AppShell>
  );
}
