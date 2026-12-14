import { NextRequest, NextResponse } from "next/server";
import { runLocalDeterministicReview } from "@/lib/pipeline/local-trial";
import { GOLDEN_SET } from "@/lib/eval/golden-set";
import { runGoldenEvaluation } from "@/lib/eval/runner";
import { checkRateLimit, getClientKey } from "@/lib/security/rate-limit";

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`eval:${getClientKey(req)}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many checks. Try again in a minute." }, { status: 429 });
  }
  const summary = await runGoldenEvaluation(GOLDEN_SET, runLocalDeterministicReview);
  return NextResponse.json({ summary });
}
