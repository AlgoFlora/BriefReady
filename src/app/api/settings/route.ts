import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb, atomic } from "@/lib/db";
import { getActiveLlmProviderName, isLlmConfigured } from "@/lib/llm/adapter";
import { getWorkspace } from "@/lib/security/workspace";
import { readBoundedJson } from "@/lib/security/request-guard";

const settingsSchema = z.object({ name: z.string().trim().min(1).max(80) });

export async function GET() {
  const { name } = await getWorkspace();
  return NextResponse.json({
    name,
    engine: { llmConfigured: isLlmConfigured(), provider: getActiveLlmProviderName() },
  });
}

export async function PUT(req: NextRequest) {
  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;
  const parsed = settingsSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a name of 1–80 characters." }, { status: 400 });
  }
  const { workspaceId } = await getWorkspace();
  await getDb().prepare("UPDATE workspaces SET name = ? WHERE id = ?").run(parsed.data.name, workspaceId);
  return NextResponse.json(parsed.data);
}

export async function DELETE() {
  const { workspaceId } = await getWorkspace();
  const db = getDb();
  await atomic(async () => {
    await db.prepare("DELETE FROM projects WHERE workspace_id = ?").run(workspaceId);
    await db.prepare("DELETE FROM audit_logs WHERE workspace_id = ?").run(workspaceId);
  });
  return NextResponse.json({ cleared: true });
}
