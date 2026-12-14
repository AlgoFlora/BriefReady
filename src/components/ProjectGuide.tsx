"use client";
import { useState } from "react";
import type { VersionSnapshot } from "@/lib/schema";
import { ArrowRight, Undo2 } from "lucide-react";
import Link from "next/link";

const clean = (s: string) =>
  s.replace(
    /^(Explicit |Confirmed |Client |Requested )?(Feature|Deliverable|Context \/ audience|Requirement)( stated| requested| detail)?:\s*/i,
    "",
  );
export function WorkList({
  version,
  save,
}: {
  version: VersionSnapshot;
  save: (id: string) => Promise<void>;
}) {
  const [filter, show] = useState("All"),
    [last, remember] = useState(""),
    [busy, lock] = useState(false),
    [error, warn] = useState("");
  const [pending, mark] = useState<{ id: string; checked: boolean } | null>(null);
  const rows = version.checklist
    .map((c) => (pending?.id === c.id ? { ...c, checked: pending.checked } : c))
    .filter((c, i, a) => a.findIndex((x) => x.sourceItemId === c.sourceItemId) === i);
  const done = rows.filter((c) => c.checked).length;
  const visible = rows.filter((c) => filter === "All" || (filter === "Done") === c.checked);
  async function toggle(id: string, undo = false) {
    mark({ id, checked: !rows.find((c) => c.id === id)?.checked });
    lock(true);
    warn("");
    try {
      await save(id);
      remember(undo ? "" : id);
    } catch {
      warn("Could not save. Please try again.");
    } finally {
      mark(null);
      lock(false);
    }
  }
  return (
    <fieldset disabled={busy} className="rounded-2xl border border-slate-200 bg-white p-5 text-sm">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-slate-900">Work checklist</h2>
        <strong aria-live="polite" className="text-emerald-800">
          {done} of {rows.length} done
        </strong>
      </div>
      <p className="mt-2 text-xs text-slate-600">
        Tick work as you finish it. This does not change what the client approved.
      </p>
      <div className="my-4 h-2 rounded-full bg-slate-100">
        <div
          className="h-full rounded-full bg-emerald-500 transition-all"
          style={{ width: (100 * done) / (rows.length || 1) + "%" }}
        />
      </div>
      <div className="mb-3 flex gap-1 rounded-xl bg-slate-100 p-1">
        {["All", "To do", "Done"].map((x) => (
          <button
            type="button"
            key={x}
            aria-pressed={filter === x}
            className="flex-1 rounded-lg py-2 font-semibold aria-pressed:bg-white aria-pressed:text-indigo-800 aria-pressed:shadow-sm"
            onClick={() => show(x)}
          >
            {x}
          </button>
        ))}
      </div>
      {visible.map((c) => {
        const item = version.items.find((i) => i.id === c.sourceItemId);
        return (
          <div key={c.id} className="border-b border-slate-100 py-2">
            <label className="flex cursor-pointer items-center gap-3 py-2">
              <input
                type="checkbox"
                checked={c.checked}
                className="size-5 shrink-0 accent-emerald-700"
                onChange={() => toggle(c.id)}
              />
              <span className={c.checked ? "text-slate-500 line-through" : "text-slate-900"}>
                {clean(c.text)}
              </span>
            </label>
            {item?.quote && (
              <details className="ml-8 text-xs text-slate-600">
                <summary className="cursor-pointer text-indigo-700">See original words</summary>
                <p className="my-2">“{item.quote}”</p>
              </details>
            )}
          </div>
        );
      })}
      {!visible.length && (
        <p>
          {!rows.length
            ? "Confirmed work will appear here."
            : filter === "Done"
              ? "No work ticked yet."
              : "All caught up!"}
        </p>
      )}
      {busy ? (
        <p role="status">Saving…</p>
      ) : (
        last && (
          <button
            type="button"
            className="mt-4 flex items-center gap-2 text-indigo-700"
            onClick={() => toggle(last, true)}
          >
            <Undo2 size={16} />
            Undo last change
          </button>
        )
      )}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
export function ProjectMap({
  version: v,
  id,
  select,
  selected,
}: {
  version: VersionSnapshot;
  id: string;
  select: (id: string | null) => void;
  selected: string | null;
}) {
  const [zoom, setZoom] = useState(100);
  const group = (cat: string, label: string, action: string, split = false) => {
    const rows = v.items.filter((i) => i.category === cat && i.status !== "rejected");
    const parts = split && rows.length > 1 ? [rows.slice(0, 1), rows.slice(1)] : [rows];
    return parts.map((items) => {
      const quotes = Array.from(new Set(items.map((i) => i.quote).filter(Boolean))).join(", ");
      const text =
        quotes && quotes.length <= 38 && !["Design/Brand", "Acceptance/Done"].includes(cat)
          ? quotes
          : label;
      const ids = items.map((i) => i.id);
      const questions = v.questions.filter(
        (q) => !q.resolved && q.linkedItemIds.some((n) => ids.includes(n)),
      );
      const status =
        !items.length || items.every((i) => i.status === "missing")
          ? "Missing"
          : questions.length || items.some((i) => !["approved", "confirmed"].includes(i.status))
            ? "Unclear"
            : "Clear";
      return { key: ids[0] || cat, text, items, status, questions, action, label };
    });
  };
  const stages = [
    group("Deliverable", "Project goal", "Agree on what you will make."),
    [
      ...group("Page/Screen", "Pages", "List the main pages or screens."),
      ...group("Design/Brand", "Look and feel", "Choose a style for the pages."),
    ],
    group("Feature", "Main features", "Build the actions people will use.", true),
    group("Acceptance/Done", "Final check", "Test the work and agree it is ready."),
  ];
  const index = Math.max(
    0,
    stages.findIndex((col) => col.some((n) => n.key === selected)),
  );
  const node = stages[index].find((n) => n.key === selected) || stages[index][0];
  const tone = (status: string) =>
    status === "Clear" ? "#13815c" : status === "Missing" ? "#c7424a" : "#945600";
  return (
    <section className="space-y-4">
      <header data-walk="map" className="rounded-lg">
        <h2 className="text-xl font-bold">Build order</h2>
        <p className="text-sm text-slate-600">
          Suggested steps based on this project. Follow the arrows and tap a box to see more.
        </p>
      </header>
      <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_270px]">
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-3 text-xs">
            {["Clear", "Unclear", "Missing"].map((s) => (
              <span key={s} className="flex items-center gap-1">
                <i className="size-2 rounded-full" style={{ background: tone(s) }} />
                {s}
              </span>
            ))}
            <div className="ml-auto flex gap-1">
              {[
                ["−", -15],
                ["Fit", 0],
                ["+", 15],
              ].map(([l, n]) => (
                <button
                  key={l}
                  className="rounded border border-slate-200 px-2 py-1 font-semibold"
                  aria-label={n === 0 ? "Fit map" : Number(n) > 0 ? "Zoom in" : "Zoom out"}
                  onClick={() => setZoom(n ? Math.min(175, Math.max(85, zoom + Number(n))) : 100)}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
          <div
            className="overflow-auto"
            style={{
              backgroundImage: "radial-gradient(#dde3ed 1px,transparent 1px)",
              backgroundSize: "18px 18px",
            }}
          >
            <div
              className="mx-auto flex min-h-80 flex-col items-center justify-center px-5 py-6 md:flex-row"
              style={{ width: zoom + "%", fontSize: zoom * 0.13 }}
            >
              {stages.map((col, i) => (
                <div key={i} className="contents">
                  {i > 0 && (
                    <>
                      <svg
                        aria-hidden
                        className="hidden w-[9%] shrink-0 md:block"
                        height="200"
                        viewBox="0 0 60 200"
                        preserveAspectRatio="none"
                      >
                        {(col.length === 2 || stages[i - 1].length === 2 ? [50, 150] : [100]).map((y) => {
                          const from = stages[i - 1].length === 1 ? 100 : y,
                            to = col.length === 1 ? 100 : y;
                          return (
                            <g key={y} fill="none" stroke="#64748b" strokeWidth="1.6">
                              <path d={"M0 " + from + " C30 " + from + " 30 " + to + " 57 " + to} />
                              <path d={"M49 " + (to - 5) + " l9 5 -9 5"} />
                            </g>
                          );
                        })}
                      </svg>
                      <ArrowRight
                        aria-hidden
                        className="my-1 rotate-90 text-slate-500 md:hidden"
                        size={19}
                      />
                    </>
                  )}
                  <div className="flex w-full items-center justify-center gap-2 md:w-[18%] md:flex-col md:gap-5">
                    {col.map((n) => (
                      <button
                        key={n.key}
                        aria-pressed={node.key === n.key}
                        className="flex h-20 min-w-0 w-full flex-col items-center justify-center rounded-lg border bg-white px-2 text-center font-semibold leading-tight shadow-sm hover:bg-slate-50 aria-pressed:ring-4 aria-pressed:ring-indigo-100"
                        style={{ borderColor: tone(n.status) }}
                        onClick={() => select(n.key)}
                      >
                        <span
                          style={{ color: tone(n.status) }}
                          className="mb-1 text-[10px] uppercase tracking-wide"
                        >
                          {i + 1} · {n.status}
                        </span>
                        <span className="line-clamp-3 break-words capitalize">{n.text}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
        <aside aria-live="polite" className="rounded-xl border border-slate-200 bg-white p-5 text-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
            Step {index + 1} of 4
          </div>
          <h3 className="mt-2 text-lg font-bold capitalize">{node.text}</h3>
          <p>{node.action}</p>
          {node.items.map(
            (i) =>
              i.quote && (
                <p key={i.id} className="mt-2 border-l-2 border-indigo-200 pl-2 text-slate-600">
                  “{i.quote}”
                </p>
              ),
          )}
          {[index - 1, index + 1].map(
            (k) =>
              stages[k] && (
                <div className="mt-3 border-t border-slate-100 pt-3" key={k}>
                  <strong>{k < index ? "First you need" : "Next"}</strong>
                  {stages[k].map((x) => (
                    <button
                      key={x.key}
                      className="mt-1 flex items-center gap-1 text-left capitalize text-indigo-700"
                      onClick={() => select(x.key)}
                    >
                      <ArrowRight size={14} />
                      {x.text}
                    </button>
                  ))}
                </div>
              ),
          )}
          {node.status !== "Clear" && (
            <>
              <h4 className="mt-4 font-semibold">Ask the client</h4>
              <p className="my-2 text-slate-600">
                {node.questions[0]?.text || "Can you confirm this step?"}
              </p>
            </>
          )}
          <Link
            className="mt-4 inline-block rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white"
            href={"/projects/" + id + (node.status === "Clear" ? "/brief" : "/questions")}
          >
            {node.status === "Clear" ? "See brief" : "Review quiz"}
          </Link>
        </aside>
      </div>
    </section>
  );
}
