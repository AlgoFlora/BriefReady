"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ClipboardPaste,
  Eraser,
  Eye,
  Loader2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { SAMPLE_REQUESTS } from "@/lib/samples";
import type { PrivacySummary } from "@/lib/schema";

interface PrivacyPreviewPayload {
  privacy: PrivacySummary;
  spanCount: number;
  llmConfigured: boolean;
  provider: string;
  payloadNote: string;
}

export default function NewAnalysisPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sampleId = searchParams.get("sample");

  const [name, setName] = useState("");
  const [clientName, setClientName] = useState("");
  const [projectType, setProjectType] = useState("website");
  const [language, setLanguage] = useState("auto");
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<PrivacyPreviewPayload | null>(null);
  const [progressStage, setProgressStage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!sampleId) return;
    const found = SAMPLE_REQUESTS.find((s) => s.id === sampleId);
    if (found) {
      setName(found.projectName);
      setProjectType(found.projectType);
      setPreview(null);
      setText(found.text);
    }
  }, [sampleId]);

  const charCount = text.trim().length;
  const softWarn = charCount > 6000;
  const tooLong = charCount > 10000;
  const tooShort = charCount > 0 && charCount < 15;

  const loadSample = (id: string) => {
    const s = SAMPLE_REQUESTS.find((x) => x.id === id);
    if (!s) return;
    setName(s.projectName);
    setProjectType(s.projectType);
    setText(s.text);
    setPreview(null);
    setError(null);
  };

  const handlePasteClipboard = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) {
        setText(clip);
        setPreview(null);
      }
    } catch {
      setError("Clipboard permission blocked by browser—paste manually into the text box.");
    }
  };

  const handleClear = () => {
    if (text.trim() && !confirm("Clear the current client input text?")) return;
    setText("");
    setPreview(null);
    setError(null);
  };

  const handlePreviewShield = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError("Enter at least two characters for the project name.");
      return;
    }
    if (charCount < 15) {
      setError("Please provide at least 15 characters of client input.");
      return;
    }
    if (tooLong) {
      setError("Text exceeds the 10,000-character limit.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/privacy-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text.trim() }),
      });
      const json = (await res.json()) as PrivacyPreviewPayload & { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Privacy preview failed.");
        return;
      }
      setPreview(json);
      requestAnimationFrame(()=>document.getElementById("privacy-review")?.scrollIntoView({block:"nearest"}));
    } catch {
      setError("Privacy check failed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmAnalyze = async () => {
    setLoading(true);
    setError(null);
    setProgressStage("Checking the request…");
    try {
      const res = await fetch("/api/projects?stream=1", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          name: name.trim(),
          clientName: clientName.trim(),
          projectType,
          language,
          text: text.trim(),
        }),
      });

      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error ?? "Failed to create analysis.");
      }

      const contentType = res.headers.get("content-type") ?? "";
      let createdProjectId: string | null = null;

      if (contentType.includes("text/event-stream") && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split("\n\n");
          buffer = blocks.pop() ?? "";
          for (const block of blocks) {
            let evtName = "message";
            let dataStr = "";
            for (const line of block.split("\n")) {
              if (line.startsWith("event:")) evtName = line.slice(6).trim();
              if (line.startsWith("data:")) dataStr += line.slice(5).trim();
            }
            if (!dataStr) continue;
            const payload = JSON.parse(dataStr) as {
              label?: string;
              project?: { id: string };
              error?: string;
            };
            if (evtName === "progress" && payload.label) {
              setProgressStage(payload.label);
            } else if (evtName === "result" && payload.project) {
              createdProjectId = payload.project.id;
            } else if (evtName === "error") {
              throw new Error(payload.error ?? "Analysis error.");
            }
          }
        }
      } else {
        const json = (await res.json()) as { project?: { id: string } };
        createdProjectId = json.project?.id ?? null;
      }

      if (!createdProjectId) {
        throw new Error("Project was not created.");
      }
      router.push(`/projects/${createdProjectId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed.");
      setProgressStage(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppShell
      title="New project"
      description="Start with the client’s own words. Review sensitive details before saving."
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "New project" }]}
    >
      <div data-walk="samples" className="mb-5 flex w-fit max-w-full flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-slate-600">Use an example</span>
        {SAMPLE_REQUESTS.filter((s) => ["bakery-worked", "clinic"].includes(s.id)).map((s) => (
          <button
            key={s.id}
            disabled={loading}
            type="button"
            onClick={() => loadSample(s.id)}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:border-indigo-400 hover:text-indigo-900"
          >
            <Sparkles className="h-3 w-3 text-indigo-600" />
            {s.label}
          </button>
        ))}
      </div>

      {error && (
        <div
          role="alert"
          className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
        >
          {error}
        </div>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <form
          onSubmit={handlePreviewShield}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
        >
          <h2 className="text-sm font-bold"><span className="mr-2 inline-grid size-7 place-items-center rounded-full bg-indigo-50 text-indigo-800">1</span>Client request</h2>
          <fieldset disabled={loading} className="min-w-0 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-700">
                Project name *
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  data-walk="name"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setPreview(null);
                  }}
                  placeholder="e.g. Artisan Bakery Website"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Client name (optional)
                <input
                  type="text"
                  maxLength={120}
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="e.g. Maya Patel"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-normal"
                />
              </label>
            </div>

            <details className="rounded-lg bg-slate-50 px-4 py-3">
              <summary className="text-sm font-semibold">Project type and language <span className="ml-1 text-xs font-medium text-slate-600"> · {projectType.replaceAll("_"," ")} · {language==="auto"?"Auto-detect":language}</span></summary>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-700">
                Project Type
                <select
                  value={projectType}
                  onChange={(e) => setProjectType(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal"
                >
                  <option value="website">Website</option>
                  <option value="mobile_app">Mobile App</option>
                  <option value="ui_ux">UI / UX Design</option>
                  <option value="ecommerce">E-Commerce</option>
                  <option value="marketing">Marketing</option>
                  <option value="custom_software">Custom Software</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Language
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal"
                >
                  <option value="auto">Auto-detect (English / Hinglish)</option>
                  <option value="english">English</option>
                  <option value="hinglish">Hinglish</option>
                </select>
              </label>
            </div></details>

            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="client-input-text" className="text-xs font-semibold text-slate-700">
                  Client message *
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePasteClipboard}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <ClipboardPaste className="h-3 w-3" />
                    Paste
                  </button>
                  <button
                    type="button"
                    onClick={handleClear}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Eraser className="h-3 w-3" />
                    Clear
                  </button>
                </div>
              </div>
              <label className="mb-3 block text-xs font-semibold text-indigo-800">
                Upload a .txt file
                <input
                  type="file"
                  accept=".txt,text/plain"
                  className="block w-full mt-1 file:rounded-lg file:px-3 file:py-2 file:bg-indigo-50 file:mr-2"
                  onChange={async (e) => {
                    const file = e.currentTarget.files?.[0];
                    e.currentTarget.value = "";
                    if (!file) return;
                    try {
                      if (!/\.txt$/i.test(file.name) || file.size > 50000) throw Error();
                      const value = await file.text();
                      if (!value.trim() || value.includes("\0")) throw Error();
                      if (value.length > 10000) {
                        setError("Choose a file with up to 10,000 characters.");
                        return;
                      }
                      setText((old) => (old.trim() ? old + "\n" + value : value));
                      setName((old) =>
                        old.trim() ? old : file.name.slice(0, -4).slice(0, 120).padEnd(2, "1"),
                      );
                      setPreview(null);
                      setError(null);
                    } catch {
                      setError("Choose a non-empty .txt file with up to 10,000 characters.");
                    }
                  }}
                />
              </label>
              <textarea
                id="client-input-text"
                rows={6}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setPreview(null);
                }}
                placeholder="Paste WhatsApp messages, emails, or call notes here. You can add supporting files in the project workspace."
                className="w-full rounded-xl border border-slate-300 p-3 text-sm leading-relaxed"
              />
              <div className="mt-1.5 flex flex-wrap items-center justify-between text-xs">
                <span
                  className={
                    tooLong
                      ? "font-semibold text-rose-700"
                      : softWarn
                        ? "font-semibold text-amber-700"
                        : tooShort
                          ? "text-amber-700"
                          : "text-slate-500"
                  }
                >
                  {charCount} / 10,000 characters
                  {tooShort && " (minimum 15 characters)"}
                  {softWarn && !tooLong && " (long input—consider splitting phases)"}
                  {tooLong && " (exceeds 10,000 limit)"}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <button
                type="submit"
                data-walk="privacy"
                disabled={loading || name.trim().length < 2 || charCount < 15 || tooLong}
                className="inline-flex items-center gap-2 rounded-xl bg-[#095744] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#063e31] disabled:opacity-50"
              >
                {loading && !progressStage ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
                Check privacy
              </button>
            </div>
          </fieldset>
        </form>

        <aside id="privacy-review" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-5 shadow-xs" aria-live="polite">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ShieldCheck className="h-4 w-4 text-emerald-700" />
            Privacy check
          </div>

          {!preview ? (
            <div className="mt-3 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-xs leading-relaxed text-slate-600">
              <p className="text-sm font-semibold text-slate-800">What happens next?</p>
              <ol className="mt-3 space-y-3"><li>Check the preview for names, emails and phone numbers.</li><li>Save the request to create a brief and a quiz.</li><li>Review the questions before sharing the link.</li></ol>
            </div>
          ) : (
            <div className="mt-4 space-y-3 text-xs">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="font-semibold text-slate-900">Engine: {preview.provider}</div>
                <p className="mt-1 text-slate-600">{preview.payloadNote}</p>
              </div>

              <div className="flex flex-wrap gap-2">
                <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 font-medium text-slate-800">
                  Language: {preview.privacy.language}
                </span>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-medium text-emerald-900">
                  {preview.privacy.maskedCount} personal details hidden
                </span>
                <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 font-medium text-slate-800">
                  {preview.spanCount} text sections
                </span>
              </div>

              {preview.privacy.tokens.length > 0 && (
                <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                  <div className="font-semibold text-slate-800">Hidden details</div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {preview.privacy.tokens.map((t) => (
                      <span
                        key={t.token}
                        className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-800"
                      >
                        {t.token} ({t.kind})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {preview.privacy.injectionFlagged && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-900">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-4 w-4" />
                    Check this message
                  </div>
                  <p className="mt-1">
                    We found instructions that may change the analysis. We won’t confirm those lines
                    automatically.
                  </p>
                </div>
              )}

              {preview.privacy.nonRequestWarning && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  {preview.privacy.nonRequestWarning}
                </div>
              )}

              <div>
                <div className="mb-1 font-semibold text-slate-800">
                  Message after hiding personal details
                </div>
                <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] text-slate-700">
                  {preview.privacy.maskedText}
                </pre>
              </div>

              {progressStage && (
                <div className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-indigo-950 font-medium">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{progressStage}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  disabled={loading}
                  className="rounded-lg border border-slate-200 px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-walk="create"
                  onClick={handleConfirmAnalyze}
                  disabled={loading}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#095744] px-4 py-2 font-semibold text-white hover:bg-[#063e31] disabled:opacity-60"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Create project
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>
    </AppShell>
  );
}
