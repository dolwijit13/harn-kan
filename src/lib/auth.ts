import NextAuth, { type DefaultSession } from "next-auth";
import Google from "next-auth/providers/google";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { accounts, sessions, users, verificationTokens } from "@/db/schema";
import { ensureUserWorkspace } from "./bootstrap";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      defaultCurrency: string;
    } & DefaultSession["user"];
  }
}

export function isAuthConfigured(): boolean {
  return Boolean(
    process.env.DATABASE_URL &&
      process.env.AUTH_SECRET &&
      process.env.AUTH_GOOGLE_ID &&
      process.env.AUTH_GOOGLE_SECRET
  );
}

const isProd = process.env.NODE_ENV === "production";

export const { handlers, auth, signIn, signOut } = NextAuth(() => {
  const hasDatabase = Boolean(process.env.DATABASE_URL);

  return {
    trustHost: true,
    adapter: hasDatabase
      ? DrizzleAdapter(getDb(), {
          usersTable: users,
          accountsTable: accounts,
          sessionsTable: sessions,
          verificationTokensTable: verificationTokens,
        })
      : undefined,
    providers: [
      Google({
        clientId: process.env.AUTH_GOOGLE_ID,
        clientSecret: process.env.AUTH_GOOGLE_SECRET,
      }),
    ],
    session: {
      strategy: hasDatabase ? "database" : "jwt",
      maxAge: 30 * 24 * 60 * 60, // 30 days
      updateAge: 24 * 60 * 60, // 1 day
    },
    cookies: {
      sessionToken: {
        name: isProd ? "__Secure-authjs.session-token" : "authjs.session-token",
        options: {
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          secure: isProd,
        },
      },
    },
    pages: {
      signIn: "/login",
    },
    callbacks: {
      async session({ session, user }) {
        if (session.user && user) {
          session.user.id = user.id;
          if (hasDatabase) {
            const db = getDb();
            const [row] = await db
              .select({ defaultCurrency: users.defaultCurrency, name: users.name })
              .from(users)
              .where(eq(users.id, user.id))
              .limit(1);
            session.user.defaultCurrency = row?.defaultCurrency ?? "THB";
            if (row?.name) session.user.name = row.name;
          } else {
            session.user.defaultCurrency = "THB";
          }
        }
        return session;
      },
    },
    events: {
      async createUser({ user }) {
        if (user.id && hasDatabase) {
          try {
            await ensureUserWorkspace(user.id, "THB");
          } catch (err) {
            console.error("[auth] Failed to provision starter workspace:", err instanceof Error ? err.message : "unknown");
          }
        }
      },
    },
  };
});
