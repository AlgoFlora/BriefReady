import type {
  Category,
  ItemSource,
  MediaReference,
  PrivacySummary,
  Span,
} from "../schema";

export interface PreprocessedInput {
  originalText: string;
  normalizedText: string;
  normToOrigIndex: number[];
  spans: Span[];
  privacy: PrivacySummary;
  piiRestoreMap: Record<string, string>;
}

export interface ScanSignal {
  id: string;
  kind: "vague_term" | "date_duration" | "number_money" | "responsibility";
  value: string;
  quote: string;
  category: Category;
  offsets: [number, number];
  spanIds: string[];
  reason: string;
  suggestedStatus: "confirmed" | "unclear";
}

export interface CandidateItem {
  category: Category;
  statement: string;
  status: "confirmed" | "unclear";
  quote: string;
  spanIds: string[];
  vagueTerms?: string[];
  reason: string;
  origin: "llm" | "code";
  source?: ItemSource;
  mediaRef?: MediaReference;
}
