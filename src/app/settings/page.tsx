"use client";

import { useEffect, useState } from "react";
import { Save, ShieldCheck, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";

export default function SettingsPage() {
  const [name, setName] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [retentionDays, setRetentionDays] = useState(90);
  const [defaultHourlyRate, setDefaultHourlyRate] = useState(60);
  const [defaultTeamSize, setDefaultTeamSize] = useState(1);
  const [defaultHoursPerDay, setDefaultHoursPerDay] = useState(6);
  const [defaultComplexity, setDefaultComplexity] = useState<"low" | "medium" | "high">("medium");
  const [audioConsent, setAudioConsent] = useState(false);
  const [engineInfo, setEngineInfo] = useState<{ llmConfigured: boolean; provider: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/settings")
      .then(async (r) => {
        if (!r.ok) return;
        const d = (await r.json()) as {
          user: { name: string };
          workspace: {
            name: string;
            retention_days: number;
            default_hourly_rate: number;
            default_team_size: number;
            default_hours_per_day: number;
            default_complexity: "low" | "medium" | "high";
            audio_video_consent_default: number;
          };
          engine: { llmConfigured: boolean; provider: string };
        };
        setName(d.user.name);
        if (d.workspace) {
          setWorkspaceName(d.workspace.name);
          setRetentionDays(d.workspace.retention_days);
          setDefaultHourlyRate(d.workspace.default_hourly_rate);
          setDefaultTeamSize(d.workspace.default_team_size);
          setDefaultHoursPerDay(d.workspace.default_hours_per_day);
          setDefaultComplexity(d.workspace.default_complexity);
          setAudioConsent(Boolean(d.workspace.audio_video_consent_default));
        }
        setEngineInfo(d.engine);
      })
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          workspaceName,
          retentionDays,
          defaultHourlyRate,
          defaultTeamSize,
          defaultHoursPerDay,
          defaultComplexity,
          audioVideoConsentDefault: audioConsent,
        }),
      });
      if (res.ok) setMsg("Settings saved.");
    } finally {
      setSaving(false);
    }
  };

  const handleClearWorkspace = async () => {
    if (!confirm("Delete ALL projects, links, and notifications in this workspace? This cannot be undone.")) {
      return;
    }
    const res = await fetch("/api/settings", { method: "DELETE" });
    if (res.ok) setMsg("Workspace projects cleared.");
  };

  return (
    <AppShell
      requireAuth
      title="Settings, Privacy & Retention"
      description="Configure workspace defaults, AI engine honesty, consent policies, and data deletion."
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Settings" }]}
    >
      {msg && (
        <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
          {msg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <form onSubmit={handleSave} className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Workspace &amp; Estimation Defaults</h2>
          <div className="grid gap-4 sm:grid-cols-2 text-xs">
            <label className="block font-semibold text-slate-700">
              Owner Name
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm font-normal"
              />
            </label>
            <label className="block font-semibold text-slate-700">
              Workspace Name
              <input
                type="text"
                required
                value={workspaceName}
                onChange={(e) => setWorkspaceName(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm font-normal"
              />
            </label>
            <label className="block font-semibold text-slate-700">
              Data Retention (days)
              <input
                type="number"
                min={7}
                max={365}
                value={retentionDays}
                onChange={(e) => setRetentionDays(Number(e.target.value) || 90)}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm font-normal"
              />
            </label>
            <label className="block font-semibold text-slate-700">
              Default Hourly Rate ($)
              <input
                type="number"
                value={defaultHourlyRate}
                onChange={(e) => setDefaultHourlyRate(Number(e.target.value) || 0)}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm font-normal"
              />
            </label>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={audioConsent}
              onChange={(e) => setAudioConsent(e.target.checked)}
              className="rounded border-slate-300"
            />
            Require explicit client consent confirmation before audio/video processing
          </label>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-[#1e3a5f] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162d4b]"
          >
            <Save className="h-3.5 w-3.5" />
            Save Settings
          </button>
        </form>

        <div className="space-y-4">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs text-xs space-y-2">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-emerald-700" />
              AI &amp; Privacy Transparency
            </div>
            <p className="text-slate-700">
              Active Engine: <strong>{engineInfo?.provider ?? "Checking..."}</strong>
            </p>
            <p className="text-slate-600 leading-relaxed">
              BriefReady masks emails, phones, URLs, and explicit names before any optional LLM call. We do not claim end-to-end encryption or external provider zero-retention unless configured on your own infrastructure.
            </p>
          </section>

          <section className="rounded-xl border border-rose-200 bg-rose-50/50 p-5 text-xs space-y-3">
            <div className="font-bold text-rose-950">Danger Zone</div>
            <p className="text-rose-900">
              Permanently delete all projects, client links, and scope baselines in your workspace.
            </p>
            <button
              type="button"
              onClick={handleClearWorkspace}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-2 font-semibold text-rose-800 hover:bg-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear All Workspace Data
            </button>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
