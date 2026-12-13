"use client";

import type { Item } from "@/lib/schema";

interface HighlightedSourcePaneProps {
  text: string;
  items: Item[];
  selectedItem: Item | null;
  onSelectItem: (item: Item) => void;
  title?: string;
}

export function HighlightedSourcePane({
  text,
  items,
  selectedItem,
  onSelectItem,
  title = "Original Client Input (Click any highlight)",
}: HighlightedSourcePaneProps) {
  const spans = items
    .filter(
      (i) =>
        i.source !== "reply" &&
        i.source !== "quiz_answer" &&
        i.offsets &&
        i.offsets[1] > i.offsets[0] &&
        i.offsets[1] <= text.length
    )
    .sort((a, b) => a.offsets![0] - b.offsets![0]);

  const segments: Array<{ start: number; end: number; item?: Item }> = [];
  let cursor = 0;

  for (const item of spans) {
    const [s, e] = item.offsets!;
    if (s < cursor) continue;
    if (s > cursor) {
      segments.push({ start: cursor, end: s });
    }
    segments.push({ start: s, end: e, item });
    cursor = e;
  }
  if (cursor < text.length) {
    segments.push({ start: cursor, end: text.length });
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
          {title}
        </h3>
        <div className="flex items-center gap-3 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs bg-emerald-200 ring-1 ring-emerald-500" />
            Confirmed
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs bg-amber-200 ring-1 ring-amber-500" />
            Unclear
          </span>
        </div>
      </div>

      <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
        {segments.map((seg, idx) => {
          const slice = text.slice(seg.start, seg.end);
          if (!seg.item) return <span key={idx}>{slice}</span>;
          const isSelected = selectedItem?.id === seg.item.id;
          const colorCls =
            seg.item.status === "confirmed" || seg.item.status === "approved"
              ? "bg-emerald-100 text-emerald-950 border-b-2 border-emerald-500 hover:bg-emerald-200"
              : seg.item.status === "conflict"
                ? "bg-rose-100 text-rose-950 border-b-2 border-rose-500 hover:bg-rose-200"
                : "bg-amber-100 text-amber-950 border-b-2 border-amber-500 hover:bg-amber-200";
          return (
            <button
              key={`${seg.item.id}-${idx}`}
              type="button"
              onClick={() => onSelectItem(seg.item!)}
              aria-label={`${seg.item.status} evidence: ${slice}`}
              className={`inline cursor-pointer rounded-xs px-0.5 text-left transition-all ${colorCls} ${
                isSelected ? "ring-2 ring-indigo-600 ring-offset-1" : ""
              }`}
            >
              {slice}
            </button>
          );
        })}
      </p>
    </div>
  );
}
