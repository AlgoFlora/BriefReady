"use client";
import { PhoneCard, useSharing } from "@/components/Sharing";
import { Score, StylePreview } from "@/components/StylePreview";
import { topicFor } from "@/lib/topics";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  HelpCircle,
  Link2,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { HighlightedSourcePane } from "@/components/HighlightedSourcePane";
import { StatusBadge } from "@/components/StatusBadge";
import {
  runLocalDeterministicReview,
  runLocalQuizStep,
  runLocalReplyLoop,
  runLocalScopeCheck,
} from "@/lib/pipeline/local-trial";
import { SAMPLE_REQUESTS } from "@/lib/samples";
import type { ClientAnswerInput, Item, ScopeCheckResult, Session, VersionSnapshot } from "@/lib/schema";

export default function QuickTrialPage() {
  const shareOrigin = useSharing();
  const [text, setText] = useState(SAMPLE_REQUESTS[0].text);
  const [session, setSession] = useState<Session | null>(null);
  const [selectedItem, setSelectedItem] = useState<Item | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Interactive Quiz state right inside Quiz sandbox (100% browser-local until shared!)
  const [quizResponses, setQuizResponses] = useState<ClientAnswerInput[]>([]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizChoice, setQuizChoice] = useState("");
  const [quizCustom, setQuizCustom] = useState("");
  const [branchBanner, setBranchBanner] = useState<string | null>(null);

  // Optional Shareable /c/[token] link generation when missing info exists
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);

  // Quick Reply & Tripwire
  const [replyText, setReplyText] = useState("");
  const [scopeMsg, setScopeMsg] = useState("");
  const [scopeRes, setScopeRes] = useState<ScopeCheckResult | null>(null);

  const latest = session?.versions[session.versions.length - 1] ?? null;
  const missingOrUnclearCount =
    latest?.items.filter(
      (i) => i.status === "missing" || i.status === "unclear" || i.status === "conflict",
    ).length ?? 0;

  const runQuickReview = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (text.trim().length < 15) {
      setError("Please provide at least 15 characters from the client request.");
      return;
    }
    if (text.trim().length > 10000) {
      setError("Request exceeds 10,000 characters.");
      return;
    }

    setShareUrl(null);
    setQuizResponses([]);
    setQuizIndex(0);
    setQuizChoice("");
    setQuizCustom("");
    setBranchBanner(null);

    const version = runLocalDeterministicReview(text.trim(), {
      role: "freelancer",
      projectType: "general",
      language: "auto",
    });

    setSession({
      id: `quick-${Date.now()}`,
      context: { role: "freelancer", projectType: "general", language: "auto" },
      versions: [version],
    });
    setSelectedItem(version.items[0] ?? null);
    setScopeRes(null);
  };

  const handleGenerateShareLink = async () => {
    if (
      !latest ||
      !confirm(
        "Save this request to this workspace to share a fresh quiz? Trial answers stay on this page.",
      )
    )
      return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/quiz-step", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "publish_quick_link",
          projectName: "Client Requirement Clarification",
          snapshot: session?.versions[0] ?? latest,
        }),
      });
      const json = (await res.json()) as { clientPath?: string; error?: string };
      if (res.ok && json.clientPath) {
        setShareUrl(`${shareOrigin}${json.clientPath}`);
      } else {
        setError(json.error ?? "Could not generate link.");
      }
    } catch {
      setError("Could not reach the server. Your practice quiz is still here.");
    } finally {
      setLoading(false);
    }
  };

  const submitInteractiveQuizAnswer = (
    value: string,
    confidence: ClientAnswerInput["answerConfidence"],
  ) => {
    if (!session || !latest) return;
    const currentQ = latest.questions[quizIndex];
    if (!currentQ) return;

    setBranchBanner(null);
    const prevCount = latest.questions.length;
    const nextResponses = [
      ...quizResponses.filter((r) => r.questionId !== currentQ.id),
      {
        questionId: currentQ.id,
        answerValue: value,
        answerConfidence: confidence,
      },
    ];

    const updatedSnap = runLocalQuizStep({
      snapshot: { ...session.versions[0], n: latest.n },
      context: session.context,
      responses: nextResponses,
    });

    setSession({ ...session, versions: [...session.versions, updatedSnap] });
    setQuizResponses(
      nextResponses.filter((a) => updatedSnap.questions.some((q) => q.id === a.questionId)),
    );
    setQuizChoice("");
    setQuizCustom("");

    if (updatedSnap.questions.length > prevCount) {
      setBranchBanner("Smart follow-up unlocked based on your answer!");
    } else if (updatedSnap.questions.length < prevCount) {
      setBranchBanner("Skipped unnecessary follow-up automatically!");
    }

    const nextUnanswered = updatedSnap.questions.findIndex(
      (q) => !nextResponses.some((r) => r.questionId === q.id),
    );
    setQuizIndex(nextUnanswered >= 0 ? nextUnanswered : updatedSnap.questions.length);
  };

  const handleQuickReply = () => {
    if (!session || replyText.trim().length < 5) return;
    const nextVersion: VersionSnapshot = runLocalReplyLoop(session, replyText.trim());

    setQuizIndex(0);
    setQuizResponses([]);
    setSession({ ...session, versions: [nextVersion] });
    setReplyText("");
  };

  const handleQuickScopeCheck = () => {
    if (!session || scopeMsg.trim().length < 5) return;
    setScopeRes(runLocalScopeCheck(session, scopeMsg.trim()));
  };

  const activeQuizQ = latest?.questions[quizIndex] ?? null;

  return (
    <AppShell
      title="Quiz sandbox"
      description="Practice in this tab. Only “Save and share quiz” sends your request to the server. Practice answers stay here."
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "Quiz sandbox" }]}
    >
      <div className="mb-4 flex flex-wrap gap-2">
        {SAMPLE_REQUESTS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => {
              setText(s.text);
              setSession(null);
              setShareUrl(null);
            }}
            className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:bg-slate-50"
          >
            <Sparkles className="h-3 w-3 text-indigo-600" />
            {s.label}
          </button>
        ))}
      </div>

      <form
        onSubmit={runQuickReview}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
      >
        <textarea
          aria-label="Client request"
          rows={3}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setSession(null);
            setShareUrl(null);
          }}
          placeholder="Paste a client request with missing or unclear details..."
          className="w-full rounded-xl border border-slate-300 p-3 text-sm"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <ShieldCheck className="h-4 w-4 text-emerald-700" />
            Practice answers are discarded when you leave this page.
          </span>
          <button
            type="submit"
            disabled={text.trim().length < 15}
            className="inline-flex items-center gap-2 rounded-xl bg-[#095744] px-4 py-2 text-xs font-semibold text-white hover:bg-[#063e31] disabled:opacity-50"
          >
            Run Quick Analysis
          </button>
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900"
        >
          {error}
        </div>
      )}

      {latest && (
        <div className="mt-6 space-y-6">
          {missingOrUnclearCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/80 p-4 text-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2 font-bold text-indigo-950">
                  <Link2 className="h-4 w-4 text-indigo-700" />
                  {missingOrUnclearCount} details need an answer
                </div>
                <p className="text-indigo-900">
                  Try a question below or share a fresh quiz with your client.
                </p>
                {shareUrl && <PhoneCard url={shareUrl} />}
                {shareUrl && (
                  <div className="mt-1 break-all rounded-lg bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-800 ring-1 ring-indigo-200">
                    {shareUrl}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!shareUrl ? (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleGenerateShareLink}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#095744] px-4 py-2 font-semibold text-white hover:bg-[#063e31]"
                  >
                    {loading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" />
                    )}
                    Save and share quiz
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(shareUrl).catch(() => {});
                        setLinkCopied(true);
                        setTimeout(() => setLinkCopied(false), 2000);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-indigo-300 bg-white px-3 py-2 font-semibold text-indigo-900"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {linkCopied ? "Copied!" : "Copy Link"}
                    </button>
                    <a
                      href={shareUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl bg-[#095744] px-4 py-2 font-semibold text-white hover:bg-[#063e31]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open Client Quiz
                    </a>
                  </>
                )}
              </div>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-[1.05fr_1.15fr]">
            {/* Left: Client quiz Playground */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wide text-indigo-700">
                    Interactive Adaptive Quiz
                  </span>
                  <h2 className="text-base font-bold text-slate-900">
                    Watch the Brief &amp; Readiness Update Live
                  </h2>
                </div>
                <span className="rounded-full bg-indigo-50 px-2.5 py-1 font-mono text-xs font-bold text-indigo-900">
                  {latest.readiness.weightedCoverage}% ready
                </span>
              </div>

              {branchBanner && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-xs font-semibold text-emerald-900">
                  <Sparkles className="h-4 w-4 shrink-0" />
                  <span>{branchBanner}</span>
                </div>
              )}

              {latest.quizScore && <Score score={latest.quizScore} />}
              {activeQuizQ ? (
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeQuizQ.id}
                    initial={{ opacity: 0, x: 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -12 }}
                    className="space-y-3"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>
                        Question {quizIndex + 1} of {latest.questions.length}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                        {activeQuizQ.priority}
                      </span>
                    </div>

                    <div className="text-base font-bold text-slate-900">{activeQuizQ.text}</div>
                    <p className="flex items-start gap-1.5 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600">
                      <HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-700" />
                      <span>{activeQuizQ.reason}</span>
                    </p>

                    <div className="space-y-2">
                      {(activeQuizQ.quickOptions ?? []).map((opt) => {
                        const active = quizChoice === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => {
                              setQuizChoice(opt);
                              setQuizCustom("");
                            }}
                            className={`flex w-full items-center justify-between rounded-xl border p-3 text-left text-xs font-medium transition-all ${
                              active
                                ? "border-[#095744] bg-indigo-50 text-[#095744] ring-1 ring-[#095744]"
                                : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
                            }`}
                          >
                            <span>
                              <StylePreview name="Your project" option={opt} topic={topicFor(text)} />
                              {opt}
                            </span>
                            {active && <Check className="h-4 w-4" />}
                          </button>
                        );
                      })}
                      <input
                        type="text"
                        value={quizCustom}
                        onChange={(e) => {
                          setQuizCustom(e.target.value);
                          if (e.target.value) setQuizChoice("");
                        }}
                        placeholder="Or type a custom answer..."
                        className="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={quizIndex === 0}
                          onClick={() => {
                            setQuizIndex((i) => Math.max(0, i - 1));
                            setQuizChoice("");
                            setQuizCustom("");
                          }}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-40"
                        >
                          Back
                        </button>
                        <button
                          type="button"
                          onClick={() => submitInteractiveQuizAnswer("Not sure", "not_sure")}
                          className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900"
                        >
                          Not sure
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={!quizChoice && !quizCustom.trim()}
                        onClick={() =>
                          submitInteractiveQuizAnswer(quizCustom.trim() || quizChoice, "definite")
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#095744] px-4 py-2 text-xs font-semibold text-white hover:bg-[#063e31] disabled:opacity-40"
                      >
                        Answer &amp; Adapt
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </motion.div>
                </AnimatePresence>
              ) : (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs space-y-2">
                  <div className="flex items-center gap-2 font-bold text-emerald-950">
                    <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                    All active quiz questions answered!
                  </div>
                  <p className="text-emerald-900">
                    Readiness reached <strong>{latest.readiness.weightedCoverage}%</strong>. Review the
                    updated evidence and brief on the right, or click Edit Answers to test a different
                    branch.
                  </p>
                  <button
                    type="button"
                    onClick={() => setQuizIndex(0)}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 font-semibold text-emerald-900"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Edit Answers
                  </button>
                </div>
              )}
            </section>

            {/* Right: Live Evidence + Updated Brief + Quick Reply Loop */}
            <div className="space-y-4">
              <HighlightedSourcePane
                text={latest.requestText}
                items={latest.items}
                selectedItem={selectedItem}
                onSelectItem={setSelectedItem}
              />

              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900">
                    Verified Items ({latest.items.length}) · Brief v{latest.n}
                  </h2>
                  <span className="text-xs font-semibold text-indigo-900">
                    {latest.readiness.reworkRisk} Risk
                  </span>
                </div>
                <ul className="max-h-64 space-y-2 overflow-y-auto">
                  {latest.items.map((it) => (
                    <li
                      key={it.id}
                      className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-bold text-slate-500">{it.id}</span>
                        <StatusBadge status={it.status} reason={it.reason} showWhyButton />
                      </div>
                      <p className="mt-1 font-medium text-slate-900">{it.statement}</p>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                  <div className="text-xs font-bold text-slate-900">Quick Reply Loop</div>
                  <textarea
                    rows={2}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Paste a client reply..."
                    className="w-full rounded-lg border border-slate-300 p-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleQuickReply}
                    disabled={replyText.trim().length < 5}
                    className="rounded-lg bg-[#095744] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Apply Reply
                  </button>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                  <div className="text-xs font-bold text-slate-900">Scope-Creep Tripwire</div>
                  <input
                    type="text"
                    value={scopeMsg}
                    onChange={(e) => setScopeMsg(e.target.value)}
                    placeholder="e.g. Also add a mobile app"
                    className="h-9 w-full rounded-lg border border-slate-300 px-2.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleQuickScopeCheck}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    Check Scope
                  </button>
                  {scopeRes && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs">
                      <strong>{scopeRes.verdict}:</strong> {scopeRes.reason}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
