import { NextRequest, NextResponse } from "next/server";
import { GOLDEN_SET } from "@/lib/eval/golden-set";
import { runGoldenEvaluation } from "@/lib/eval/runner";
import { checkRateLimit, getClientKey } from "@/lib/security/rate-limit";

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`eval:${getClientKey(req)}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded for Proof eval." }, { status: 429 });
  }
  const summary = await runGoldenEvaluation(GOLDEN_SET);
  return NextResponse.json({ summary });
}
