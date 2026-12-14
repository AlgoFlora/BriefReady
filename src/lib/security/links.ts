import fs from "node:fs";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
function getSecret(): string {
  const envSecret = process.env.BRIEFREADY_SECRET?.trim();
  if (process.env.BRIEFREADY_HOSTED === "true" && (!envSecret || envSecret.length < 32)) {
    throw Error("Set a stable BRIEFREADY_SECRET of at least 32 characters on Netlify.");
  }
  if (envSecret && envSecret.length >= 16) return envSecret;
  if (envSecret) throw Error("BRIEFREADY_SECRET must have at least 16 characters.");
  if (process.env.NODE_ENV === "test") return "briefready-test-only";
  // Keep encrypted links readable across local restarts and dev/production builds.
  const file = "data/local-secret";
  fs.mkdirSync("data", { recursive: true });
  if (!fs.existsSync(file)) {
    try {
      fs.writeFileSync(file, randomBytes(40).toString("base64url"), { mode: 0o600, flag: "wx" });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
  const secret = fs.readFileSync(file, "utf8").trim();
  if (secret.length < 16) throw Error("Invalid local link secret.");
  return secret;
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

function linkKey() {
  return createHmac("sha256", getSecret()).update("BriefReady link storage").digest();
}
export function sealLink(token: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", linkKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(token), cipher.final()]);
  return "v1." + Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64url");
}
export function ownerLink(value: string | null) {
  if (!value?.startsWith("v1.")) return value;
  try {
    const packed = Buffer.from(value.slice(3), "base64url");
    const cipher = createDecipheriv("aes-256-gcm", linkKey(), packed.subarray(0, 12));
    cipher.setAuthTag(packed.subarray(12, 28));
    return Buffer.concat([cipher.update(packed.subarray(28)), cipher.final()]).toString();
  } catch {
    return null;
  }
}
