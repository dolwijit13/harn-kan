import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { ZodError } from "zod";
import { auth } from "./auth";
import { getDb } from "@/db";
import { groupMembers } from "@/db/schema";
import { LocalizedError, type LocalizedText } from "./i18n";
import { getLanguage } from "./language";
import { checkRateLimit } from "./rate-limit";
import { validationText } from "./validators";

export class HttpError extends LocalizedError {
  constructor(
    readonly status: number,
    th: string,
    en: string
  ) {
    super(th, en);
  }
}

const DATABASE_MISSING: LocalizedText = {
  th: "เซิร์ฟเวอร์ยังไม่ได้ต่อฐานข้อมูล",
  en: "The server isn't connected to its database",
};

const UNEXPECTED_ERROR: LocalizedText = {
  th: "เกิดข้อผิดพลาด ลองใหม่อีกครั้ง",
  en: "Something went wrong. Try again",
};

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
    throw new HttpError(401, "กรุณาเข้าสู่ระบบ", "Sign in first");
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
    throw new HttpError(403, "คุณไม่ได้อยู่ในกลุ่มนี้", "You aren't in this group");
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
    throw new HttpError(403, "คำขอไม่มี host", "Missing host header");
  }

  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new HttpError(403, "origin ของคำขอไม่ถูกต้อง", "Invalid origin header");
  }

  if (originHost !== host) {
    throw new HttpError(403, "ไม่รับคำขอจากเว็บอื่น", "Cross-origin state change rejected");
  }
}

export function enforceRateLimit(key: string, limit = 60, windowMs = 60_000): void {
  const res = checkRateLimit({ key, limit, windowMs });
  if (!res.allowed) {
    throw new HttpError(
      429,
      `ทำรายการถี่เกินไป ลองใหม่ใน ${res.retryAfterSeconds} วินาที`,
      `Too many requests. Try again in ${res.retryAfterSeconds} seconds`
    );
  }
}

/** Turns a caught error into a response in the member's language. */
export async function handleApiError(err: unknown): Promise<NextResponse> {
  const language = await getLanguage();
  if (err instanceof LocalizedError) {
    return jsonNoStore({ error: err.text[language] }, err instanceof HttpError ? err.status : 400);
  }
  if (err instanceof ZodError) {
    return jsonNoStore({ error: validationText(err.issues[0].message)[language] }, 400);
  }
  if (err instanceof Error && err.message.includes("DATABASE_URL")) {
    console.error("[api] Missing DATABASE_URL configuration");
    return jsonNoStore({ error: DATABASE_MISSING[language] }, 503);
  }
  // Never expose raw SQL errors, stack traces, or internal details to clients.
  console.error("[api] Unexpected error:", err instanceof Error ? err.message : "Unknown error");
  return jsonNoStore({ error: UNEXPECTED_ERROR[language] }, 500);
}
