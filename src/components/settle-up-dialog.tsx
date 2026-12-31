"use client";

import { useEffect, useMemo, useState } from "react";
import { ModalShell } from "./modal-shell";
import { useWorkspace } from "./workspace-provider";
import { getCurrencyInfo } from "@/lib/currencies";
import { centsToDecimal, decimalToCents } from "@/lib/money";

export function SettleUpDialog() {
  const {
    me,
    activeGroup,
    settleSheetOpen,
    settlePrefill,
    closeSettleSheet,
    invalidateWorkspace,
  } = useWorkspace();

  const members = useMemo(() => activeGroup?.members ?? [], [activeGroup]);
  const baseCurrency = activeGroup?.defaultCurrency ?? "THB";
  const currencySymbol = getCurrencyInfo(baseCurrency).symbol;

  const [fromUserId, setFromUserId] = useState("");
  const [toUserId, setToUserId] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Selects who pays whom and fills in the suggested transfer between them, or nothing. */
  const selectPair = (from: string, to: string) => {
    const debt = activeGroup?.simplifiedDebts.find(
      (d) => d.fromUserId === from && d.toUserId === to
    );
    setFromUserId(from);
    setToUserId(to);
    setAmount(debt?.amountBase ?? "");
  };

  useEffect(() => {
    if (!settleSheetOpen || !activeGroup || !me) return;
    setError(null);
    setNote("");

    if (settlePrefill) {
      setFromUserId(settlePrefill.fromUserId);
      setToUserId(settlePrefill.toUserId);
      setAmount(settlePrefill.amount);
      return;
    }

    const [myLargestDebt] = activeGroup.simplifiedDebts
      .filter((d) => d.fromUserId === me.id || d.toUserId === me.id)
      .sort((a, b) => b.amountCents - a.amountCents);
    const other = members.find((m) => m.id !== me.id);
    if (myLargestDebt) {
      selectPair(myLargestDebt.fromUserId, myLargestDebt.toUserId);
    } else if (other) {
      selectPair(me.id, other.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settleSheetOpen, settlePrefill, activeGroup, me, members]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;
    setError(null);

    if (fromUserId === toUserId) {
      setError("Please select two different members.");
      return;
    }
    if (!amount || Number(amount) <= 0) {
      setError("Please enter a valid settlement amount.");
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
        throw new Error(body.error ?? "Failed to record settlement");
      }

      await invalidateWorkspace();
      closeSettleSheet();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record settlement");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell open={settleSheetOpen} onClose={closeSettleSheet} title="Settle Up">
      {members.length < 2 ? (
        <p className="text-sm text-ink-muted">
          Invite your partner or friends to this space first before recording a settlement.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted">Paid by</label>
              <select
                value={fromUserId}
                onChange={(e) => selectPair(e.target.value, toUserId)}
                className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id === me?.id ? `${m.name ?? "Me"} (You)` : (m.name ?? m.email)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted">Paid to</label>
              <select
                value={toUserId}
                onChange={(e) => selectPair(fromUserId, e.target.value)}
                className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id === me?.id ? `${m.name ?? "Me"} (You)` : (m.name ?? m.email)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-muted">
              Amount ({baseCurrency})
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-ink-muted">
                {currencySymbol}
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface pl-9 pr-3.5 py-2.5 text-lg font-semibold tabular-nums text-ink focus:border-brand focus:outline-none"
                required
              />
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              Recorded separately — never counted as monthly spending in Analytics.
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-muted">
              Note (optional)
            </label>
            <input
              type="text"
              placeholder="PromptPay transfer, cash..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={300}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-2 text-sm text-ink focus:border-brand focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-owe-soft px-3.5 py-2.5 text-xs font-medium text-owe">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-brand py-3 text-sm font-semibold text-white hover:bg-brand-hover transition-colors disabled:opacity-60"
          >
            {submitting ? "Recording..." : "Record Settlement"}
          </button>
        </form>
      )}
    </ModalShell>
  );
}
