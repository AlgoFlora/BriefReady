import type { PiiKind, Span } from "../schema";
import {
  HINGLISH_MARKERS,
  INJECTION_PATTERNS,
  NON_REQUEST_SIGNALS,
  SARCASM_SIGNALS,
} from "../rules/lexicons";
import type { PreprocessedInput } from "./types";

const CHAR_REPLACEMENTS: Record<string, string> = {
  "\u201c": '"',
  "\u201d": '"',
  "\u2018": "'",
  "\u2019": "'",
  "\u2013": "-",
  "\u2014": "-",
  "\u00a0": " ",
};

function normalizeWithMap(raw: string): {
  normalizedText: string;
  normToOrigIndex: number[];
} {
  let normalized = "";
  const normToOrig: number[] = [];
  let inWhitespace = true;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "\r") continue;

    if (ch === "\n") {
      if (normalized.length > 0 && !normalized.endsWith("\n")) {
        if (normalized.endsWith(" ")) {
          normalized = normalized.slice(0, -1);
          normToOrig.pop();
        }
        normalized += "\n";
        normToOrig.push(i);
      }
      inWhitespace = true;
      continue;
    }

    if (ch === " " || ch === "\t") {
      if (!inWhitespace && normalized.length > 0) {
        normalized += " ";
        normToOrig.push(i);
        inWhitespace = true;
      }
      continue;
    }

    const mapped = CHAR_REPLACEMENTS[ch] ?? ch;
    normalized += mapped;
    normToOrig.push(i);
    inWhitespace = false;
  }

  while (
    normalized.length > 0 &&
    (normalized.endsWith(" ") || normalized.endsWith("\n"))
  ) {
    normalized = normalized.slice(0, -1);
    normToOrig.pop();
  }

  const lastOrigEnd =
    normToOrig.length > 0 ? normToOrig[normToOrig.length - 1] + 1 : raw.length;
  normToOrig.push(lastOrigEnd);

  return { normalizedText: normalized, normToOrigIndex: normToOrig };
}

export function segmentSpans(
  raw: string,
  source: "request" | "reply" | "quiz_answer" = "request",
  prefix = source === "reply" ? "R" : source === "quiz_answer" ? "A" : "S"
): Span[] {
  const spans: Span[] = [];
  let start = 0;

  const pushSpan = (s: number, e: number) => {
    let left = s;
    let right = e;
    while (left < right && /\s/.test(raw[left])) left++;
    while (right > left && /\s/.test(raw[right - 1])) right--;
    if (right > left) {
      spans.push({
        id: `${prefix}${spans.length + 1}`,
        text: raw.slice(left, right),
        start: left,
        end: right,
        source,
      });
    }
  };

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "\n") {
      pushSpan(start, i);
      start = i + 1;
      continue;
    }
    if (ch === "." || ch === "!" || ch === "?") {
      const next = raw[i + 1];
      const prev = raw[i - 1] ?? "";
      const isDecimalOrDomain =
        ch === "." &&
        next !== undefined &&
        /[a-zA-Z0-9]/.test(next) &&
        /[a-zA-Z0-9]/.test(prev);
      if (!isDecimalOrDomain && (next === undefined || /\s/.test(next))) {
        pushSpan(start, i + 1);
        start = i + 1;
      }
    }
  }
  if (start < raw.length) {
    pushSpan(start, raw.length);
  }

  return spans;
}

