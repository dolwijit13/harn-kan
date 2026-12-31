"use client";

import { useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { ModalShell } from "./modal-shell";
import { CategoryIcon } from "./category-icon";
import { useWorkspace } from "./workspace-provider";
import { SUPPORTED_CURRENCIES, formatMoneyFromCents } from "@/lib/currencies";
import {
  calculateSplits,
  centsToDecimal,
  convertToBaseCents,
  decimalToCents,
} from "@/lib/money";
import { getTodayDateString } from "@/lib/utils";
import type { SplitType } from "@/db/schema";

const SPLIT_MODES: Array<{ value: SplitType; label: string }> = [
  { value: "equal", label: "Equal" },
  { value: "exact", label: "Exact" },
  { value: "percentage", label: "%" },
  { value: "shares", label: "Shares" },
  { value: "full_owed", label: "100%" },
];

export function ExpenseSheet() {
  const {
    me,
    activeGroup,
    expenseSheetOpen,
    editingExpense,
    closeExpenseSheet,
    invalidateWorkspace,
  } = useWorkspace();

  const members = useMemo(() => activeGroup?.members ?? [], [activeGroup]);
  const categories = useMemo(() => activeGroup?.categories ?? [], [activeGroup]);
  const baseCurrency = activeGroup?.defaultCurrency ?? "THB";

  const [description, setDescription] = useState("");
  const [originalAmount, setOriginalAmount] = useState("");
  const [originalCurrency, setOriginalCurrency] = useState(me?.defaultCurrency ?? "THB");
  const [exchangeRate, setExchangeRate] = useState("1.000000");
  const [fxSource, setFxSource] = useState<"identity" | "cache" | "frankfurter" | "manual">("identity");
  const [fxLoading, setFxLoading] = useState(false);
  const [paidBy, setPaidBy] = useState(me?.id ?? "");
  const [splitType, setSplitType] = useState<SplitType>("equal");
  const [categoryId, setCategoryId] = useState("");
  const [expenseDate, setExpenseDate] = useState(getTodayDateString());
  const [note, setNote] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!expenseSheetOpen || !activeGroup || !me) return;
    setError(null);

    if (editingExpense) {
      setDescription(editingExpense.description);
      setOriginalAmount(editingExpense.originalAmount);
      setOriginalCurrency(editingExpense.originalCurrency);
      setExchangeRate(Number(editingExpense.exchangeRate).toFixed(6));
      setFxSource(
        editingExpense.originalCurrency === editingExpense.baseCurrency ? "identity" : "manual"
      );
      setPaidBy(editingExpense.paidBy);
      setSplitType(editingExpense.splitType);
      setCategoryId(editingExpense.categoryId);
      setExpenseDate(editingExpense.expenseDate);
      setNote(editingExpense.note ?? "");
      const splitUserIds = editingExpense.splits.map((s) => s.userId);
      setSelectedIds(
        editingExpense.splitType === "full_owed"
          ? splitUserIds
          : splitUserIds.length > 0
            ? splitUserIds
            : members.map((m) => m.id)
      );
      const nextVals: Record<string, string> = {};
      for (const s of editingExpense.splits) {
        if (editingExpense.splitType === "exact") {
          nextVals[s.userId] = s.owedAmountBase;
        } else if (s.shareValue) {
          nextVals[s.userId] = String(Number(s.shareValue));
        }
      }
      setCustomValues(nextVals);
    } else {
      setDescription("");
      setOriginalAmount("");
      setOriginalCurrency(me.defaultCurrency || baseCurrency);
      setExchangeRate("1.000000");
      setFxSource("identity");
      setPaidBy(me.id);
      setSplitType("equal");
      setCategoryId(categories[0]?.id ?? "");
      setExpenseDate(getTodayDateString());
      setNote("");
      setSelectedIds(members.map((m) => m.id));
      setCustomValues({});
    }
  }, [expenseSheetOpen, editingExpense, activeGroup, me, baseCurrency, members, categories]);

  const fetchFxRate = async (from: string, to: string, date: string) => {
    if (from === to) {
      setExchangeRate("1.000000");
      setFxSource("identity");
      return;
    }
    setFxLoading(true);
    try {
      const params = new URLSearchParams({ from, to, date });
      const res = await fetch(`/api/fx?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error ?? "Unable to fetch FX rate. You can type it manually.");
        setFxSource("manual");
        return;
      }
      const data = (await res.json()) as { rate: string; source: "cache" | "frankfurter" | "identity" };
      setExchangeRate(data.rate);
      setFxSource(data.source);
      setError(null);
    } catch {
      setError("Network error while fetching FX rate. Enter rate manually.");
      setFxSource("manual");
    } finally {
      setFxLoading(false);
    }
  };

  useEffect(() => {
    if (!expenseSheetOpen) return;
    if (editingExpense && editingExpense.originalCurrency === originalCurrency && editingExpense.expenseDate === expenseDate) {
      return;
    }
    if (originalCurrency === baseCurrency) {
      setExchangeRate("1.000000");
      setFxSource("identity");
      return;
    }
    void fetchFxRate(originalCurrency, baseCurrency, expenseDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [originalCurrency, baseCurrency, expenseDate, expenseSheetOpen]);

  const preview = useMemo(() => {
    try {
      if (!originalAmount || Number(originalAmount) <= 0) return null;
      const origCents = decimalToCents(originalAmount);
      const baseCents =
        originalCurrency === baseCurrency
          ? origCents
          : convertToBaseCents(origCents, exchangeRate || "1");

      const activeParticipants =
        splitType === "full_owed"
          ? members
              .filter((m) =>
                selectedIds.length > 0 ? selectedIds.includes(m.id) && m.id !== paidBy : m.id !== paidBy
              )
              .map((m) => ({ userId: m.id }))
          : members
              .filter((m) => selectedIds.includes(m.id))
              .map((m) => ({
                userId: m.id,
                value:
                  splitType === "exact"
                    ? customValues[m.id] || "0"
                    : splitType === "percentage"
                      ? customValues[m.id] || "0"
                      : splitType === "shares"
                        ? customValues[m.id] || "1"
                        : undefined,
              }));

      if (activeParticipants.length === 0) {
        return { baseCents, splits: null, error: "Select at least one participant" };
      }

      const splits = calculateSplits({
        baseAmountCents: baseCents,
        splitType,
        participants: activeParticipants,
        paidByUserId: paidBy,
      });

      return { baseCents, splits, error: null };
    } catch (e) {
      return {
        baseCents: 0,
        splits: null,
        error: e instanceof Error ? e.message : "Invalid split",
      };
    }
  }, [originalAmount, originalCurrency, baseCurrency, exchangeRate, splitType, members, selectedIds, customValues, paidBy]);

  const toggleParticipant = (userId: string) => {
    setSelectedIds((prev) => {
      if (splitType === "full_owed") {
        return [userId];
      }
      if (prev.includes(userId)) {
        if (prev.length === 1) return prev;
        return prev.filter((id) => id !== userId);
      }
      return [...prev, userId];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;
    setError(null);

    if (!description.trim()) {
      setError("Please enter a description");
      return;
    }
    if (!originalAmount || Number(originalAmount) <= 0) {
      setError("Please enter a valid positive amount");
      return;
    }
    if (!categoryId) {
      setError("Please select a category");
      return;
    }

    const activeParticipants =
      splitType === "full_owed"
        ? members
            .filter((m) =>
              selectedIds.length > 0 ? selectedIds.includes(m.id) && m.id !== paidBy : m.id !== paidBy
            )
            .map((m) => ({ userId: m.id }))
        : members
            .filter((m) => selectedIds.includes(m.id))
            .map((m) => ({
              userId: m.id,
              value:
                splitType === "exact"
                  ? customValues[m.id] || "0"
                  : splitType === "percentage"
                    ? customValues[m.id] || "0"
                    : splitType === "shares"
                      ? customValues[m.id] || "1"
                      : undefined,
            }));

    if (activeParticipants.length === 0) {
      setError("Select who owes this expense");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        ...(editingExpense ? {} : { groupId: activeGroup.id }),
        description: description.trim(),
        originalAmount: centsToDecimal(decimalToCents(originalAmount)),
        originalCurrency,
        exchangeRate: originalCurrency === baseCurrency ? "1.000000" : exchangeRate,
        paidBy,
        splitType,
        categoryId,
        expenseDate,
        note: note.trim() || null,
        participants: activeParticipants,
      };

      const url = editingExpense ? `/api/expenses/${editingExpense.id}` : "/api/expenses";
      const method = editingExpense ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? "Failed to save expense");
      }

      await invalidateWorkspace();
      closeExpenseSheet();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save expense");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      open={expenseSheetOpen}
      onClose={closeExpenseSheet}
      title={editingExpense ? "Edit Expense" : "Add Expense"}
      wide
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Amount + Currency */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-muted">Amount & Currency</label>
          <div className="flex gap-2">
            <select
              value={originalCurrency}
              onChange={(e) => setOriginalCurrency(e.target.value)}
              className="w-28 rounded-xl border border-line bg-surface-muted px-3 py-2.5 text-sm font-semibold text-ink focus:border-brand focus:outline-none"
              aria-label="Currency"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} ({c.symbol})
                </option>
              ))}
            </select>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              placeholder="0.00"
              value={originalAmount}
              onChange={(e) => setOriginalAmount(e.target.value)}
              className="flex-1 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-lg font-semibold tabular-nums text-ink focus:border-brand focus:outline-none"
              required
            />
          </div>
        </div>

        {/* Multi-Currency FX Snapshot & Manual Override */}
        {originalCurrency !== baseCurrency && (
          <div className="rounded-xl border border-line bg-surface-muted p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-ink-muted">
                FX Rate (1 {originalCurrency} → {baseCurrency})
              </span>
              <button
                type="button"
                onClick={() => void fetchFxRate(originalCurrency, baseCurrency, expenseDate)}
                disabled={fxLoading}
                className="inline-flex items-center gap-1 font-medium text-brand hover:underline"
              >
                <RefreshCw className={`h-3 w-3 ${fxLoading ? "animate-spin" : ""}`} />
                {fxSource === "manual" ? "Fetch auto" : "Refresh"}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                inputMode="decimal"
                step="0.000001"
                min="0.000001"
                value={exchangeRate}
                onChange={(e) => {
                  setExchangeRate(e.target.value);
                  setFxSource("manual");
                }}
                className="w-36 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm font-medium tabular-nums text-ink focus:border-brand focus:outline-none"
                aria-label="Exchange rate"
              />
              <span className="text-xs text-ink-muted">
                {preview?.baseCents
                  ? `≈ ${formatMoneyFromCents(preview.baseCents, baseCurrency)}`
                  : "Enter amount"}
                {fxSource === "manual" ? " · manual override" : fxSource === "cache" ? " · cached ECB" : " · ECB"}
              </span>
            </div>
          </div>
        )}

        {/* Description */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-muted">Description</label>
          <input
            type="text"
            placeholder="Dinner, Lawson snacks, MRT..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={120}
            className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-brand focus:outline-none"
            required
          />
        </div>

        {/* Category Pills */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-muted">Category</label>
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => {
              const active = cat.id === categoryId;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryId(cat.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "border-brand bg-brand-soft text-brand"
                      : "border-line bg-surface text-ink-muted hover:text-ink"
                  }`}
                >
                  <CategoryIcon name={cat.icon} className="h-3.5 w-3.5" />
                  <span>{cat.nameTh}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Date & Paid By */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-muted">Date</label>
            <input
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              required
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-muted">Paid by</label>
            <select
              value={paidBy}
              onChange={(e) => setPaidBy(e.target.value)}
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

        {/* Split Mode Tabs */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-muted">Split method</label>
          <div className="grid grid-cols-5 gap-1 rounded-xl bg-surface-muted p-1">
            {SPLIT_MODES.map((mode) => (
              <button
                key={mode.value}
                type="button"
                onClick={() => {
                  setSplitType(mode.value);
                  if (mode.value === "full_owed") {
                    const other = members.find((m) => m.id !== paidBy);
                    setSelectedIds(other ? [other.id] : [paidBy]);
                  } else if (selectedIds.length === 0) {
                    setSelectedIds(members.map((m) => m.id));
                  }
                }}
                className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
                  splitType === mode.value
                    ? "bg-surface text-ink shadow-sm"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <div className="mt-2.5 space-y-2 rounded-xl border border-line p-3">
            {members.map((m) => {
              const disabledForFull = splitType === "full_owed" && m.id === paidBy && members.length > 1;
              const isSelected = selectedIds.includes(m.id);
              const splitPreview = preview?.splits?.find((s) => s.userId === m.id);
              return (
                <div
                  key={m.id}
                  className={`flex items-center justify-between gap-2 ${disabledForFull ? "opacity-45" : ""}`}
                >
                  <label className="flex items-center gap-2 text-sm text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isSelected && !disabledForFull}
                      disabled={disabledForFull}
                      onChange={() => toggleParticipant(m.id)}
                      className="h-4 w-4 rounded accent-teal-700"
                    />
                    <span className="truncate max-w-[140px]">
                      {m.id === me?.id ? `${m.name ?? "Me"} (You)` : (m.name ?? m.email)}
                    </span>
                  </label>

                  <div className="flex items-center gap-2">
                    {isSelected &&
                      !disabledForFull &&
                      (splitType === "exact" || splitType === "percentage" || splitType === "shares") && (
                        <input
                          type="number"
                          inputMode="decimal"
                          step={splitType === "exact" ? "0.01" : "0.1"}
                          min="0"
                          placeholder={splitType === "shares" ? "1" : "0"}
                          value={customValues[m.id] ?? ""}
                          onChange={(e) =>
                            setCustomValues((prev) => ({ ...prev, [m.id]: e.target.value }))
                          }
                          className="w-20 rounded-lg border border-line bg-surface px-2 py-1 text-right text-xs tabular-nums text-ink focus:border-brand focus:outline-none"
                        />
                      )}
                    <span className="min-w-[68px] text-right text-xs font-medium tabular-nums text-ink-muted">
                      {splitPreview
                        ? formatMoneyFromCents(splitPreview.owedCents, baseCurrency)
                        : "—"}
                    </span>
                  </div>
                </div>
              );
            })}
            {preview?.error && (
              <p className="pt-1 text-xs text-owe">{preview.error}</p>
            )}
          </div>
        </div>

        {/* Note */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-muted">Note (optional)</label>
          <input
            type="text"
            placeholder="Paid via YouTrip, split dessert separately..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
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
          {submitting
            ? "Saving..."
            : editingExpense
              ? "Save Changes"
              : "Save Expense"}
        </button>
      </form>
    </ModalShell>
  );
}
