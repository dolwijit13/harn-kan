"use client";

import Image from "next/image";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";

export function InviteJoinClient({ code }: { code: string }) {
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
        throw new Error(body.error ?? "ลิงก์ชวนใช้ไม่ได้");
      }
      const data = (await res.json()) as { group: { id: string } };
      if (typeof window !== "undefined") {
        window.localStorage.setItem("harn-kan:active-group-id", data.group.id);
      }
      await queryClient.invalidateQueries({ queryKey: ["groups"] });
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "เข้ากลุ่มไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-8 px-6 py-12">
      <div>
        <Image src="/icons/icon-192.png" alt="" width={64} height={64} className="rounded-2xl" />
        <h1 className="mt-5 text-[28px] font-bold tracking-tight text-ink">มีคนชวนคุณเข้ากลุ่ม</h1>
        <p className="mt-1 text-[17px] leading-relaxed text-ink-muted">
          เข้ากลุ่มเพื่อหารค่าใช้จ่ายด้วยกันในแอปหารกัน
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
          {loading ? "กำลังเข้ากลุ่ม..." : "เข้ากลุ่ม"}
        </button>
      </div>
    </main>
  );
}
