"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FilePlus2, Search, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";

interface ProjectSummary {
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
  updated_at: string;
}

export default function ProjectsPage() {
  const searchParams = useSearchParams();
  const initialQ = searchParams.get("q") ?? "";
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [query, setQuery] = useState(initialQ);
  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");
  useEffect(() => setQuery(initialQ), [initialQ]);

  const load = async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/projects");
      if (!r.ok) throw Error();
      setError("");
      const d = (await r.json()) as { projects: ProjectSummary[] };
      setProjects(d.projects ?? []);
    } catch {
      setError("Could not load projects. Refresh to retry.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleDelete = async (id: string, name: string) => {
    if (
      !confirm(`Delete "${name}" and all versions, client links, and baselines? This cannot be undone.`)
    ) {
      return;
    }
    const r = await fetch(`/api/projects/${id}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) return setError("Could not delete this project. Please retry.");
    setError("");
    setProjects((prev) => prev.filter((p) => p.id !== id));
  };

  const filtered = projects.filter(
    (p) =>
      p.name.toLowerCase().includes(query.toLowerCase()) ||
      p.client_name.toLowerCase().includes(query.toLowerCase()) ||
      p.project_type.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <AppShell
      title="Projects"
      description="Open a workspace to see answers, progress and the brief."
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Projects" }]}
    >
      {error && (
        <p role="alert" className="mb-4 text-rose-800">
          {error}
        </p>
      )}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Filter projects" placeholder="Filter by project, client, or type..."
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm"
          />
        </div>
        <Link
          href="/analysis/new"
          className="inline-flex items-center gap-2 rounded-xl bg-[#095744] px-4 py-2 text-xs font-semibold text-white hover:bg-[#063e31]"
        >
          <FilePlus2 className="h-4 w-4" />
          New project
        </Link>
      </div>

      {loading ? (
        <div className="text-sm text-slate-500">Loading projects...</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm font-medium text-slate-800">No matching projects</p>
          <p className="mt-1 text-xs text-slate-500">
            Create a new analysis or clear the search filter.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p) => (
            <div
              key={p.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <Link
                    href={`/projects/${p.id}`}
                    className="text-base font-bold text-slate-900 hover:text-indigo-700"
                  >
                    {p.name}
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleDelete(p.id, p.name)}
                    aria-label={`Delete ${p.name}`}
                    className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {p.client_name || "No client"} · {p.project_type} · Brief v{p.latest_version}
                </div>

                <div className="mt-4 flex flex-wrap gap-1.5 text-[11px] font-medium">
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-emerald-900">
                    {p.confirmedCount} Confirmed
                  </span>
                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-900">
                    {p.unclearCount} Unclear
                  </span>
                  <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-slate-700">
                    {p.missingCount} Missing
                  </span>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                <span className="font-semibold text-slate-800">{p.readiness}% clear</span>
                <Link
                  data-open={p.id}
                  href={`/projects/${p.id}`}
                  className="font-semibold text-indigo-700 hover:underline"
                >
                  Open workspace →
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
