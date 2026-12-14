import type { Category, Span } from "../schema";
import { VAGUE_LEXICON } from "../rules/lexicons";
import type { PreprocessedInput, ScanSignal } from "./types";

function mapNormRangeToOriginal(
  prep: PreprocessedInput,
  normStart: number,
  normEnd: number
): [number, number] {
  const map = prep.normToOrigIndex;
  const safeStart = Math.max(0, Math.min(normStart, map.length - 2));
  const safeEnd = Math.max(safeStart + 1, Math.min(normEnd, map.length - 1));
  const origStart = map[safeStart] ?? 0;
  let origEnd = map[safeEnd] ?? prep.originalText.length;
  while (
    origEnd > origStart &&
    /\s/.test(prep.originalText[origEnd - 1] ?? "")
  ) {
    origEnd--;
  }
  if (origEnd <= origStart) {
    origEnd = Math.min(prep.originalText.length, origStart + (normEnd - normStart));
  }
  return [origStart, origEnd];
}

export function findSpanIdsForOffsets(
  spans: Span[],
  start: number,
  end: number
): string[] {
  const hits = spans
    .filter((sp) => sp.start < end && sp.end > start)
    .map((sp) => sp.id);
  if (hits.length > 0) return hits;
  return spans.length > 0 ? [spans[0].id] : [];
}

function addRegexSignals(
  prep: PreprocessedInput,
  regex: RegExp,
  kind: ScanSignal["kind"],
  category: Category,
  suggestedStatus: "confirmed" | "unclear",
  reasonBuilder: (matchText: string) => string,
  signals: ScanSignal[]
): void {
  const text = prep.normalizedText;
  const re = new RegExp(regex.source, regex.flags.includes("g") ? regex.flags : `${regex.flags}g`);
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const val = match[0].trim();
    if (!val) continue;
    const normStart = match.index + match[0].indexOf(val);
    const normEnd = normStart + val.length;
    const offsets = mapNormRangeToOriginal(prep, normStart, normEnd);
    const quote = prep.originalText.slice(offsets[0], offsets[1]);
    if (!quote.trim()) continue;
    signals.push({
      id: `SIG_${signals.length + 1}`,
      kind,
      value: val,
      quote,
      category,
      offsets,
      spanIds: findSpanIdsForOffsets(prep.spans, offsets[0], offsets[1]),
      reason: reasonBuilder(val),
      suggestedStatus,
    });
  }
}

export function runSignalScan(prep: PreprocessedInput): ScanSignal[] {
  const signals: ScanSignal[] = [];

  for (const entry of VAGUE_LEXICON) {
    const escaped = entry.term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`\\b${escaped}\\b`, "gi");
    addRegexSignals(
      prep,
      regex,
      "vague_term",
      entry.categoryHint,
      "unclear",
      () => entry.reason,
      signals
    );
  }

  const datePatterns = [
    /\b(?:by|before|until|within|in)\s+(?:next\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)(?:\s+\d{1,2}(?:st|nd|rd|th)?)?(?:,?\s+\d{4})?\b/gi,
    /\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?\b/gi,
    /\b(?:in|within)?\s*\d+\s+(?:days?|weeks?|months?|hours?)\b/gi,
    /\b\d+\s+(?:days?|weeks?|months?)\s+(?:from\s+now)\b/gi,
    /\bnext\s+(?:friday|monday|tuesday|wednesday|thursday|week|month|quarter)\b/gi,
    /\bQ[1-4](?:\s+\d{4})?\b/g,
  ];
  for (const pat of datePatterns) {
    addRegexSignals(
      prep,
      pat,
      "date_duration",
      "Date/Deadline",
      "confirmed",
      (v) => `Explicit timeframe or date detected ("${v}")`,
      signals
    );
  }

  // Preserve separators and the currency symbol in the original evidence quote.
  const moneyRegex =
    /(?:(?:INR|Rs\.?|USD|EUR|GBP|\$|€|£|₹)\s?\d+(?:,\d+)*(?:\.\d+)?(?:\s?(?:lakhs?|crores?|[kml])\b)?(?:\s*-\s*(?:INR|Rs\.?|USD|EUR|GBP|\$|€|£|₹)?\s?\d+(?:,\d+)*(?:\.\d+)?(?:\s?(?:lakhs?|crores?|[kml])\b)?)?|\b\d+(?:,\d+)*k\b(?:\s?(?:INR|USD|EUR|GBP|budget)\b)?)/gi;
  addRegexSignals(
    prep,
    moneyRegex,
    "number_money",
    "Budget",
    "confirmed",
    (v) => `Explicit monetary figure detected ("${v}")`,
    signals
  );

  const pageCountRegex =
    /\b\d+\s*(?:-|\s)?(?:pages?|screens?|endpoint\s+pages?|sections?|revision\s+rounds?|rounds?\s+of\s+revisions?)\b/gi;
  addRegexSignals(
    prep,
    pageCountRegex,
    "number_money",
    "Page/Screen",
    "confirmed",
    (v) => `Explicit count detected ("${v}")`,
    signals
  );

  const respRegex =
    /\b(?:I|we|client|our\s+team|you)\s+(?:will|can|'ll)\s+(?:provide|supply|handle|manage|deliver|set\s+up|send|share|write)[^.!?\n]{0,60}/gi;
  addRegexSignals(
    prep,
    respRegex,
    "responsibility",
    "Responsibility",
    "confirmed",
    (v) => `Explicit responsibility cue ("${v}")`,
    signals
  );

  const deduped: ScanSignal[] = [];
  for (const sig of signals) {
    const duplicate = deduped.find(
      (d) =>
        d.kind === sig.kind &&
        ((sig.offsets[0] >= d.offsets[0] && sig.offsets[1] <= d.offsets[1]) ||
          (d.offsets[0] >= sig.offsets[0] && d.offsets[1] <= sig.offsets[1]))
    );
    if (!duplicate) {
      deduped.push(sig);
    }
  }

  return deduped;
}
