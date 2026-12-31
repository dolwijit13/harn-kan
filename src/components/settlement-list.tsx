"use client";

import { useState } from "react";
import { HandCoins } from "lucide-react";
import { ConfirmDialog } from "./confirm-dialog";
import { useWorkspace } from "./workspace-provider";
import { formatMoneyFromDecimal } from "@/lib/currencies";
import type { SettlementDTO } from "@/lib/types";

export function SettlementList({ settlements }: { settlements: SettlementDTO[] }) {
  const { me, invalidateWorkspace } = useWorkspace();
  const [undoing, setUndoing] = useState<SettlementDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleUndo = async () => {
    if (!undoing) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/settlements/${undoing.id}`, { method: "DELETE" });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? "Failed to undo the settlement");
      }
      await invalidateWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to undo the settlement");
    } finally {
      setLoading(false);
      setUndoing(null);
    }
  };

  if (settlements.length === 0) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-8 text-center">
        <p className="text-sm font-medium text-ink">No settlements recorded yet</p>
        <p className="mt-1 text-xs text-ink-muted">
          Use &ldquo;Settle Up&rdquo; on the Home screen when transferring money back.
        </p>
      </div>
    );
  }

  const isRejecting = undoing !== null && undoing.createdBy !== me?.id;

  return (
    <>
      {error && (
        <p role="alert" className="rounded-xl bg-owe-soft px-3 py-2 text-xs font-medium text-owe">
          {error}
        </p>
      )}
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {settlements.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <HandCoins className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink">
                  {s.fromUserName ?? "Member"} paid {s.toUserName ?? "Member"}
                </p>
                <p className="text-xs text-ink-muted truncate">
                  {new Date(s.settledAt).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                  {s.note ? ` · ${s.note}` : ""}
                </p>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-sm font-semibold tabular-nums text-brand">
                {formatMoneyFromDecimal(s.amountBase, s.currency)}
              </p>
              {(s.createdBy === me?.id || s.toUserId === me?.id) && (
                <button
                  type="button"
                  onClick={() => setUndoing(s)}
                  className="mt-1 rounded-lg border border-line px-2.5 py-1 text-xs font-semibold text-ink hover:bg-owe-soft hover:text-owe transition-colors"
                >
                  {s.createdBy === me?.id ? "Undo" : "Not received"}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={Boolean(undoing)}
        title={isRejecting ? "Payment not received?" : "Undo this settlement?"}
        description={
          undoing
            ? `${formatMoneyFromDecimal(undoing.amountBase, undoing.currency)} from ${undoing.fromUserName ?? "Member"} to ${undoing.toUserName ?? "Member"} will stop counting, and the debt will be open again. The other members will be notified.`
            : ""
        }
        confirmLabel={isRejecting ? "Not received" : "Undo"}
        destructive
        loading={loading}
        onConfirm={() => void handleUndo()}
        onCancel={() => setUndoing(null)}
      />
    </>
  );
}
