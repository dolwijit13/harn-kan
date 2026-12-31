import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { ZodError } from "zod";
import { auth } from "./auth";
import { getDb } from "@/db";
import { groupMembers } from "@/db/schema";
import { checkRateLimit } from "./rate-limit";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

export function jsonNoStore(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}

export async function requireUser(): Promise<{
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  defaultCurrency: string;
}> {
  const session = await auth();
  if (!session?.user?.id || !session.user.email) {
    throw new HttpError(401, "Authentication required");
  }
  return {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name ?? null,
    image: session.user.image ?? null,
    defaultCurrency: session.user.defaultCurrency ?? "THB",
  };
}

export async function requireGroupMember(userId: string, groupId: string): Promise<"owner" | "member"> {
  const db = getDb();
  const rows = await db
    .select({ role: groupMembers.role })
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
    .limit(1);

  if (rows.length === 0) {
    throw new HttpError(403, "You do not have access to this space");
  }
  return rows[0].role;
}

/**
 * Same-origin CSRF guard for state-changing API requests (in addition to SameSite cookies).
 * TODO(security): For non-browser clients or additional defense-in-depth, enforce synchronizer CSRF tokens.
 */
export function verifySameOrigin(request: Request): void {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return;

  const origin = request.headers.get("origin");
  if (!origin) return;

  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!host) {
    throw new HttpError(403, "Missing host header");
  }

  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new HttpError(403, "Invalid origin header");
  }

  if (originHost !== host) {
    throw new HttpError(403, "Cross-origin state change rejected");
  }
}

export function enforceRateLimit(key: string, limit = 60, windowMs = 60_000): void {
  const res = checkRateLimit({ key, limit, windowMs });
  if (!res.allowed) {
    throw new HttpError(429, `Too many requests. Please retry in ${res.retryAfterSeconds}s.`);
  }
}

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof HttpError) {
    return jsonNoStore({ error: err.message }, err.status);
  }
  if (err instanceof ZodError) {
    const firstIssue = err.issues[0];
    return jsonNoStore(
      {
        error: firstIssue ? firstIssue.message : "Invalid request payload",
        issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
      400
    );
  }
  if (err instanceof Error && err.message.includes("DATABASE_URL")) {
    console.error("[api] Missing DATABASE_URL configuration");
    return jsonNoStore({ error: "Database is not configured on this server." }, 503);
  }
  // Never expose raw SQL errors, stack traces, or internal details to clients.
  console.error("[api] Unexpected error:", err instanceof Error ? err.message : "Unknown error");
  return jsonNoStore({ error: "Something went wrong. Please try again." }, 500);
}
