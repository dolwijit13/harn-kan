import { redirect } from "next/navigation";
import { auth, isAuthConfigured, signIn } from "@/lib/auth";
import { ArrowRightLeft, BarChart3, Globe } from "lucide-react";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  const session = await auth();
  const params = await searchParams;
  const safeCallback =
    params.callbackUrl && params.callbackUrl.startsWith("/") && !params.callbackUrl.startsWith("//")
      ? params.callbackUrl
      : "/";

  if (session?.user) {
    redirect(safeCallback);
  }

  const configured = isAuthConfigured();

  async function handleGoogleSignIn() {
    "use server";
    await signIn("google", { redirectTo: safeCallback });
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-12">
      <div className="w-full max-w-sm space-y-6 rounded-2xl border border-line bg-surface p-7">
        <div className="space-y-2 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand text-base font-bold text-white">
            HK
          </div>
          <h1 className="text-xl font-bold tracking-tight text-ink">
            Harn-Kan (หารกัน)
          </h1>
          <p className="text-sm text-ink-muted">
            Split shared expenses effortlessly with your partner on iOS, Android, and Web.
          </p>
        </div>

        <ul className="space-y-2.5 rounded-xl border border-line bg-surface-muted p-4 text-xs text-ink">
          <li className="flex items-center gap-2.5">
            <ArrowRightLeft className="h-4 w-4 shrink-0 text-brand" />
            <span>Couple-first balances & 5 split modes</span>
          </li>
          <li className="flex items-center gap-2.5">
            <Globe className="h-4 w-4 shrink-0 text-brand" />
            <span>Multi-currency with auto FX & manual override</span>
          </li>
          <li className="flex items-center gap-2.5">
            <BarChart3 className="h-4 w-4 shrink-0 text-brand" />
            <span>Monthly category & trend analytics charts</span>
          </li>
        </ul>

        {configured ? (
          <form action={handleGoogleSignIn}>
            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-brand px-4 py-3 text-sm font-semibold text-white hover:bg-brand-hover transition-colors"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                />
              </svg>
              Continue with Google
            </button>
          </form>
        ) : (
          <div className="rounded-xl border border-line bg-owe-soft p-4 text-xs text-owe leading-relaxed">
            <p className="font-semibold">Google OAuth not configured yet</p>
            <p className="mt-1">
              Set <code>DATABASE_URL</code>, <code>AUTH_SECRET</code>,{" "}
              <code>AUTH_GOOGLE_ID</code>, and <code>AUTH_GOOGLE_SECRET</code> in your
              environment variables to enable sign-in.
            </p>
          </div>
        )}

        <p className="text-center text-[11px] text-ink-muted">
          Add to Home Screen on iOS Safari or Android Chrome for the full app experience.
        </p>
      </div>
    </main>
  );
}
