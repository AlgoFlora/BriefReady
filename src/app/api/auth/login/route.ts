import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticateUser, logAudit } from "@/lib/db/repositories";
import { SESSION_COOKIE_NAME, signAuthToken } from "@/lib/security/auth";
import { checkRateLimit, getClientKey } from "@/lib/security/rate-limit";
import { readBoundedJson } from "@/lib/security/request-guard";

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`auth:${getClientKey(req)}`, 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many login attempts." }, { status: 429 });
  }

  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  const parsed = LoginSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json({ error: "Valid email and password required." }, { status: 400 });
  }

  const user = authenticateUser(parsed.data);
  if (!user) {
    return NextResponse.json({ error: "Incorrect email or password." }, { status: 401 });
  }

  logAudit({
    workspaceId: user.workspaceId,
    actorId: user.userId,
    actorType: "owner",
    action: "owner_login",
    detail: "Owner signed in",
  });

  const token = signAuthToken(user);
  const res = NextResponse.json({ user });
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
