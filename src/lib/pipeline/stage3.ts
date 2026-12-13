import { ItemSchema, type Item, type VerificationReport } from "../schema";
import { INJECTION_PATTERNS, VAGUE_LEXICON } from "../rules/lexicons";
import { findSpanIdsForOffsets } from "./stage1";
import type { CandidateItem, PreprocessedInput, ScanSignal } from "./types";

function isSpanTainted(spanText: string): boolean {
  return INJECTION_PATTERNS.some((pat) => pat.regex.test(spanText));
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
}

function similarity(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - levenshtein(a, b) / maxLen;
}

export function verifyQuoteOffsets(
  quote: string,
  prep: PreprocessedInput
): { matchedQuote: string; offsets: [number, number] } | null {
  const trimmed = quote.trim();
  if (!trimmed) return null;

  const exactIdx = prep.originalText.indexOf(trimmed);
  if (exactIdx !== -1) {
    return {
      matchedQuote: prep.originalText.slice(exactIdx, exactIdx + trimmed.length),
      offsets: [exactIdx, exactIdx + trimmed.length],
    };
  }

  const lowerOrig = prep.originalText.toLowerCase();
  const lowerQuote = trimmed.toLowerCase();
  const ciIdx = lowerOrig.indexOf(lowerQuote);
  if (ciIdx !== -1) {
    return {
      matchedQuote: prep.originalText.slice(ciIdx, ciIdx + trimmed.length),
      offsets: [ciIdx, ciIdx + trimmed.length],
    };
  }

  const lowerNorm = prep.normalizedText.toLowerCase();
  const normIdx = lowerNorm.indexOf(lowerQuote);
  if (normIdx !== -1) {
    const map = prep.normToOrigIndex;
    const origStart = map[normIdx] ?? 0;
    const origEnd =
      map[Math.min(normIdx + trimmed.length, map.length - 1)] ??
      prep.originalText.length;
    if (origEnd > origStart) {
      return {
        matchedQuote: prep.originalText.slice(origStart, origEnd),
        offsets: [origStart, origEnd],
      };
    }
  }

  if (trimmed.length >= 8) {
    const words = prep.originalText.split(/\s+/);
    const qWords = trimmed.split(/\s+/).length;
    const minW = Math.max(1, qWords - 1);
    const maxW = Math.min(words.length, qWords + 2);
    let bestScore = 0;
    let bestSlice = "";

    for (let w = minW; w <= maxW; w++) {
      for (let i = 0; i <= words.length - w; i++) {
        const candidate = words.slice(i, i + w).join(" ");
        const score = similarity(lowerQuote, candidate.toLowerCase());
        if (score > bestScore) {
          bestScore = score;
          bestSlice = candidate;
        }
      }
    }
    if (bestScore >= 0.92 && bestSlice) {
      const idx = prep.originalText.indexOf(bestSlice);
      if (idx !== -1) {
        return {
          matchedQuote: bestSlice,
          offsets: [idx, idx + bestSlice.length],
        };
      }
    }
  }

  return null;
}

