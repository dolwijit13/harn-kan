import Image from "next/image";
import { redirect } from "next/navigation";
import { auth, isAuthConfigured, signIn } from "@/lib/auth";
import { PICK_TEXT } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";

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
  const t = PICK_TEXT[await getLanguage()];

  async function handleGoogleSignIn() {
    "use server";
    await signIn("google", { redirectTo: safeCallback });
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-8 px-6 py-12">
      <div>
        <Image src="/icons/icon-192.png" alt="" width={64} height={64} className="rounded-2xl" />
        <h1 className="mt-5 text-[32px] font-bold tracking-tight text-ink">
          {t("หารกัน", "Harn Kan")}
        </h1>
        <p className="mt-1 text-[17px] leading-relaxed text-ink-muted">
          <span className="inline-block">
            {t("จดค่าใช้จ่ายที่จ่ายด้วยกัน", "Write down what you pay for together,")}
          </span>{" "}
          <span className="inline-block">
            {t("แล้วดูว่าใครต้องโอนให้ใคร", "then see who pays whom")}
          </span>
        </p>
      </div>

      {configured ? (
        <form action={handleGoogleSignIn}>
          <button type="submit" className="hk-btn hk-btn-primary min-h-[52px] w-full">
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
              />
            </svg>
            {t("เข้าสู่ระบบด้วย Google", "Sign in with Google")}
          </button>
        </form>
      ) : (
        <div className="hk-error">
          <p className="font-semibold">
            {t("ยังไม่ได้ตั้งค่า Google OAuth", "Google OAuth isn't set up")}
          </p>
          <p className="mt-1">
            {t("ใส่ค่า", "Set")} <code>DATABASE_URL</code>, <code>AUTH_SECRET</code>,{" "}
            <code>AUTH_GOOGLE_ID</code> {t("และ", "and")} <code>AUTH_GOOGLE_SECRET</code>{" "}
            {t("ใน environment variables ก่อน", "in the environment variables first")}
          </p>
        </div>
      )}
    </main>
  );
}
