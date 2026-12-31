"use client";

import { useState } from "react";
import { ConfirmDialog } from "./confirm-dialog";
import { useWorkspace } from "./workspace-provider";
import { formatMoneyFromDecimal } from "@/lib/currencies";
import { formatDisplayDate, getTodayDateString, transferLabel } from "@/lib/utils";
import type { SettlementDTO } from "@/lib/types";

export function SettlementList({ settlements }: { settlements: SettlementDTO[] }) {
  const { me, openSettleUp, invalidateWorkspace } = useWorkspace();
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
        throw new Error(body.error ?? "ยกเลิกการโอนไม่สำเร็จ");
      }
      await invalidateWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "ยกเลิกการโอนไม่สำเร็จ");
    } finally {
      setLoading(false);
      setUndoing(null);
    }
  };

  const isRejecting = undoing !== null && undoing.createdBy !== me?.id;

  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="hk-error">
          {error}
        </p>
      )}

      {settlements.length === 0 ? (
        <div className="rounded-xl bg-surface p-6 text-center">
          <p className="text-[15px] font-semibold text-ink">ยังไม่มีการโอน</p>
          <p className="mt-1 text-sm text-ink-muted">โอนเงินคืนกันแล้ว บันทึกไว้ที่นี่ได้</p>
        </div>
      ) : (
        <ul className="hk-list">
          {settlements.map((s) => (
            <li key={s.id}>
              <div className="min-w-0 flex-1">
                <p className="break-words">{transferLabel(s, me?.id)}</p>
                <p className="text-[13px] text-ink-muted">
                  {formatDisplayDate(getTodayDateString(new Date(s.settledAt)))}
                </p>
                {s.note && <p className="break-words text-[13px] text-ink-muted">{s.note}</p>}
              </div>
              <div className="flex shrink-0 flex-col items-end">
                <span className="font-semibold tabular-nums">
                  {formatMoneyFromDecimal(s.amountBase, s.currency)}
                </span>
                {(s.createdBy === me?.id || s.toUserId === me?.id) && (
                  <button
                    type="button"
                    onClick={() => setUndoing(s)}
                    className="-mb-1 -mr-2 min-h-9 px-2 text-sm font-semibold text-ink-muted"
                  >
                    {s.createdBy === me?.id ? "ยกเลิก" : "ยังไม่ได้รับ"}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <button type="button" onClick={() => openSettleUp()} className="hk-btn w-full bg-surface text-brand">
        บันทึกการโอน
      </button>

      <ConfirmDialog
        open={Boolean(undoing)}
        title={isRejecting ? "ยังไม่ได้รับเงินนี้?" : "ยกเลิกการโอนนี้?"}
        description={
          undoing
            ? `${transferLabel(undoing, me?.id)} ${formatMoneyFromDecimal(undoing.amountBase, undoing.currency)} จะไม่ถูกนับ ยอดค้างจะกลับมาเหมือนเดิม และคนอื่นในกลุ่มจะได้แจ้งเตือน`
            : ""
        }
        confirmLabel={isRejecting ? "ยังไม่ได้รับ" : "ยกเลิกการโอน"}
        destructive
        loading={loading}
        onConfirm={() => void handleUndo()}
        onCancel={() => setUndoing(null)}
      />
    </div>
  );
}
