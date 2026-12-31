"use client";

import { useState } from "react";
import { ModalShell } from "./modal-shell";
import { useWorkspace } from "./workspace-provider";
import { useLanguage } from "./language-provider";
import { getCurrencyInfo } from "@/lib/currencies";
import { errorText } from "@/lib/i18n";
import { centsToDecimal, decimalToCents } from "@/lib/money";
import type { GroupDetailDTO, MeDTO } from "@/lib/types";

export function SettleUpDialog() {
  const { t } = useLanguage();
  const { me, activeGroup, settleSheetOpen, closeSettleSheet } = useWorkspace();

  return (
    <ModalShell
      open={settleSheetOpen}
      onClose={closeSettleSheet}
      title={t("บันทึกการโอน", "Record a transfer")}
    >
      {!me || !activeGroup ? (
        <div className="h-64 animate-pulse rounded-xl bg-surface-muted" />
      ) : activeGroup.members.length > 1 ? (
        <SettleUpForm key={activeGroup.id} me={me} activeGroup={activeGroup} />
      ) : (
        <p className="pb-4 text-[15px] text-ink-muted">
          {t(
            "ชวนเพื่อนเข้ากลุ่มก่อน แล้วค่อยบันทึกการโอน",
            "Invite someone to the group first, then record a transfer"
          )}
        </p>
      )}
    </ModalShell>
  );
}

/** Returns the largest suggested transfer that includes the member, or an empty one to another member. */
function getSuggestedTransfer(activeGroup: GroupDetailDTO, meId: string) {
  const [largest] = activeGroup.simplifiedDebts
    .filter((d) => d.fromUserId === meId || d.toUserId === meId)
    .sort((a, b) => b.amountCents - a.amountCents);
  if (largest) {
    return {
      fromUserId: largest.fromUserId,
      toUserId: largest.toUserId,
      amount: largest.amountBase,
    };
  }
  const other = activeGroup.members.find((m) => m.id !== meId);
  return { fromUserId: meId, toUserId: other?.id ?? "", amount: "" };
}

function SettleUpForm({ me, activeGroup }: { me: MeDTO; activeGroup: GroupDetailDTO }) {
  const { language, t } = useLanguage();
  const { settlePrefill, closeSettleSheet, invalidateWorkspace } = useWorkspace();
  const members = activeGroup.members;
  const baseCurrency = activeGroup.defaultCurrency;
  const currencySymbol = getCurrencyInfo(baseCurrency).symbol;

  const [initial] = useState(() => settlePrefill ?? getSuggestedTransfer(activeGroup, me.id));
  const [fromUserId, setFromUserId] = useState(initial.fromUserId);
  const [toUserId, setToUserId] = useState(initial.toUserId);
  const [amount, setAmount] = useState(initial.amount);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Selects who pays whom and fills in the suggested transfer between them, or nothing. */
  const selectPair = (from: string, to: string) => {
    const debt = activeGroup.simplifiedDebts.find(
      (d) => d.fromUserId === from && d.toUserId === to
    );
    setFromUserId(from);
    setToUserId(to);
    setAmount(debt?.amountBase ?? "");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (fromUserId === toUserId) {
      setError(t("คนโอนกับคนรับต้องเป็นคนละคน", "The payer and the receiver must be different people"));
      return;
    }
    if (!amount || Number(amount) <= 0) {
      setError(t("กรุณาใส่จำนวนเงิน", "Enter an amount"));
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/settlements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupId: activeGroup.id,
          fromUserId,
          toUserId,
          amountBase: centsToDecimal(decimalToCents(amount)),
          note: note.trim() || null,
        }),
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? t("บันทึกการโอนไม่สำเร็จ", "Couldn't record the transfer"));
      }

      await invalidateWorkspace();
      closeSettleSheet();
    } catch (err) {
      setError(errorText(err, language));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 pb-2">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="settle-from" className="hk-label">
            {t("คนโอน", "From")}
          </label>
          <select
            id="settle-from"
            value={fromUserId}
            onChange={(e) => selectPair(e.target.value, toUserId)}
            className="hk-field"
          >
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id === me.id ? t("คุณ", "You") : (m.name ?? m.email)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="settle-to" className="hk-label">
            {t("คนรับ", "To")}
          </label>
          <select
            id="settle-to"
            value={toUserId}
            onChange={(e) => selectPair(fromUserId, e.target.value)}
            className="hk-field"
          >
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id === me.id ? t("คุณ", "You") : (m.name ?? m.email)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label htmlFor="settle-amount" className="hk-label">
          {t("จำนวนเงิน", "Amount")} ({currencySymbol})
        </label>
        <input
          id="settle-amount"
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0.01"
          placeholder="0.00"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="hk-field !h-14 !text-2xl font-semibold tabular-nums"
          required
        />
      </div>

      <div>
        <label htmlFor="settle-note" className="hk-label">
          {t("โน้ต (ไม่ใส่ก็ได้)", "Note (optional)")}
        </label>
        <input
          id="settle-note"
          type="text"
          placeholder={t("เช่น พร้อมเพย์", "PromptPay...")}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={300}
          className="hk-field"
        />
      </div>

      {error && (
        <p className="hk-error" role="alert">
          {error}
        </p>
      )}

      <button type="submit" disabled={submitting} className="hk-btn hk-btn-primary w-full">
        {submitting ? t("กำลังบันทึก...", "Saving...") : t("บันทึก", "Save")}
      </button>
    </form>
  );
}
