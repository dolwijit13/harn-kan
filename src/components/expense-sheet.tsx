"use client";

import { useEffect, useMemo, useState } from "react";
import { ImagePlus, Plus, RefreshCw, Trash2 } from "lucide-react";
import { ModalShell } from "./modal-shell";
import { CategoryIcon } from "./category-icon";
import { useWorkspace } from "./workspace-provider";
import { SUPPORTED_CURRENCIES, formatMoneyFromCents } from "@/lib/currencies";
import { compressReceiptImage } from "@/lib/image-compress";
import {
  calculateItemizedSplits,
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
  { value: "itemized", label: "Items" },
];

interface DraftItemRow {
  id: string;
  name: string;
  amount: string;
  assignedUserIds: string[];
}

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
  const [itemRows, setItemRows] = useState<DraftItemRow[]>([]);
  const [serviceChargePct, setServiceChargePct] = useState("0");
  const [vatPct, setVatPct] = useState("0");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!expenseSheetOpen || !activeGroup || !me) return;
    setError(null);
    setReceiptFile(null);

    const allMemberIds = members.map((m) => m.id);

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
            : allMemberIds
      );
      const nextVals: Record<string, string> = {};
      for (const s of editingExpense.splits) {
        if (editingExpense.splitType === "exact") {
          nextVals[s.userId] = s.owedAmountBase;
        } else if (s.shareValue && editingExpense.splitType !== "itemized") {
          nextVals[s.userId] = String(Number(s.shareValue));
        }
      }
      setCustomValues(nextVals);

      if (editingExpense.splitType === "itemized" && editingExpense.itemizedData) {
        setItemRows(
          editingExpense.itemizedData.items.map((it, idx) => ({
            id: `it-${idx}-${Date.now()}`,
            name: it.name,
            amount: it.amount,
            assignedUserIds: it.assignedUserIds,
          }))
        );
        setServiceChargePct(editingExpense.itemizedData.serviceChargePct);
        setVatPct(editingExpense.itemizedData.vatPct);
      } else {
        setItemRows([{ id: `it-0-${Date.now()}`, name: "", amount: "", assignedUserIds: allMemberIds }]);
        setServiceChargePct("0");
        setVatPct("0");
      }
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
      setSelectedIds(allMemberIds);
      setCustomValues({});
      setItemRows([{ id: `it-0-${Date.now()}`, name: "", amount: "", assignedUserIds: allMemberIds }]);
      setServiceChargePct("0");
      setVatPct("0");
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
    if (
      editingExpense &&
      editingExpense.originalCurrency === originalCurrency &&
      editingExpense.expenseDate === expenseDate
    ) {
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
      if (splitType === "itemized") {
        const validItems = itemRows.filter((it) => it.amount && Number(it.amount) > 0);
        if (validItems.length === 0) {
          return { baseCents: 0, origTotalCents: 0, scCents: 0, vatCents: 0, splits: null, error: "Add item amounts to preview" };
        }
        const res = calculateItemizedSplits({
          items: validItems.map((it) => ({
            name: it.name.trim() || "Item",
            amount: it.amount,
            assignedUserIds: it.assignedUserIds,
          })),
          serviceChargePct: serviceChargePct || "0",
          vatPct: vatPct || "0",
          exchangeRate: originalCurrency === baseCurrency ? "1.000000" : exchangeRate || "1",
          paidByUserId: paidBy,
        });
        return {
          baseCents: res.baseAmountCents,
          origTotalCents: res.totalOriginalCents,
          scCents: res.serviceChargeOriginalCents,
          vatCents: res.vatOriginalCents,
          splits: res.splits,
          error: null,
        };
      }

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
        return { baseCents, origTotalCents: origCents, scCents: 0, vatCents: 0, splits: null, error: "Select at least one participant" };
      }

      const splits = calculateSplits({
        baseAmountCents: baseCents,
        splitType,
        participants: activeParticipants,
        paidByUserId: paidBy,
      });

      return { baseCents, origTotalCents: origCents, scCents: 0, vatCents: 0, splits, error: null };
    } catch (e) {
      return {
        baseCents: 0,
        origTotalCents: 0,
        scCents: 0,
        vatCents: 0,
        splits: null,
        error: e instanceof Error ? e.message : "Invalid split",
      };
    }
  }, [
    splitType,
    itemRows,
    serviceChargePct,
    vatPct,
    originalAmount,
    originalCurrency,
    baseCurrency,
    exchangeRate,
    members,
    selectedIds,
    customValues,
    paidBy,
  ]);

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

  const toggleItemAssignee = (rowId: string, userId: string) => {
    setItemRows((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const exists = row.assignedUserIds.includes(userId);
        if (exists && row.assignedUserIds.length === 1) return row;
        return {
          ...row,
          assignedUserIds: exists
            ? row.assignedUserIds.filter((id) => id !== userId)
            : [...row.assignedUserIds, userId],
        };
      })
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;
    setError(null);

    if (!description.trim()) {
      setError("Please enter a description");
      return;
    }
    if (!categoryId) {
      setError("Please select a category");
      return;
    }

    let finalOriginalAmount: string;
    let activeParticipants: Array<{ userId: string; value?: string }>;
    let itemizedPayload:
      | { items: Array<{ name: string; amount: string; assignedUserIds: string[] }>; serviceChargePct: string; vatPct: string }
      | null = null;

    if (splitType === "itemized") {
      const cleaned = itemRows
        .filter((r) => r.amount && Number(r.amount) > 0)
        .map((r) => ({
          name: r.name.trim() || "Item",
          amount: centsToDecimal(decimalToCents(r.amount)),
          assignedUserIds: r.assignedUserIds,
        }));
      if (cleaned.length === 0) {
        setError("Add at least one item with an amount greater than 0");
        return;
      }
      itemizedPayload = {
        items: cleaned,
        serviceChargePct: serviceChargePct || "0",
        vatPct: vatPct || "0",
      };
      finalOriginalAmount = centsToDecimal(preview?.origTotalCents ?? 0);
      if (!preview?.origTotalCents || preview.origTotalCents <= 0) {
        setError(preview?.error ?? "Invalid itemized bill");
        return;
      }
      const uniqueAssignees = Array.from(new Set(cleaned.flatMap((i) => i.assignedUserIds)));
      activeParticipants = uniqueAssignees.map((userId) => ({ userId }));
    } else {
      if (!originalAmount || Number(originalAmount) <= 0) {
        setError("Please enter a valid positive amount");
        return;
      }
      finalOriginalAmount = centsToDecimal(decimalToCents(originalAmount));
      activeParticipants =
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
    }

    setSubmitting(true);
    try {
      const payload = {
        ...(editingExpense ? {} : { groupId: activeGroup.id }),
        description: description.trim(),
        originalAmount: finalOriginalAmount,
        originalCurrency,
        exchangeRate: originalCurrency === baseCurrency ? "1.000000" : exchangeRate,
        paidBy,
        splitType,
        categoryId,
        expenseDate,
        note: note.trim() || null,
        participants: activeParticipants,
        itemizedData: itemizedPayload,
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

      const saved = (await res.json()) as { id: string };

      if (receiptFile) {
        const compressed = await compressReceiptImage(receiptFile);
        const formData = new FormData();
        formData.append("file", compressed);
        const receiptRes = await fetch(`/api/expenses/${saved.id}/receipt`, {
          method: "POST",
          body: formData,
        });
        if (!receiptRes.ok) {
          const rBody = (await receiptRes.json().catch(() => ({}))) as { error?: string };
          throw new Error(`Expense saved, but receipt failed: ${rBody.error ?? "upload error"}`);
        }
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
          <label className="mb-1.5 block text-xs font-medium text-ink-muted">
            {splitType === "itemized" ? "Currency (total calculated from items)" : "Amount & Currency"}
          </label>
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
            {splitType === "itemized" ? (
              <div className="flex flex-1 items-center justify-between rounded-xl border border-line bg-surface-muted px-3.5 py-2.5 text-base font-bold tabular-nums text-ink">
                <span>
                  {preview?.origTotalCents
                    ? formatMoneyFromCents(preview.origTotalCents, originalCurrency)
                    : formatMoneyFromCents(0, originalCurrency)}
                </span>
                <span className="text-[11px] font-medium text-ink-muted">auto</span>
              </div>
            ) : (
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
            )}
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
                {fxSource === "manual" ? " · manual" : fxSource === "cache" ? " · cached ECB" : " · ECB"}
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
          <div className="grid grid-cols-6 gap-1 rounded-xl bg-surface-muted p-1">
            {SPLIT_MODES.map((mode) => (
              <button
                key={mode.value}
                type="button"
                onClick={() => {
                  setSplitType(mode.value);
                  if (mode.value === "full_owed") {
                    const other = members.find((m) => m.id !== paidBy);
                    setSelectedIds(other ? [other.id] : [paidBy]);
                  } else if (mode.value === "itemized" && itemRows.length === 0) {
                    setItemRows([
                      { id: `it-0-${Date.now()}`, name: "", amount: "", assignedUserIds: members.map((m) => m.id) },
                    ]);
                  } else if (selectedIds.length === 0) {
                    setSelectedIds(members.map((m) => m.id));
                  }
                }}
                className={`rounded-lg py-1.5 text-[11px] font-medium transition-colors ${
                  splitType === mode.value
                    ? "bg-surface text-ink shadow-sm"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {splitType === "itemized" ? (
            <div className="mt-2.5 space-y-2.5 rounded-xl border border-line p-3">
              {itemRows.map((row, idx) => (
                <div key={row.id} className="space-y-1.5 rounded-lg bg-surface-muted p-2.5">
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      placeholder={`Item ${idx + 1} (e.g. Pad Thai)`}
                      value={row.name}
                      onChange={(e) =>
                        setItemRows((prev) =>
                          prev.map((r) => (r.id === row.id ? { ...r, name: e.target.value } : r))
                        )
                      }
                      className="flex-1 min-w-0 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                    />
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0.01"
                      placeholder="0.00"
                      value={row.amount}
                      onChange={(e) =>
                        setItemRows((prev) =>
                          prev.map((r) => (r.id === row.id ? { ...r, amount: e.target.value } : r))
                        )
                      }
                      className="w-24 rounded-lg border border-line bg-surface px-2 py-1.5 text-right text-xs tabular-nums text-ink"
                    />
                    {itemRows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setItemRows((prev) => prev.filter((r) => r.id !== row.id))}
                        className="rounded-lg p-1.5 text-ink-muted hover:text-owe"
                        aria-label="Remove item"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {members.map((m) => {
                      const active = row.assignedUserIds.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => toggleItemAssignee(row.id, m.id)}
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                            active
                              ? "border-brand bg-brand-soft text-brand"
                              : "border-line bg-surface text-ink-muted"
                          }`}
                        >
                          {m.id === me?.id ? "You" : (m.name ?? m.email)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={() =>
                  setItemRows((prev) => [
                    ...prev,
                    { id: `it-${Date.now()}-${Math.random()}`, name: "", amount: "", assignedUserIds: members.map((m) => m.id) },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
              >
                <Plus className="h-3.5 w-3.5" />
                Add item
              </button>

              <div className="grid grid-cols-2 gap-2 border-t border-line pt-2.5">
                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px] text-ink-muted">
                    <span>Service Charge %</span>
                    <button
                      type="button"
                      onClick={() => setServiceChargePct("10")}
                      className="text-brand hover:underline"
                    >
                      10%
                    </button>
                  </div>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    min="0"
                    max="100"
                    value={serviceChargePct}
                    onChange={(e) => setServiceChargePct(e.target.value)}
                    className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs tabular-nums text-ink"
                  />
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px] text-ink-muted">
                    <span>VAT %</span>
                    <button
                      type="button"
                      onClick={() => setVatPct("7")}
                      className="text-brand hover:underline"
                    >
                      7%
                    </button>
                  </div>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    min="0"
                    max="100"
                    value={vatPct}
                    onChange={(e) => setVatPct(e.target.value)}
                    className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs tabular-nums text-ink"
                  />
                </div>
              </div>

              {preview?.splits && (
                <div className="space-y-1 border-t border-line pt-2 text-xs">
                  {preview.splits.map((s) => {
                    const m = members.find((mem) => mem.id === s.userId);
                    return (
                      <div key={s.userId} className="flex justify-between text-ink-muted">
                        <span>{s.userId === me?.id ? "You" : (m?.name ?? "Member")}</span>
                        <span className="font-semibold tabular-nums text-ink">
                          {formatMoneyFromCents(s.owedCents, baseCurrency)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
              {preview?.error && <p className="text-xs text-owe">{preview.error}</p>}
            </div>
          ) : (
            <div className="mt-2.5 space-y-2 rounded-xl border border-line p-3">
              {members.map((m) => {
                const disabledForFull =
                  splitType === "full_owed" && m.id === paidBy && members.length > 1;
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
              {preview?.error && <p className="pt-1 text-xs text-owe">{preview.error}</p>}
            </div>
          )}
        </div>

        {/* Receipt Picker & Note */}
        <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-muted px-3 py-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-ink">Receipt photo (optional)</p>
            <p className="truncate text-[11px] text-ink-muted">
              {receiptFile ? receiptFile.name : "JPEG, PNG, or WebP (max 2 MB)"}
            </p>
          </div>
          <label className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-line/40">
            <ImagePlus className="h-3.5 w-3.5 text-brand" />
            {receiptFile ? "Change" : "Choose"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
            />
          </label>
        </div>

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
