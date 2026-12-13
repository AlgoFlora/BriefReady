import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { logAudit } from "@/lib/db/repositories";
import { getActiveLlmProviderName, isLlmConfigured } from "@/lib/llm/adapter";
import { getSessionUser, SESSION_COOKIE_NAME } from "@/lib/security/auth";
import { readBoundedJson } from "@/lib/security/request-guard";

const SettingsSchema = z.object({
  name: z.string().trim().min(1).max(80),
  workspaceName: z.string().trim().min(1).max(80),
  retentionDays: z.number().int().min(7).max(365),
  defaultHourlyRate: z.number().min(0).max(100000),
  defaultTeamSize: z.number().int().min(1).max(100),
  defaultHoursPerDay: z.number().min(1).max(16),
  defaultComplexity: z.enum(["low", "medium", "high"]),
  audioVideoConsentDefault: z.boolean(),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const db = getDb();
  const ws = db
    .prepare("SELECT * FROM workspaces WHERE id = ?")
    .get(user.workspaceId) as Record<string, unknown> | undefined;
  const members = db
    .prepare(
      `SELECT u.id, u.name, u.email, wm.role, wm.joined_at
       FROM workspace_members wm JOIN users u ON u.id = wm.user_id
       WHERE wm.workspace_id = ?`
    )
    .all(user.workspaceId);

  return NextResponse.json({
    user: { id: user.userId, name: user.name, email: user.email },
    workspace: ws ?? null,
    members,
    engine: {
      llmConfigured: isLlmConfigured(),
      provider: getActiveLlmProviderName(),
    },
  });
}

export async function PUT(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  const parsed = SettingsSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid settings." }, { status: 400 });
  }

  const db = getDb();
  db.prepare("UPDATE users SET name = ? WHERE id = ?").run(
    parsed.data.name,
    user.userId
  );
  db.prepare(
    `UPDATE workspaces
     SET name = ?, retention_days = ?, default_hourly_rate = ?, default_team_size = ?, default_hours_per_day = ?, default_complexity = ?, audio_video_consent_default = ?
     WHERE id = ?`
  ).run(
    parsed.data.workspaceName,
    parsed.data.retentionDays,
    parsed.data.defaultHourlyRate,
    parsed.data.defaultTeamSize,
    parsed.data.defaultHoursPerDay,
    parsed.data.defaultComplexity,
    parsed.data.audioVideoConsentDefault ? 1 : 0,
    user.workspaceId
  );

  logAudit({
    workspaceId: user.workspaceId,
    actorId: user.userId,
    actorType: "owner",
    action: "settings_updated",
    detail: "Updated workspace privacy and estimation defaults",
  });

  return GET();
}

export async function DELETE() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const db = getDb();
  db.prepare("DELETE FROM projects WHERE workspace_id = ?").run(user.workspaceId);
  db.prepare("DELETE FROM notifications WHERE workspace_id = ?").run(user.workspaceId);
  logAudit({
    workspaceId: user.workspaceId,
    actorId: user.userId,
    actorType: "owner",
    action: "workspace_cleared",
    detail: "Cleared all projects and notifications in workspace",
  });
  const res = NextResponse.json({ cleared: true });
  return res;
}
