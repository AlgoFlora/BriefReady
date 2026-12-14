"use client";

import { Brand } from "@/components/Brand";
import { use, useEffect, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Clock,
  HelpCircle,
  Lock,
  MessageSquarePlus,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { StylePreview, Score } from "@/components/StylePreview";
import { styles } from "@/lib/topics";
import { api } from "@/components/http";
import { editableValues, quizDraft } from "@/lib/quizDraft";
import type { ClientAnswerInput } from "@/lib/schema";

interface ClientQ {
  id: string;
  text: string;
  options: string[];
  type: string;
  importance?: "blocking" | "important" | "nice";
  mandatory: boolean;
  whyWeAsk: string;
  answerStatus: string;
  followUpForQuestionId?: string | null;
}

interface QuizPayload {
  topic: string;
  score: { start: number; ready: number; clear: number; total: number };
  amendment?: {
    active: boolean;
    text: string;
    status: string;
    scope: string[];
  };
  revision: number;
  projectName: string;
  clientName?: string;
  questions: ClientQ[];
  responses: ClientAnswerInput[];
  sessionStatus: string;
  estimatedMinutes: number;
  confirmedSummary: Array<{ id?: string; category?: string; statement: string; fromYourWords?: string }>;
  pendingSummary: Array<{ id?: string; category?: string; statement: string }>;
  stoppingConditionMet?: boolean;
  stoppingReason?: string;
  approvedBaseline?: {
    versionNumber: number;
    createdAt: string;
  } | null;
}

export default function ClientQuizPage({ params }: { params: Promise<{ token: string }> }) {
  const token = use(params).token;
  return (
    <MotionConfig reducedMotion="user">
      <ClientQuiz key={token} path={"client/" + encodeURIComponent(token)} />
    </MotionConfig>
  );
}

function ClientQuiz({ path }: { path: string }) {
  const [attempt, retry] = useState(0);
  const [d, setData] = useState<QuizPayload>();
  const [index, setIndex] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [reviewed, tick] = useState<string[]>([]);
  const [showLiveScope, setShowLiveScope] = useState(false);
  const [name, setName] = useState("");

  useEffect(() => {
    let active = true;
    api(path)
      .then((res: QuizPayload) => {
        if (!active) return;
        setData(res);
        if (res.clientName) setName(res.clientName);
        if (res.sessionStatus === "completed") {
          setIndex(res.questions.length);
        }
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [path, attempt]);

  async function send(payload: Record<string, unknown>, exitAfterSave = false) {
    setBusy(true);
    setError("");
    setNotice(null);
    const prevCount = d?.questions?.length ?? 0;

    try {
      const next = (await api(path, payload)) as QuizPayload;
      if (payload.action === "answer") {
        setData(next);
        if (exitAfterSave) {
          setNotice("Answer saved. Reopen this link before it expires to continue.");
          setIndex(-1);
          return;
        }
        const newCount = next.questions.length;
        if (newCount > prevCount) {
          setNotice("One more question based on your choice.");
        } else if (newCount < prevCount) {
          setNotice("Unneeded follow-up skipped automatically based on your choice.");
        }

        // Step sequentially if user is navigating/editing, or advance to next unanswered
        const curIdx = Number(payload.currentIndex ?? index + 1);
        const nextUnanswered = next.questions.findIndex(
          (x) => !next.responses.some((r) => r.questionId === x.id),
        );
        if (curIdx < next.questions.length && next.questions[curIdx]?.followUpForQuestionId) {
          setIndex(curIdx);
        } else if (nextUnanswered >= 0 && curIdx >= next.questions.length) {
          setIndex(nextUnanswered);
        } else {
          setIndex(Math.min(curIdx, next.questions.length));
        }
      } else if (payload.action === "save_progress") {
        setNotice("Progress saved. Reopen this link before it expires to continue.");
        setIndex(-1);
      } else {
        // The write succeeded. Retrying a failed refresh must never repeat a decision.
        setData(undefined);
        setNotice(payload.action === "complete" ? "Answers submitted." : "Decision recorded.");
        retry((n) => n + 1);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const [owner, setOwner] = useState("");
  useEffect(() => {
    // A return shortcut is optional, including in storage-restricted browsers.
    try {
      const saved = JSON.parse(sessionStorage.getItem("ownerQuiz") || "null");
      if (saved?.path === location.pathname && typeof saved.id === "string") setOwner(saved.id);
    } catch {
      setOwner("");
    }
  }, [path]);
  const q = d?.questions?.[index];
  const done = d?.sessionStatus === "approved";
  const submitted = d?.sessionStatus === "completed";
  const totalQ = d?.questions?.length ?? 0;
  const answeredCount = d?.responses?.length ?? 0;
  const progressPct = totalQ === 0 ? 100 : Math.min(100, Math.round((answeredCount / totalQ) * 100));

  return (
    <div className="client-quiz min-h-screen px-4 py-6 sm:py-10">
      <main className="mx-auto max-w-xl">
        {/* Top bar */}
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <Brand />
          {d && (
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 shadow-2xs">
                {d.projectName}
              </span>
            </div>
          )}
        </header>

        {d?.score && <Score score={d.score} />}
        {d && !d.amendment && !done && index >= 0 && (
          <div className="mb-4 rounded-xl border border-emerald-200 bg-white p-3 shadow-2xs">
            <button
              type="button"
              aria-expanded={showLiveScope}
              data-walk={showLiveScope ? "live" : "preview"}
              onClick={() => setShowLiveScope((v) => !v)}
              className="flex w-full items-center justify-between text-xs font-semibold text-emerald-950"
            >
              <span className="flex items-center gap-2">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                {d.confirmedSummary.length} details confirmed
              </span>
              <span className="text-indigo-700 underline">{showLiveScope ? "Hide" : "Preview"}</span>
            </button>
            {showLiveScope && (
              <div className="mt-2.5 border-t border-emerald-100 pt-2.5 text-xs text-slate-700">
                <details className="mb-3 rounded-lg bg-slate-50 p-3">
                  <summary className="cursor-pointer font-medium">
                    Still to decide · {d.pendingSummary.length}
                  </summary>
                  {d.pendingSummary.map((x, i) => (
                    <p key={i} className="mt-2">
                      {x.statement}
                    </p>
                  ))}
                </details>
                {d.confirmedSummary.length === 0 ? (
                  <p className="text-slate-500">
                    Answer the first question to lock items into your brief.
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {d.confirmedSummary.map((item, i) => (
                      <li key={item.id ?? i} className="flex items-start gap-1.5">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        <span>
                          {item.statement}
                          {item.fromYourWords && styles.includes(item.fromYourWords) && (
                            <span className="block w-28">
                              <StylePreview
                                topic={d.topic}
                                name={d.projectName}
                                option={item.fromYourWords}
                              />
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}

        {notice && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            role="status"
            className="mb-4 flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-semibold text-indigo-950"
          >
            <Sparkles className="h-4 w-4 shrink-0 text-indigo-700" />
            <span>{notice}</span>
          </motion.div>
        )}

        <fieldset
          disabled={busy}
          aria-busy={busy}
          className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-8"
        >
          {!d ? (
            !error && (
              <div role="status" className="py-8 text-center text-sm text-slate-500">
                Opening your interactive project guide...
              </div>
            )
          ) : d.amendment ? (
            <div className="space-y-4">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">
                Scope Change Review
              </div>
              <h1 className="text-2xl font-bold text-slate-900">Review scope change</h1>
              <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">
                {d.amendment.text}
              </p>
              {d.amendment.active ? (
                <>
                  <details className="rounded-xl border border-slate-200 p-3 text-xs">
                    <summary className="cursor-pointer font-semibold text-slate-800">
                      Current agreed scope ({d.amendment.scope.length} items)
                    </summary>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-600">
                      {d.amendment.scope.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </details>
                  <p className="text-xs text-slate-600">
                    Approval adds this amendment to the current agreement. Confirm pricing and dates with
                    the project owner before approving.
                  </p>
                  <input
                    maxLength={80}
                    placeholder="Your full name"
                    aria-label="Your full name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="h-11 w-full rounded-xl border border-slate-300 px-3.5 text-sm"
                  />
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      disabled={!name.trim()}
                      onClick={() =>
                        confirm("Record your decision?") && send({ action: "decide", accept: true, name })
                      }
                      className="flex-1 rounded-xl bg-[#095744] py-3 text-xs font-semibold text-white hover:bg-[#063e31] disabled:opacity-40"
                    >
                      Approve change
                    </button>
                    <button
                      type="button"
                      disabled={!name.trim()}
                      onClick={() =>
                        confirm("Record your decision?") &&
                        send({ action: "decide", accept: false, name })
                      }
                      className="flex-1 rounded-xl border border-rose-300 bg-rose-50 py-3 text-xs font-semibold text-rose-900 hover:bg-rose-100 disabled:opacity-40"
                    >
                      Reject change
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-sm font-medium text-slate-700">Review closed · {d.amendment.status}</p>
              )}
            </div>
          ) : done ? (
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              className="py-4 text-center"
            >
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
              <h1 className="mt-3 text-2xl font-bold text-slate-900">Scope approved</h1>
              <p className="mt-2 text-sm text-slate-600">Thank you. We saved the plan you approved.</p>
              {d.confirmedSummary.length > 0 && (
                <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-left text-xs">
                  <div className="font-bold text-emerald-950">
                    Approved details ({d.confirmedSummary.length})
                  </div>
                  <ul className="mt-2 space-y-1 text-emerald-900">
                    {d.confirmedSummary.map((item, i) => (
                      <li key={i}>✓ {item.statement}</li>
                    ))}
                  </ul>
                </div>
              )}
            </motion.div>
          ) : index < 0 ? (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-900">
                  <Clock className="h-3.5 w-3.5" />
                  About {d.estimatedMinutes} min · {totalQ} focused questions
                </span>
              </div>

              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                  Let&apos;s get the details right.
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Your answers help us plan <strong>{d.projectName}</strong>. We save each answer. Come
                  back with this link any time before it expires.
                </p>
              </div>

              {d.confirmedSummary.length > 0 && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs">
                  <div className="font-bold text-emerald-950">Already clear from your message:</div>
                  <ul className="mt-2 space-y-1 text-emerald-900">
                    {d.confirmedSummary.slice(0, 4).map((x, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                        <span>{x.statement}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  const i = d.questions.findIndex((x) => !d.responses.some((a) => a.questionId === x.id));
                  setIndex(i < 0 ? d.questions.length : i);
                }}
                data-walk="start"
                className="primary flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#095744] text-sm font-semibold text-white shadow-sm hover:bg-[#063e31]"
              >
                {answeredCount > 0 ? "Continue" : "Let’s start"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </motion.div>
          ) : q ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-medium text-slate-600">
                  <span>
                    Question {index + 1} of {totalQ} · {answeredCount} saved
                  </span>
                </div>
                <progress
                  aria-label="Answers saved"
                  max={totalQ}
                  value={answeredCount}
                  className="sr-only"
                />
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <motion.div
                    className="h-full rounded-full bg-[#095744]"
                    initial={false}
                    animate={{ width: `${progressPct}%` }}
                    transition={{ duration: 0.25 }}
                  />
                </div>
              </div>

              <AnimatePresence mode="wait">
                <motion.div
                  key={q.id}
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -16 }}
                  transition={{ duration: 0.18 }}
                >
                  <div data-walk="answer">
                    <AnswerCard
                      q={q}
                      topic={d.topic}
                      projectName={d.projectName}
                      previous={d.responses.find((r) => r.questionId === q.id)}
                      pause={() => send({ action: "save_progress", currentIndex: index })}
                      submit={(answer, exit) =>
                        send({ action: "answer", answer, currentIndex: index + 1 }, exit)
                      }
                    />
                  </div>
                </motion.div>
              </AnimatePresence>

              <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setIndex(index - 1)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back
                </button>
                <span className="text-[11px] text-slate-400">
                  You can edit any answer before final approval
                </span>
              </div>
            </div>
          ) : (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-5"
            >
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Review your answers</h1>
                <p className="mt-1 text-xs text-slate-600">Tap a question to change your answer.</p>
              </div>

              <div className="space-y-2">
                {d.questions.map((x, i) => {
                  const ans = d.responses.find((a) => a.questionId === x.id);
                  const ansLabel = ans
                    ? Array.isArray(ans.answerValue)
                      ? ans.answerValue.join(", ")
                      : ans.answerValue
                    : "Not answered yet";
                  return (
                    <button
                      type="button"
                      className="option flex w-full items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-left text-xs hover:border-indigo-300 hover:bg-indigo-50/40"
                      key={x.id}
                      onClick={() => setIndex(i)}
                    >
                      <div>
                        <div className="font-semibold text-slate-900">{x.text}</div>
                        <div className="mt-1 text-slate-600">
                          Answer: <strong className="text-slate-900">{ansLabel}</strong>
                          {x.answerStatus !== "resolved" && (
                            <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                              Needs detail
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-indigo-700">
                        <RotateCcw className="h-3 w-3" />
                        Edit
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                <h2 className="text-xs font-bold uppercase tracking-wide text-emerald-900">
                  Your checklist ·{" "}
                  {d.confirmedSummary.filter((x) => reviewed.includes(x.statement)).length} of{" "}
                  {d.confirmedSummary.length} reviewed
                </h2>
                <p className="mt-2 text-xs">
                  Tick each detail as you read it. This is optional. Approval is a separate step.
                </p>
                <div className="mt-2 space-y-1.5 text-xs text-emerald-950">
                  {d.confirmedSummary.map((x, i) => (
                    <label
                      key={x.statement + i}
                      className="flex items-start gap-2 rounded-lg bg-white/70 p-3 text-sm cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={reviewed.includes(x.statement)}
                        onChange={(e) =>
                          tick(
                            e.target.checked
                              ? [...reviewed, x.statement]
                              : reviewed.filter((v) => v !== x.statement),
                          )
                        }
                        className="peer mt-0.5 size-4 accent-emerald-700"
                      />
                      <span className="peer-checked:font-semibold">{x.statement}</span>
                    </label>
                  ))}
                </div>
              </div>

              <details className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 text-xs">
                <summary className="cursor-pointer font-bold text-amber-950">
                  Still open · {d.pendingSummary.length}
                </summary>
                <div className="mt-2 space-y-1 text-amber-900">
                  {d.pendingSummary.map((x, i) => (
                    <p key={i}>• {x.statement}</p>
                  ))}
                </div>
              </details>

              {submitted ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <Lock className="h-4 w-4 text-[#095744]" />
                    Final Scope Approval
                  </div>
                  <p className="text-xs text-slate-600">
                    Your answers are saved. Approval covers only the list above. Open questions stay out.
                  </p>
                  <input
                    maxLength={80}
                    placeholder="Your full name"
                    aria-label="Your full name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm"
                  />
                  <button
                    type="button"
                    className="primary flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#095744] text-sm font-semibold text-white hover:bg-[#063e31] disabled:opacity-40"
                    disabled={!name.trim()}
                    onClick={() =>
                      confirm("Approve the included scope?") &&
                      send({
                        action: "approve",
                        approverName: name.trim(),
                        revision: d.revision,
                      })
                    }
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Approve scope
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="primary flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#095744] text-sm font-semibold text-white hover:bg-[#063e31]"
                  data-walk="submit"
                  onClick={() => send({ action: "complete" })}
                >
                  Submit answers
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </motion.div>
          )}

          {!owner && (submitted || done) && (
            <button
              type="button"
              className="mt-5 w-full rounded-xl border border-indigo-200 bg-white p-3 text-sm font-semibold text-indigo-800"
              onClick={() => {
                setShowLiveScope(true);
                window.scrollTo({
                  top: 0,
                  behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
                    ? "instant"
                    : "smooth",
                });
              }}
            >
              Back to my summary ↑
            </button>
          )}
          {owner && (
            <a
              data-walk={done || submitted ? "return" : "exit"}
              className="mt-5 block rounded-xl border border-indigo-200 bg-white p-3 text-center text-sm font-semibold text-indigo-800"
              href={done || submitted ? "/dashboard?recent=" + encodeURIComponent(owner) : "/dashboard"}
            >
              ← Back to dashboard
            </a>
          )}
          {busy && (
            <p role="status" className="mt-3 text-center text-xs font-medium text-indigo-700">
              Saving…
            </p>
          )}
          {error && (
            <p
              role="alert"
              className="mt-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-900"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
              {!d && (
                <button
                  type="button"
                  className="ml-auto font-semibold underline"
                  onClick={() => {
                    setError("");
                    retry((n) => n + 1);
                  }}
                >
                  Retry
                </button>
              )}
            </p>
          )}
        </fieldset>
      </main>
    </div>
  );
}

function AnswerCard({
  topic,
  projectName,
  q,
  previous,
  submit,
  pause,
}: {
  topic: string;
  projectName: string;
  q: ClientQ;
  previous?: ClientAnswerInput;
  submit: (a: ClientAnswerInput, exit?: boolean) => void;
  pause: () => void;
}) {
  const [note, setNote] = useState(previous?.explanation || "");
  const [guess, setGuess] = useState(previous?.answerConfidence === "guess");
  const [showExplain, setShowExplain] = useState(Boolean(previous?.explanation));
  const [showWhy, setShowWhy] = useState(false);

  const multi = q.type === "multi_choice";
  const options = q.options.length ? q.options : q.type === "yes_no" ? ["Yes", "No"] : [];

  const initial = editableValues(previous);
  const [selected, setSelected] = useState(() => initial.filter((v) => options.includes(v)));
  const [custom, setCustom] = useState(() => initial.filter((v) => !options.includes(v)).join(", "));
  const { values, dirty, tooLong } = quizDraft(previous, selected, custom, note, guess);
  const confidence = guess ? "guess" : "definite";
  const answer = multi ? values : values[0];

  function save(conf: ClientAnswerInput["answerConfidence"], value: string | string[], exit = false) {
    submit(
      {
        questionId: q.id,
        answerValue: value,
        answerConfidence: conf,
        explanation: note.trim() || undefined,
      },
      exit,
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold uppercase text-indigo-900">
            {q.importance === "blocking"
              ? "Key decision"
              : q.importance === "important"
                ? "Important"
                : "Detail"}
          </span>
          {q.followUpForQuestionId && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
              <Sparkles className="h-3 w-3" />
              Follow-up
            </span>
          )}
        </div>

        <button
          type="button"
          aria-expanded={showWhy}
          onClick={() => setShowWhy((v) => !v)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline"
        >
          <HelpCircle className="h-3.5 w-3.5" />
          Why we ask
        </button>
      </div>

      <h1 className="text-xl font-bold leading-snug text-slate-900 sm:text-2xl">{q.text}</h1>

      {showWhy && (
        <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 p-3 text-xs leading-relaxed text-indigo-950">
          {q.whyWeAsk}
        </div>
      )}

      <div
        className={
          options.some((o) => styles.includes(o))
            ? "grid grid-cols-2 gap-2 [&>input]:col-span-2"
            : "space-y-2"
        }
      >
        {options.map((x) => {
          const active = values.includes(x);
          return (
            <button
              key={x}
              type="button"
              aria-pressed={active}
              className={`option flex w-full items-center justify-between rounded-xl border p-3.5 text-left text-sm font-medium transition-all ${
                active
                  ? "border-[#095744] bg-indigo-50/80 text-[#095744] ring-1 ring-[#095744]"
                  : "border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50"
              }`}
              onClick={() => {
                if (!multi || custom.trim() === x) setCustom("");
                setSelected(multi ? (active ? selected.filter((v) => v !== x) : [...selected, x]) : [x]);
              }}
            >
              <span className="w-full">
                <StylePreview name={projectName} topic={topic} option={x} />
                {x}
              </span>
              {active && <Check className="h-4 w-4 shrink-0 text-[#095744]" />}
            </button>
          );
        })}

        <input
          aria-label="Your answer"
          type={options.length === 0 && ["date", "time", "number"].includes(q.type) ? q.type : "text"}
          placeholder={options.length ? "Or type your own answer here..." : "Type your answer here..."}
          value={custom}
          maxLength={2000}
          onChange={(e) => {
            if (!multi) setSelected([]);
            setCustom(e.target.value);
          }}
          className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <button
          type="button"
          aria-expanded={showExplain}
          onClick={() => setShowExplain((v) => !v)}
          className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900"
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
          {showExplain ? "Hide explanation" : "Add explanation"}
        </button>

        <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-600">
          <input
            type="checkbox"
            checked={guess}
            onChange={(e) => setGuess(e.target.checked)}
            className="rounded border-slate-300 accent-[#095744]"
          />
          This is a guess
        </label>
      </div>

      {showExplain && (
        <textarea
          rows={2}
          value={note}
          maxLength={2000}
          aria-label="Explanation"
          placeholder="Add optional context or links..."
          onChange={(e) => setNote(e.target.value)}
          className="w-full rounded-xl border border-slate-300 p-2.5 text-xs"
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => save("not_sure", "Not sure")}
            className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
          >
            Not sure
          </button>
          {!q.mandatory && (
            <button
              type="button"
              onClick={() => save("skipped", "Skipped")}
              className="rounded-xl px-3 py-2.5 text-xs font-medium text-slate-500 hover:bg-slate-100"
            >
              Skip
            </button>
          )}
        </div>

        <button
          type="button"
          className="primary inline-flex items-center gap-1.5 rounded-xl bg-[#095744] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#063e31] disabled:opacity-40"
          disabled={!values.length || tooLong}
          onClick={() => save(confidence, answer)}
        >
          Next →
        </button>
      </div>
      {tooLong && <p role="alert">Shorten your answer to 2,000 characters including selected options.</p>}
      {dirty && !values.length && (
        <p role="status">Choose an answer or select Not sure to save this change.</p>
      )}
      <button
        type="button"
        disabled={tooLong || (dirty && !values.length)}
        onClick={() => (dirty ? save(confidence, answer, true) : pause())}
        className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-indigo-700 hover:underline disabled:opacity-40"
      >
        <BookmarkCheck className="h-4 w-4" /> Save &amp; exit
      </button>
    </div>
  );
}
