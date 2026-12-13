import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getActiveLlmProviderName, isLlmConfigured } from "@/lib/llm/adapter";

export async function GET() {
  let dbOk = false;
  try {
    getDb().prepare("SELECT 1").get();
    dbOk = true;
  } catch {
    dbOk = false;
  }

  return NextResponse.json({
    status: dbOk ? "ok" : "degraded",
    db: dbOk ? "sqlite-ready" : "error",
    llmConfigured: isLlmConfigured(),
    provider: getActiveLlmProviderName(),
    timestamp: new Date().toISOString(),
  });
}
