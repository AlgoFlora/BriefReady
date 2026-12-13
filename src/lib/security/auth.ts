import { createCipheriv,createDecipheriv,createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const SESSION_COOKIE_NAME = "br_owner_session";

function getSecret(): string {
  const envSecret = process.env.BRIEFREADY_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) return envSecret;
  if(process.env.NODE_ENV==="production")throw Error("Set BRIEFREADY_SECRET before serving production requests");
  // Deterministic local dev fallback derived from cwd so restarts keep dev tokens valid
  return createHash("sha256")
    .update(`briefready-dev-secret:${process.cwd()}`)
    .digest("hex");
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hashHex] = stored.split(":");
  if (!salt || !hashHex) return false;
  const derived = scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hashHex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return timingSafeEqual(derived, storedBuf);
}

export interface AuthTokenPayload {
  userId: string;
  email: string;
  name: string;
  workspaceId: string;
  role: "owner" | "member";
  exp: number;
}

export function signAuthToken(payload: Omit<AuthTokenPayload, "exp">, ttlSeconds = 60 * 60 * 24 * 7): string {
  const full: AuthTokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const body = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = createHmac("sha256", getSecret()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyAuthToken(token: string): AuthTokenPayload | null {
  try {
    const [body, sig] = token.split(".");
    if (!body || !sig) return null;
    const expected = createHmac("sha256", getSecret()).update(body).digest("base64url");
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    const decoded = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as AuthTokenPayload;
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

export async function getSessionUser(): Promise<AuthTokenPayload | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;
    return verifyAuthToken(token);
  } catch {
    return null;
  }
}

export function generateClientLinkToken(): {
  rawToken: string;
  tokenHash: string;
  tokenPreview: string;
} {
  const rawToken = randomBytes(24).toString("base64url");
  const tokenHash = hashClientToken(rawToken);
  const tokenPreview = `${rawToken.slice(0, 6)}...${rawToken.slice(-4)}`;
  return { rawToken, tokenHash, tokenPreview };
}

export function hashClientToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(8).toString("hex")}`;
}

function linkKey(){
 return createHmac("sha256",getSecret()).update("BriefReady link storage").digest()
}
export function sealLink(token:string){
 const iv=randomBytes(12)
 const cipher=createCipheriv('aes-256-gcm',linkKey(),iv)
 const ciphertext=Buffer.concat([cipher.update(token),cipher.final()])
 return 'v1.'+Buffer.concat([iv,cipher.getAuthTag(),ciphertext]).toString('base64url')
}
export function ownerLink(value:string|null){
 if(!value?.startsWith("v1."))return value
 try {
 const packed=Buffer.from(value.slice(3),"base64url")
 const cipher=createDecipheriv('aes-256-gcm',linkKey(),packed.subarray(0,12))
 cipher.setAuthTag(packed.subarray(12,28))
 return Buffer.concat([cipher.update(packed.subarray(28)),cipher.final()]).toString()
 }catch{return null}
}
