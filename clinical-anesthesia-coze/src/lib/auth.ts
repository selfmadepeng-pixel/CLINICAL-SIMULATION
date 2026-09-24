import { and, eq, gt } from "drizzle-orm";
import { getDb } from "@/db";
import { authSessions, users } from "@/db/schema";

const AUTH_COOKIE = "nsmc_auth";
const AUTH_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

export type UserRole = "student" | "teacher";
export type AuthUser = { id: string; username: string; displayName: string; role: UserRole };

function readCookie(request: Request, name: string) {
  const cookie = request.headers.get("cookie") ?? "";
  for (const part of cookie.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return decodeURIComponent(value.join("="));
  }
  return null;
}

async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function randomToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export async function verifyPassword(password: string, salt: string, expectedHash: string) {
  return (await sha256(`${salt}:${password}`)) === expectedHash;
}

export async function createAuthSession(userId: string) {
  const token = randomToken();
  const now = Date.now();
  await getDb().insert(authSessions).values({
    id: crypto.randomUUID(),
    tokenHash: await sha256(token),
    userId,
    createdAt: now,
    expiresAt: now + AUTH_MAX_AGE_SECONDS * 1000,
  });
  return token;
}

export async function readAuthUser(request: Request): Promise<AuthUser | null> {
  const token = readCookie(request, AUTH_COOKIE);
  if (!token) return null;
  const tokenHash = await sha256(token);
  const [row] = await getDb()
    .select({ id: users.id, username: users.username, displayName: users.displayName, role: users.role })
    .from(authSessions)
    .innerJoin(users, eq(authSessions.userId, users.id))
    .where(and(eq(authSessions.tokenHash, tokenHash), gt(authSessions.expiresAt, Date.now())))
    .limit(1);
  return row ?? null;
}

export async function requireRole(request: Request, role: UserRole) {
  const user = await readAuthUser(request);
  return user?.role === role ? user : null;
}

export async function revokeAuthSession(request: Request) {
  const token = readCookie(request, AUTH_COOKIE);
  if (token) await getDb().delete(authSessions).where(eq(authSessions.tokenHash, await sha256(token)));
}

export function setAuthCookie(headers: Headers, token: string) {
  headers.append("Set-Cookie", `${AUTH_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${AUTH_MAX_AGE_SECONDS}`);
}

export function clearAuthCookie(headers: Headers) {
  headers.append("Set-Cookie", `${AUTH_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
}