export function applyPrivacyShield(text: string): {
  maskedText: string;
  tokens: { token: string; kind: PiiKind }[];
  piiRestoreMap: Record<string, string>;
} {
  let masked = text;
  const tokens: { token: string; kind: PiiKind }[] = [];
  const piiRestoreMap: Record<string, string> = {};
  const counters: Record<PiiKind, number> = {
    email: 0,
    url: 0,
    phone: 0,
    name: 0,
  };

  const registerToken = (kind: PiiKind, original: string): string => {
    for (const [tok, val] of Object.entries(piiRestoreMap)) {
      if (val === original) return tok;
    }
    counters[kind] += 1;
    const token = `[${kind.toUpperCase()}_${counters[kind]}]`;
    tokens.push({ token, kind });
    piiRestoreMap[token] = original;
    return token;
  };

  masked = masked.replace(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
    (match) => registerToken("email", match)
  );

  masked = masked.replace(/https?:\/\/[^\s)<>"']+/gi, (match) =>
    registerToken("url", match)
  );

  masked = masked.replace(
    /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)\d{3,5}[\s.-]?\d{4,5}/g,
    (match) => {
      const digits = match.replace(/\D/g, "");
      if (digits.length < 8 || digits.length > 15) return match;
      return registerToken("phone", match.trim());
    }
  );

  masked = masked.replace(
    /\b((?:Hi|Hello|Hey),?\s+I['’]?m|My name is|Regards,|Thanks,|Best,|From:)\s+([A-Z][a-z]{1,20}(?:\s+[A-Z][a-z]{1,20})?)/g,
    (_full, prefix: string, name: string) => {
      const token = registerToken("name", name);
      return `${prefix} ${token}`;
    }
  );

  return { maskedText: masked, tokens, piiRestoreMap };
}

export function detectInjection(text: string): {
  injectionFlagged: boolean;
  injectionMatches: string[];
} {
  const matches: string[] = [];
  for (const pat of INJECTION_PATTERNS) {
    if (pat.regex.test(text)) {
      matches.push(pat.label);
    }
  }
  return {
    injectionFlagged: matches.length > 0,
    injectionMatches: matches,
  };
}

export function detectSarcasm(text: string): string[] {
  return SARCASM_SIGNALS.filter((s) => s.regex.test(text)).map((s) => s.label);
}

export function detectLanguage(text: string): "english" | "hinglish" | "other" {
  const lower = text.toLowerCase();
  let hits = 0;
  for (const marker of HINGLISH_MARKERS) {
    const escaped = marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\b${escaped}\\b`, "i").test(lower)) {
      hits += 1;
    }
  }
  if (hits >= 2) return "hinglish";

  const latinChars = (text.match(/[a-zA-Z]/g) ?? []).length;
  const letterChars = (text.match(/\p{L}/gu) ?? []).length;
  if (letterChars > 10 && latinChars / letterChars < 0.4) {
    return "other";
  }
  return "english";
}

export function detectNonRequest(text: string): string | null {
  const hasProjectIntent =
    /\b(build|create|make|develop|design|need|want|redesign|website|web app|mobile app|landing page|dashboard|portal|logo|brand|site|platform|extension|software|mvp|chahiye|banana|banao)\b/i.test(
      text
    );
  for (const sig of NON_REQUEST_SIGNALS) {
    if (sig.regex.test(text) && !hasProjectIntent) {
      return `This looks like ${sig.label === "recipe" ? "a recipe" : "non-project text"} rather than a client project request. Review results carefully or paste a client message.`;
    }
  }
  return null;
}

export function preprocessInput(
  rawText: string,
  source: "request" | "reply" | "quiz_answer" = "request"
): PreprocessedInput {
  const { normalizedText, normToOrigIndex } = normalizeWithMap(rawText);
  const spans = segmentSpans(rawText, source);
  const { maskedText, tokens, piiRestoreMap } = applyPrivacyShield(normalizedText);
  const { injectionFlagged, injectionMatches } = detectInjection(rawText);
  const language = detectLanguage(rawText);
  const nonRequestWarning =
    source === "request" ? detectNonRequest(rawText) : null;

  return {
    originalText: rawText,
    normalizedText,
    normToOrigIndex,
    spans,
    privacy: {
      maskedText,
      maskedCount: tokens.length,
      tokens,
      injectionFlagged,
      injectionMatches,
      language,
      nonRequestWarning,
    },
    piiRestoreMap,
  };
}
