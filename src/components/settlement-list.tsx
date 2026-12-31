"use client";

import { useState } from "react";
import { ConfirmDialog } from "./confirm-dialog";
import { useWorkspace } from "./workspace-provider";
import { useLanguage } from "./language-provider";
import { formatMoneyFromDecimal } from "@/lib/currencies";
import { errorText } from "@/lib/i18n";
import { formatDisplayDate, getTodayDateString, transferLabel } from "@/lib/utils";
import type { SettlementDTO } from "@/lib/types";

export function SettlementList({ settlements }: { settlements: SettlementDTO[] }) {
  const { language, t } = useLanguage();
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
        throw new Error(body.error ?? t("ยกเลิกการโอนไม่สำเร็จ", "Couldn't undo the transfer"));
      }
      await invalidateWorkspace();
    } catch (err) {
      setError(errorText(err, language));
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
          <p className="text-[15px] font-semibold text-ink">
            {t("ยังไม่มีการโอน", "No transfers yet")}
          </p>
          <p className="mt-1 text-sm text-ink-muted">
            {t("โอนเงินคืนกันแล้ว บันทึกไว้ที่นี่ได้", "When someone pays someone back, record it here")}
          </p>
        </div>
      ) : (
        <ul className="hk-list">
          {settlements.map((s) => (
            <li key={s.id}>
              <div className="min-w-0 flex-1">
                <p className="break-words">{transferLabel(s, me?.id, t)}</p>
                <p className="text-[13px] text-ink-muted">
                  {formatDisplayDate(getTodayDateString(new Date(s.settledAt)), language)}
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
                    {s.createdBy === me?.id ? t("ยกเลิก", "Undo") : t("ยังไม่ได้รับ", "Not received")}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={() => openSettleUp()}
        className="hk-btn w-full bg-surface text-brand"
      >
        {t("บันทึกการโอน", "Record a transfer")}
      </button>

      <ConfirmDialog
        open={Boolean(undoing)}
        title={
          isRejecting
            ? t("ยังไม่ได้รับเงินนี้?", "Didn't get this money?")
            : t("ยกเลิกการโอนนี้?", "Undo this transfer?")
        }
        description={
          undoing
            ? `${transferLabel(undoing, me?.id, t)} ${formatMoneyFromDecimal(undoing.amountBase, undoing.currency)} ${t("จะไม่ถูกนับ ยอดค้างจะกลับมาเหมือนเดิม และคนอื่นในกลุ่มจะได้แจ้งเตือน", "won't count anymore. The debt comes back, and the others in the group get a notification")}`
            : ""
        }
        confirmLabel={
          isRejecting ? t("ยังไม่ได้รับ", "Not received") : t("ยกเลิกการโอน", "Undo transfer")
        }
        destructive
        loading={loading}
        onConfirm={() => void handleUndo()}
        onCancel={() => setUndoing(null)}
      />
    </div>
  );
}
