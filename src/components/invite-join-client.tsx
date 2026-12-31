"use client";

import Image from "next/image";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useLanguage } from "./language-provider";
import { errorText } from "@/lib/i18n";

export function InviteJoinClient({ code }: { code: string }) {
  const { language, t } = useLanguage();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleJoin = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/groups/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteCode: code }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? t("ลิงก์ชวนใช้ไม่ได้", "This invite link doesn't work"));
      }
      const data = (await res.json()) as { group: { id: string } };
      if (typeof window !== "undefined") {
        window.localStorage.setItem("harn-kan:active-group-id", data.group.id);
      }
      await queryClient.invalidateQueries({ queryKey: ["groups"] });
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(errorText(err, language));
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-8 px-6 py-12">
      <div>
        <Image src="/icons/icon-192.png" alt="" width={64} height={64} className="rounded-2xl" />
        <h1 className="mt-5 text-[28px] font-bold tracking-tight text-ink">
          {t("มีคนชวนคุณเข้ากลุ่ม", "You're invited to a group")}
        </h1>
        <p className="mt-1 text-[17px] leading-relaxed text-ink-muted">
          {t("เข้ากลุ่มเพื่อหารค่าใช้จ่ายด้วยกันในแอปหารกัน", "Join to split expenses together in Harn Kan")}
        </p>
      </div>

      <div className="space-y-3">
        {error && (
          <p className="hk-error" role="alert">
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={() => void handleJoin()}
          disabled={loading}
          className="hk-btn hk-btn-primary min-h-[52px] w-full"
        >
          {loading ? t("กำลังเข้ากลุ่ม...", "Joining...") : t("เข้ากลุ่ม", "Join group")}
        </button>
      </div>
    </main>
  );
}
