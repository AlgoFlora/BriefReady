import { NextResponse } from "next/server";
import { ensureDemoAccount } from "@/lib/db/repositories";
import { SESSION_COOKIE_NAME, signAuthToken } from "@/lib/security/auth";

export async function POST() {
  if(process.env.NODE_ENV==="production")return new NextResponse(null,{status:404});
  const demo = ensureDemoAccount();
  const token = signAuthToken({
    userId: demo.userId,
    email: demo.email,
    name: demo.name,
    workspaceId: demo.workspaceId,
    role: "owner",
  });

  const res = NextResponse.json({ user: { ...demo, role: "owner" } });
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
