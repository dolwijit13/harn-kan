"use client";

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
        throw new Error(body.error ?? "Invalid invite link");
      }
      const data = (await res.json()) as { group: { id: string } };
      if (typeof window !== "undefined") {
        window.localStorage.setItem("harn-kan:active-group-id", data.group.id);
      }
      await queryClient.invalidateQueries({ queryKey: ["groups"] });
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to join space");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-7 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand text-base font-bold text-white">
          HK
        </div>
        <div>
          <h1 className="text-lg font-bold text-ink">Join Shared Space</h1>
          <p className="mt-1 text-sm text-ink-muted">
            You&apos;ve been invited to split expenses together on Harn-Kan.
          </p>
        </div>

        {error && (
          <div className="rounded-xl bg-owe-soft p-3 text-xs font-medium text-owe">
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={() => void handleJoin()}
          disabled={loading}
          className="w-full rounded-xl bg-brand py-3 text-sm font-semibold text-white hover:bg-brand-hover transition-colors disabled:opacity-60"
        >
          {loading ? "Joining..." : "Accept Invite & Join"}
        </button>
      </div>
    </main>
  );
}
