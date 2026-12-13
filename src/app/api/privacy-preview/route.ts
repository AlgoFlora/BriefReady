import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getActiveLlmProviderName, isLlmConfigured } from "@/lib/llm/adapter";
import { preprocessInput } from "@/lib/pipeline/stage0";
import { readBoundedJson } from "@/lib/security/request-guard";

const PreviewInputSchema = z.object({
  text: z.string().min(1).max(10000),
});

export async function POST(req: NextRequest) {
  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  const parsed = PreviewInputSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json({ error: "Text must be between 1 and 10,000 characters." }, { status: 400 });
  }

  const prep = preprocessInput(parsed.data.text, "request");
  return NextResponse.json({
    privacy: prep.privacy,
    spanCount: prep.spans.length,
    llmConfigured: isLlmConfigured(),
    provider: getActiveLlmProviderName(),
    payloadNote: isLlmConfigured()
      ? `Masked text, numbered excerpts, decision categories and ambiguous terms may be processed by ${getActiveLlmProviderName()}. Please check for missed personal details.`
      : "No external AI API key is configured. BriefReady will run 100% locally in Deterministic Offline Mode (zero external transmission).",
  });
}
