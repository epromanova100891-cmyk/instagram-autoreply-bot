export const SESSION_COOKIE = "ig_admin_session";
export const CLIENT_SESSION_COOKIE = "ig_client_session";
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14;

function bytesToHex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hmacHex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return bytesToHex(signature);
}

export function adminPasswordConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length > 0);
}

export async function createSessionValue(): Promise<string> {
  const secret = process.env.ADMIN_PASSWORD || "";
  const expires = Date.now() + SESSION_TTL_MS;
  const payload = `admin.${expires}`;
  return `${payload}.${await hmacHex(secret, payload)}`;
}

export async function sessionIsValid(value: string | undefined | null): Promise<boolean> {
  const secret = process.env.ADMIN_PASSWORD || "";
  if (!secret || !value) return false;
  const parts = value.split(".");
  if (parts.length !== 3) return false;
  const [role, expiresRaw, signature] = parts;
  if (role !== "admin") return false;
  const expires = Number(expiresRaw);
  if (!Number.isFinite(expires) || expires < Date.now()) return false;
  const expected = await hmacHex(secret, `${role}.${expiresRaw}`);
  return safeEqual(signature, expected);
}

export async function passwordMatches(candidate: string): Promise<boolean> {
  const expected = process.env.ADMIN_PASSWORD || "";
  if (!expected) return false;
  const left = await hmacHex("ig-admin", candidate);
  const right = await hmacHex("ig-admin", expected);
  return safeEqual(left, right);
}

function clientSessionSecret(): string {
  return process.env.CLIENT_SESSION_SECRET || process.env.ADMIN_PASSWORD || "fastdirect-client-session-fallback";
}

export async function createClientSessionValue(slug: string): Promise<string> {
  const secret = clientSessionSecret();
  const expires = Date.now() + SESSION_TTL_MS;
  const payload = `client.${slug}.${expires}`;
  return `${payload}.${await hmacHex(secret, payload)}`;
}

export async function clientSessionIsValid(
  value: string | undefined | null,
  expectedSlug: string,
): Promise<boolean> {
  if (!value || !expectedSlug) return false;
  const parts = value.split(".");
  if (parts.length !== 4) return false;
  const [role, slug, expiresRaw, signature] = parts;
  if (role !== "client" || slug !== expectedSlug) return false;
  const expires = Number(expiresRaw);
  if (!Number.isFinite(expires) || expires < Date.now()) return false;
  const expected = await hmacHex(clientSessionSecret(), `${role}.${slug}.${expiresRaw}`);
  return safeEqual(signature, expected);
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  };
}
