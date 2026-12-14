import { randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { openWorkspace } from "@/lib/db/repositories";

// The cookie is a browser capability. Client quiz links have a separate token and
// never grant access to this workspace. Only call this in a route handler.
export async function getWorkspace() {
  const jar = await cookies();
  const key = "br_workspace";
  let token = jar.get(key)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    token = randomBytes(32).toString("hex");
    const requestHeaders = await headers();
    jar.set(key, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: requestHeaders.get("x-forwarded-proto") === "https",
      path: "/",
      maxAge: 365 * 24 * 60 * 60,
    });
  }
  return openWorkspace(token);
}
