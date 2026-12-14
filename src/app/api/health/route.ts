import { NextResponse } from "next/server";
import { getDb, usesPostgres } from "@/lib/db";
import { getActiveLlmProviderName, isLlmConfigured } from "@/lib/llm/adapter";

export async function GET() {
  let dbOk = false;
  try {
    await getDb()
      .prepare(
        "SELECT w.id, p.workspace_id, v.project_id, q.session_id FROM workspaces w, projects p, brief_versions v, published_quizzes q LIMIT 0",
      )
      .all();
    dbOk = true;
  } catch {
    dbOk = false;
  }

  const linksReady =
    process.env.BRIEFREADY_HOSTED !== "true" || (process.env.BRIEFREADY_SECRET?.trim().length ?? 0) >= 32;
  const ready = dbOk && linksReady;
  return NextResponse.json(
    {
      status: ready ? "ok" : "degraded",
      db: dbOk ? (usesPostgres() ? "postgres-ready" : "sqlite-ready") : "error",
      linksReady,
      llmConfigured: isLlmConfigured(),
      provider: getActiveLlmProviderName(),
      timestamp: new Date().toISOString(),
    },
    { status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