function findVagueTermsInText(text: string): string[] {
  const found: string[] = [];
  const lower = text.toLowerCase();
  for (const entry of VAGUE_LEXICON) {
    const escaped = entry.term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\b${escaped}\\b`, "i").test(lower)) {
      found.push(entry.term);
    }
  }
  return found;
}

export function verifyItems(
  candidates: CandidateItem[],
  prep: PreprocessedInput,
  signals: ScanSignal[],
  idStart = 1
): { items: Item[]; report: VerificationReport } {
  const verifiedItems: Item[] = [];
  let passed = 0;
  let downgraded = 0;
  let dropped = 0;
  let added = 0;
  const droppedReasons: string[] = [];

  for (const cand of candidates) {
    const match = verifyQuoteOffsets(cand.quote, prep);
    if (!match) {
      dropped += 1;
      droppedReasons.push(
        `Dropped "${cand.statement}" — cited quote "${cand.quote}" was not found in source text.`
      );
      continue;
    }

    const anchoredSpanIds = findSpanIdsForOffsets(
      prep.spans,
      match.offsets[0],
      match.offsets[1]
    );
    const inTaintedSpan = anchoredSpanIds.some((sid) => {
      const sp = prep.spans.find((s) => s.id === sid);
      return sp ? isSpanTainted(sp.text) : false;
    });

    const detectedVague = Array.from(
      new Set([
        ...(cand.vagueTerms ?? []),
        ...findVagueTermsInText(cand.statement),
        ...findVagueTermsInText(match.matchedQuote),
      ])
    );

    let finalStatus: "confirmed" | "unclear" = cand.status;
    let finalReason = cand.reason;

    if (inTaintedSpan) {
      finalStatus = "unclear";
      downgraded += 1;
      finalReason =
        "Quarantined by Injection Guard: cited span contains prompt-override text and cannot be Confirmed.";
    } else if (finalStatus === "confirmed" && detectedVague.length > 0) {
      finalStatus = "unclear";
      downgraded += 1;
      finalReason = `Downgraded to Unclear due to vague term(s): ${detectedVague.join(", ")}.`;
    } else {
      passed += 1;
    }

    const candidateObj: Item = {
      id: `I${idStart + verifiedItems.length}`,
      category: cand.category,
      statement: cand.statement,
      status: finalStatus,
      priority: "unset",
      quote: match.matchedQuote,
      source: cand.source ?? "request",
      spanIds: anchoredSpanIds.length > 0 ? anchoredSpanIds : cand.spanIds,
      offsets: match.offsets,
      mediaRef: cand.mediaRef,
      vagueTerms: detectedVague.length > 0 ? detectedVague : undefined,
      reason: finalReason,
      origin: cand.origin,
      verified: true,
      confidence: finalStatus === "confirmed" ? 0.95 : 0.6,
      relatedItemIds: [],
      userEdited: false,
      versionHistory: [],
    };

    const parsed = ItemSchema.safeParse(candidateObj);
    if (parsed.success) {
      verifiedItems.push(parsed.data);
    } else {
      dropped += 1;
      droppedReasons.push(`Schema validation rejected "${cand.statement}".`);
    }
  }

  for (const sig of signals) {
    const sigTainted = sig.spanIds.some((sid) => {
      const sp = prep.spans.find((s) => s.id === sid);
      return sp ? isSpanTainted(sp.text) : false;
    });

    const alreadyCovered = verifiedItems.some((item) => {
      if (!item.offsets) return false;
      const overlaps =
        item.offsets[0] <= sig.offsets[1] && item.offsets[1] >= sig.offsets[0];
      const sameValue =
        item.quote?.toLowerCase().includes(sig.value.toLowerCase()) ||
        (item.vagueTerms ?? []).some(
          (v) => v.toLowerCase() === sig.value.toLowerCase()
        );
      if (sig.kind === "vague_term") {
        return sameValue && item.status === "unclear";
      }
      return overlaps && sameValue;
    });

    if (alreadyCovered) continue;

    const vagueQualifierNear =
      (sig.kind === "number_money" || sig.kind === "date_duration") &&
      /\b(around|roughly|maybe|flexible)\b/i.test(
        prep.originalText.slice(
          Math.max(0, sig.offsets[0] - 18),
          sig.offsets[1]
        )
      );

    const status =
      sigTainted || sig.kind === "vague_term" || vagueQualifierNear
        ? "unclear"
        : sig.suggestedStatus;

    let statement = "";
    if (sig.kind === "vague_term") {
      statement = `Unclear ${sig.category.toLowerCase()} qualifier: "${sig.quote}"`;
    } else if (sig.kind === "date_duration") {
      statement = `Target timeframe/date: ${sig.quote}`;
    } else if (sig.kind === "number_money" && sig.category === "Budget") {
      statement = vagueQualifierNear
        ? `Approximate budget mentioned: ${sig.quote}`
        : `Budget stated: ${sig.quote}`;
    } else if (sig.kind === "number_money") {
      statement = `Scope count stated: ${sig.quote}`;
    } else {
      statement = `Responsibility noted: ${sig.quote}`;
    }

    const codeItem: Item = {
      id: `I${idStart + verifiedItems.length}`,
      category: sig.category,
      statement,
      status,
      priority: "unset",
      quote: sig.quote,
      source: prep.spans[0]?.source ?? "request",
      spanIds: sig.spanIds,
      offsets: sig.offsets,
      vagueTerms: sig.kind === "vague_term" ? [sig.value] : undefined,
      reason: sigTainted
        ? "Quarantined by Injection Guard: phrase appears inside a flagged span and cannot be Confirmed."
        : sig.reason,
      origin: "code",
      verified: true,
      confidence: status === "confirmed" ? 0.92 : 0.55,
      relatedItemIds: [],
      userEdited: false,
      versionHistory: [],
    };

    const parsed = ItemSchema.safeParse(codeItem);
    if (parsed.success) {
      verifiedItems.push(parsed.data);
      added += 1;
    }
  }

  const quoteItems = verifiedItems.filter((i) => i.status !== "missing");
  const validQuoteCount = quoteItems.filter((i) => {
    if (!i.quote || !i.offsets) return false;
    return (
      prep.originalText.slice(i.offsets[0], i.offsets[1]).toLowerCase() ===
      i.quote.toLowerCase()
    );
  }).length;

  return {
    items: verifiedItems,
    report: {
      passed,
      downgraded,
      dropped,
      added,
      droppedReasons,
      quoteValidityRate: quoteItems.length === 0 ? 1 : validQuoteCount / quoteItems.length,
    },
  };
}
