"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/components/http";

export default function SettingsPage() {
  const [name, setName] = useState("");
  const [provider, setProvider] = useState("");
  const [hosted, setHosted] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api("settings")
      .then((data) => {
        setName(data.name);
        setProvider(data.engine.provider);
        setHosted(data.engine.llmConfigured);
      })
      .catch(() => setMessage("Could not load settings. Refresh to retry."));
  }, []);

  async function update(method: "PUT" | "DELETE") {
    if (
      method === "DELETE" &&
      !confirm("Permanently delete all projects, quiz links and activity in this workspace?")
    )
      return;
    setBusy(true);
    try {
      const result = await api("settings", method === "PUT" ? { name } : undefined, method);
      if (result.name) setName(result.name);
      setMessage(method === "PUT" ? "Settings saved." : "Projects and activity cleared.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update workspace.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell
      title="Settings"
      description="This workspace is linked to a cookie in this browser. Clearing cookies or changing browsers will disconnect you from saved projects."
    >
      <div className="max-w-2xl divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white px-6 text-sm leading-6">
        <form
          className="py-6"
          onSubmit={(event) => {
            event.preventDefault();
            void update("PUT");
          }}
        >
          <label className="block font-semibold" htmlFor="workspace">
            Workspace name
          </label>
          <p className="mb-3 text-slate-600">Shown on your comments and scope decisions.</p>
          <div className="flex gap-3">
            <input
              id="workspace"
              required
              maxLength={80}
              disabled={busy || !provider}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3"
            />
            <button
              disabled={busy || !name.trim()}
              className="rounded-lg bg-[#095744] px-5 py-2 font-semibold text-white disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </form>
        <section className="py-6">
          <h2 className="font-semibold">Analysis engine</h2>
          <p className="text-slate-600">{provider || "Checking configuration…"}</p>
          {provider && (
            <p className="mt-2 text-slate-600">
              {hosted
                ? "A server API key is configured. Masked requests, replies and text extracted from uploads may be sent for requirement extraction, conflict checks and clarification. Masking can miss personal details."
                : "No hosted AI key is configured. BriefReady uses local rules and any installed models. You can create projects, share quizzes and export briefs without a key."}
            </p>
          )}
          <p className="mt-2 text-slate-600">
            The server stores the original request. Review sensitive details before saving or sharing a quiz.
          </p>
        </section>
        <section className="py-6">
          <h2 className="font-semibold">Clear workspace</h2>
          <p className="mb-3 text-slate-600">
            Deletes all projects, responses, links and activity. Download any briefs you need first.
          </p>
          <button
            disabled={busy || !provider}
            onClick={() => void update("DELETE")}
            className="rounded-lg border border-rose-300 px-4 py-2 font-semibold text-rose-800"
          >
            Delete all projects
          </button>
        </section>
      </div>
      <p role="status" className="mt-4 font-medium">
        {message}
      </p>
    </AppShell>
  );
}
