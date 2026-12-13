import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createUserAndWorkspace, logAudit } from "@/lib/db/repositories";
import { SESSION_COOKIE_NAME, signAuthToken } from "@/lib/security/auth";
import { checkRateLimit, getClientKey } from "@/lib/security/rate-limit";
import { readBoundedJson } from "@/lib/security/request-guard";

const SignupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, "Password must be at least 8 characters."),
  name: z.string().min(1).max(80).optional(),
});

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`auth:${getClientKey(req)}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }
  const body = await readBoundedJson(req);
  if (!body.ok) return body.response;

  const parsed = SignupSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid signup input." },
      { status: 400 }
    );
  }

  try {
    const user = createUserAndWorkspace({
      email: parsed.data.email,
      name: parsed.data.name ?? parsed.data.email.split("@")[0],
      password: parsed.data.password,
    });

    logAudit({
      workspaceId: user.workspaceId,
      actorId: user.userId,
      actorType: "owner",
      action: "owner_signup",
      detail: `Owner account created`,
    });

    const token = signAuthToken({
      userId: user.userId,
      email: user.email,
      name: user.name,
      workspaceId: user.workspaceId,
      role: "owner",
    });

    const res = NextResponse.json({ user: { ...user, role: "owner" } }, { status: 201 });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    if (err instanceof Error && err.message === "EMAIL_EXISTS") {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: "Could not create account." }, { status: 500 });
  }
}
