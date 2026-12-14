"use client";
import { useState } from "react";
import type { IllustrativeEstimate } from "@/lib/rules/dependencies";
export function Hours({ estimate: e }: { estimate: IllustrativeEstimate }) {
  const [edits, set] = useState<Record<string, number>>({});
  function field(key: string, value: number, min = 0) {
    return (
      <input
        aria-label={key}
        type="number"
        min={min}
        max={1000000}
        className="w-20 rounded-lg border border-slate-300 px-2 py-2"
        value={edits[key] ?? value}
        onChange={(event) =>
          set({ ...edits, [key]: Math.min(1000000, Math.max(min, Number(event.target.value))) })
        }
      />
    );
  }
  const rows = e.breakdown.map((x) => ({
    ...x,
    lo: edits[x.itemId + " low"] ?? x.lowHours,
    hi: edits[x.itemId + " high"] ?? x.highHours,
  }));
  const capacity = (edits.Team ?? 1) * (edits["Hours per day"] ?? 6);
  const bounds = ["lo", "hi"].map((k) =>
    Math.ceil(rows.reduce((sum, r) => sum + (k === "lo" ? r.lo : r.hi), 0)),
  );
  const invalid = rows.some((x) => x.lo > x.hi);
  return (
    <details className="rounded-xl border border-slate-200 bg-white p-5 text-sm">
      <summary className="cursor-pointer font-bold">Estimate time and cost</summary>
      <p className="my-3 text-slate-600">
        Adjust the hours to try a rough estimate. Changes last until you leave this page.
      </p>
      {!!e.blockers.length && (
        <div className="mb-4 rounded-lg border border-amber-400 p-4">
          <strong>Check these details before giving a price</strong>
          {e.blockers.map((b, i) => (
            <p key={i}>{b.split(" (")[0]}</p>
          ))}
        </div>
      )}
      <div className="grid gap-5 lg:grid-cols-[1fr_260px]">
        <div className="overflow-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th>Work</th>
                <th>Low (h)</th>
                <th>High (h)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.itemId} className="border-t border-slate-100">
                  <td className="py-3 pr-2">{x.statement.replace(/^.*?: /, "")}</td>
                  <td>{field(x.itemId + " low", x.lowHours)}</td>
                  <td>{field(x.itemId + " high", x.highHours)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="space-y-3">
          {Object.entries({ "Hourly rate (₹)": 1000, Team: 1, "Hours per day": 6 }).map(([k, n]) => (
            <label className="flex items-center justify-between" key={k}>
              {k}
              {field(k, n, 1)}
            </label>
          ))}
          <p aria-live="polite" className="rounded-xl bg-indigo-50 p-4 font-semibold">
            {!rows.length
              ? "Add work to estimate hours."
              : invalid
                ? "High hours must be at least the low hours."
                : bounds.join("–") +
                  " hours · " +
                  bounds.map((x) => Math.ceil(x / capacity)).join("–") +
                  " days · " +
                  bounds
                    .map((x) => "₹" + (x * (edits["Hourly rate (₹)"] ?? 1000)).toLocaleString("en-IN"))
                    .join("–")}
          </p>
          <button className="text-indigo-700 underline" onClick={() => set({})}>
            Reset hours and rates
          </button>
        </div>
      </div>
    </details>
  );
}
