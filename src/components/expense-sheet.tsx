"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  FileText,
  ImagePlus,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { ModalShell } from "./modal-shell";
import { CategoryIcon } from "./category-icon";
import { useWorkspace } from "./workspace-provider";
import {
  SUPPORTED_CURRENCIES,
  formatMoneyFromCents,
  getCurrencyInfo,
} from "@/lib/currencies";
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
import type { ExpenseDTO, GroupDetailDTO, MeDTO } from "@/lib/types";

const ADVANCED_SPLIT_MODES: Array<{ value: SplitType; label: string }> = [
  { value: "equal", label: "หารเท่ากัน" },
  { value: "exact", label: "ระบุยอด" },
  { value: "percentage", label: "%" },
  { value: "shares", label: "สัดส่วน" },
  { value: "itemized", label: "แยกรายการ" },
];

interface DraftItemRow {
  id: string;
  name: string;
  amount: string;
  assignedUserIds: string[];
}

export function ExpenseSheet() {
  const { me, activeGroup, expenseSheetOpen, editingExpense, closeExpenseSheet } = useWorkspace();

  return (
    <ModalShell
      open={expenseSheetOpen}
      onClose={closeExpenseSheet}
      title={editingExpense ? "แก้ไขรายการ" : "เพิ่มรายการ"}
      wide
    >
      {me && activeGroup ? (
        <ExpenseForm
          key={`${activeGroup.id}:${editingExpense?.id ?? "new"}`}
          me={me}
          activeGroup={activeGroup}
          editingExpense={editingExpense}
        />
      ) : (
        <div className="h-64 animate-pulse rounded-2xl bg-surface-muted" />
      )}
    </ModalShell>
  );
}

function getInitialCustomValues(expense: ExpenseDTO | null): Record<string, string> {
  const values: Record<string, string> = {};
  for (const s of expense?.splits ?? []) {
    if (expense?.splitType === "exact") {
      values[s.userId] = s.owedAmountBase;
    } else if (s.shareValue && expense?.splitType !== "itemized") {
      values[s.userId] = String(Number(s.shareValue));
    }
  }
  return values;
}

/** Renders the add and edit form. Its state starts from the props, and later prop changes don't reset it. */
function ExpenseForm({
  me,
  activeGroup,
  editingExpense,
}: {
  me: MeDTO;
  activeGroup: GroupDetailDTO;
  editingExpense: ExpenseDTO | null;
}) {
  const { closeExpenseSheet, invalidateWorkspace } = useWorkspace();
  const { members, categories, defaultCurrency: baseCurrency } = activeGroup;
  const itemized = editingExpense?.itemizedData;

  const [description, setDescription] = useState(editingExpense?.description ?? "");
  const [originalAmount, setOriginalAmount] = useState(editingExpense?.originalAmount ?? "");
  const [originalCurrency, setOriginalCurrency] = useState(
    editingExpense?.originalCurrency ?? (me.defaultCurrency || baseCurrency)
  );
  const [exchangeRate, setExchangeRate] = useState("");
  const [fxSource, setFxSource] = useState<"identity" | "cache" | "frankfurter" | "manual">("identity");
  const [fxLoading, setFxLoading] = useState(false);
  const fxLookup = useRef(0);
  const [paidBy, setPaidBy] = useState(editingExpense?.paidBy ?? me.id);
  const [splitType, setSplitType] = useState<SplitType>(editingExpense?.splitType ?? "equal");
  const [showCustomSplit, setShowCustomSplit] = useState(
    splitType !== "equal" && splitType !== "full_owed"
  );
  const [categoryId, setCategoryId] = useState(
    editingExpense?.categoryId ??
      (categories.find((c) => c.slug === "other") ?? categories[0])?.id ??
      ""
  );
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const [expenseDate, setExpenseDate] = useState(
    editingExpense?.expenseDate ?? getTodayDateString()
  );
  const [note, setNote] = useState(editingExpense?.note ?? "");
  const [showNoteInput, setShowNoteInput] = useState(Boolean(editingExpense?.note));
  // Null means every member, so a member who joins while the form is open is included.
  const [pickedIds, setPickedIds] = useState<string[] | null>(() =>
    editingExpense?.splits.length ? editingExpense.splits.map((s) => s.userId) : null
  );
  const selectedIds = useMemo(() => pickedIds ?? members.map((m) => m.id), [pickedIds, members]);
  const [customValues, setCustomValues] = useState(() => getInitialCustomValues(editingExpense));
  const [itemRows, setItemRows] = useState<DraftItemRow[]>(() =>
    itemized
      ? itemized.items.map((it, idx) => ({ id: `it-${idx}`, ...it }))
      : [{ id: "it-0", name: "", amount: "", assignedUserIds: members.map((m) => m.id) }]
  );
  const [serviceChargePct, setServiceChargePct] = useState(itemized?.serviceChargePct ?? "0");
  const [vatPct, setVatPct] = useState(itemized?.vatPct ?? "0");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Sets the rate and drops the result of any lookup still running. */
  const applyRate = (rate: string, source: typeof fxSource) => {
    fxLookup.current += 1;
    setFxLoading(false);
    setExchangeRate(rate);
    setFxSource(source);
  };

  const fetchFxRate = async (from: string, to: string, date: string) => {
    applyRate("", "manual");
    const lookup = fxLookup.current;
    setFxLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ from, to, date });
      const res = await fetch(`/api/fx?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`Rate lookup failed (${res.status})`);
      const data = (await res.json()) as { rate: string; source: "cache" | "frankfurter" };
      if (lookup === fxLookup.current) applyRate(data.rate, data.source);
    } catch {
      if (lookup !== fxLookup.current) return;
      applyRate("", "manual");
      setError("ดึงเรทไม่สำเร็จ ใส่เองได้เลย");
    }
  };

  useEffect(() => {
    if (originalCurrency === baseCurrency) {
      applyRate("1.000000", "identity");
    } else if (
      editingExpense &&
      editingExpense.originalCurrency === originalCurrency &&
      editingExpense.expenseDate === expenseDate
    ) {
      applyRate(Number(editingExpense.exchangeRate).toFixed(6), "manual");
    } else {
      void fetchFxRate(originalCurrency, baseCurrency, expenseDate);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [originalCurrency, baseCurrency, expenseDate]);

  const hasRate = Number(exchangeRate) > 0;

  const preview = useMemo(() => {
    try {
      if (splitType === "itemized") {
        const validItems = itemRows.filter((it) => it.amount && Number(it.amount) > 0);
        if (validItems.length === 0) {
          return { baseCents: 0, origTotalCents: 0, splits: null, error: "ใส่ราคารายการเพื่อดูยอดหาร" };
        }
        const res = calculateItemizedSplits({
          items: validItems.map((it) => ({
            name: it.name.trim() || "Item",
            amount: it.amount,
            assignedUserIds: it.assignedUserIds,
          })),
          serviceChargePct: serviceChargePct || "0",
          vatPct: vatPct || "0",
          exchangeRate: hasRate ? exchangeRate : "1",
          paidByUserId: paidBy,
        });
        return {
          baseCents: hasRate ? res.baseAmountCents : 0,
          origTotalCents: res.totalOriginalCents,
          splits: hasRate ? res.splits : null,
          error: null,
        };
      }

      if (!originalAmount || Number(originalAmount) <= 0) return null;
      const origCents = decimalToCents(originalAmount);
      if (!hasRate) return { baseCents: 0, origTotalCents: origCents, splits: null, error: null };
      const baseCents = convertToBaseCents(origCents, exchangeRate);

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
        return { baseCents, origTotalCents: origCents, splits: null, error: "เลือกคนที่จะหารอย่างน้อย 1 คน" };
      }

      const splits = calculateSplits({
        baseAmountCents: baseCents,
        splitType,
        participants: activeParticipants,
        paidByUserId: paidBy,
      });

      return { baseCents, origTotalCents: origCents, splits, error: null };
    } catch (e) {
      return {
        baseCents: 0,
        origTotalCents: 0,
        splits: null,
        error: e instanceof Error ? e.message : "ยอดหารไม่ถูกต้อง",
      };
    }
  }, [
    splitType,
    itemRows,
    serviceChargePct,
    vatPct,
    originalAmount,
    hasRate,
    exchangeRate,
    members,
    selectedIds,
    customValues,
    paidBy,
  ]);

  const toggleParticipant = (userId: string) => {
    if (splitType === "full_owed") {
      setPickedIds([userId]);
      return;
    }
    const next = selectedIds.includes(userId)
      ? selectedIds.filter((id) => id !== userId)
      : [...selectedIds, userId];
    if (next.length > 0) setPickedIds(next);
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

  const shortMemberName = (userId: string) => {
    if (userId === me.id) return "คุณ";
    const found = members.find((m) => m.id === userId);
    return found?.name?.split(" ")[0] ?? found?.email ?? "สมาชิก";
  };

  const quickSummaryText = useMemo(() => {
    if (!preview?.splits || preview.splits.length === 0) return null;
    if (splitType === "equal") {
      const count = preview.splits.length;
      const perPerson = preview.splits[0].owedCents;
      return count === 1
        ? `ลงเต็ม ${formatMoneyFromCents(perPerson, baseCurrency)}`
        : `คนละ ${formatMoneyFromCents(perPerson, baseCurrency)}`;
    }
    if (splitType === "full_owed") {
      const target = preview.splits[0];
      return `${shortMemberName(target.userId)}ค้าง ${formatMoneyFromCents(target.owedCents, baseCurrency)}`;
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview, splitType, baseCurrency, members, me.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!description.trim()) {
      setError("กรุณาใส่ชื่อรายการ");
      return;
    }

    const effectiveCategoryId =
      categoryId ||
      categories.find((c) => c.slug === "other")?.id ||
      categories[0]?.id ||
      "";
    if (!effectiveCategoryId) {
      setError("ไม่พบหมวดหมู่ กรุณาลองใหม่อีกครั้ง");
      return;
    }

    // Always stamp today's date automatically for new expenses.
    const finalDate = editingExpense ? expenseDate : getTodayDateString();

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
        setError("เพิ่มอย่างน้อย 1 รายการ");
        return;
      }
      itemizedPayload = {
        items: cleaned,
        serviceChargePct: serviceChargePct || "0",
        vatPct: vatPct || "0",
      };
      finalOriginalAmount = centsToDecimal(preview?.origTotalCents ?? 0);
      if (!preview?.origTotalCents || preview.origTotalCents <= 0) {
        setError(preview?.error ?? "ยอดรายการไม่ถูกต้อง");
        return;
      }
      const uniqueAssignees = Array.from(new Set(cleaned.flatMap((i) => i.assignedUserIds)));
      activeParticipants = uniqueAssignees.map((userId) => ({ userId }));
    } else {
      if (!originalAmount || Number(originalAmount) <= 0) {
        setError("กรุณาใส่จำนวนเงิน");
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
        setError("เลือกคนที่จะหารอย่างน้อย 1 คน");
        return;
      }
    }

    if (!hasRate) {
      setError(fxLoading ? "กำลังดึงเรท รอสักครู่" : "กรุณาใส่เรท");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        ...(editingExpense ? {} : { groupId: activeGroup.id }),
        description: description.trim(),
        originalAmount: finalOriginalAmount,
        originalCurrency,
        exchangeRate,
        paidBy,
        splitType,
        categoryId: effectiveCategoryId,
        expenseDate: finalDate,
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
        throw new Error(body.error ?? "บันทึกไม่สำเร็จ");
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
          throw new Error(`บันทึกรายการแล้ว แต่แนบสลิปไม่สำเร็จ: ${rBody.error ?? "upload error"}`);
        }
      }

      await invalidateWorkspace();
      closeExpenseSheet();
    } catch (err) {
      setError(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ");
    } finally {
      setSubmitting(false);
    }
  };

  const selectedCategory =
    categories.find((c) => c.id === categoryId) ??
    categories.find((c) => c.slug === "other") ??
    categories[0] ??
    null;

  const currencyInfo = getCurrencyInfo(originalCurrency);
  const displayCents = splitType === "itemized" ? (preview?.origTotalCents ?? 0) : 0;
  const ctaAmountText =
    preview?.origTotalCents && preview.origTotalCents > 0
      ? ` ${formatMoneyFromCents(preview.origTotalCents, originalCurrency)}`
      : "";

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* 1. Category Icon Button + Description (single row) */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCategoryPicker((v) => !v)}
            className="flex h-11 shrink-0 items-center gap-1 rounded-xl border border-line bg-surface-muted pl-2 pr-1.5 hover:border-brand transition-colors"
            aria-label={`หมวดหมู่: ${selectedCategory?.nameTh ?? "อื่นๆ"}`}
            aria-expanded={showCategoryPicker}
          >
            <span
              className="flex h-7 w-7 items-center justify-center rounded-lg text-white"
              style={{ backgroundColor: selectedCategory?.color ?? "#78716C" }}
            >
              <CategoryIcon name={selectedCategory?.icon ?? "Receipt"} className="h-4 w-4" />
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-ink-muted transition-transform ${showCategoryPicker ? "rotate-180" : ""}`}
            />
          </button>

          <input
            type="text"
            placeholder="ค่าอะไร? เช่น ข้าวเย็น, กาแฟ"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={120}
            className="h-11 flex-1 min-w-0 rounded-xl border border-line bg-surface px-3.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-brand focus:outline-none"
            autoFocus={!editingExpense}
            required
          />
        </div>

        {showCategoryPicker && (
          <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-line bg-surface-muted/60 p-2 sm:grid-cols-4">
            {categories.map((cat) => {
              const active = cat.id === selectedCategory?.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setCategoryId(cat.id);
                    setShowCategoryPicker(false);
                  }}
                  className={`flex flex-col items-center gap-1 rounded-xl border px-1.5 py-2 text-[11px] font-medium transition-colors ${
                    active
                      ? "border-brand bg-brand-soft text-brand"
                      : "border-transparent bg-surface text-ink-muted hover:text-ink"
                  }`}
                >
                  <span
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-white"
                    style={{ backgroundColor: cat.color }}
                  >
                    <CategoryIcon name={cat.icon} className="h-3.5 w-3.5" />
                  </span>
                  <span className="truncate max-w-full">{cat.nameTh}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Amount + Currency Pill */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface-muted/60 px-3 py-2.5 focus-within:border-brand">
          <select
            value={originalCurrency}
            onChange={(e) => setOriginalCurrency(e.target.value)}
            className="rounded-xl border border-line bg-surface px-2.5 py-1.5 text-xs font-bold text-ink focus:border-brand focus:outline-none"
            aria-label="Currency"
          >
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} {c.symbol}
              </option>
            ))}
          </select>

          {splitType === "itemized" ? (
            <div className="flex-1 text-right text-3xl font-bold tabular-nums text-ink pr-1">
              {formatMoneyFromCents(displayCents, originalCurrency)}
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-end gap-1">
              <span className="text-xl font-semibold text-ink-muted">{currencyInfo.symbol}</span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                placeholder="0"
                value={originalAmount}
                onChange={(e) => setOriginalAmount(e.target.value)}
                className="w-full bg-transparent text-right text-3xl font-bold tabular-nums text-ink placeholder:text-ink-muted/40 focus:outline-none"
                required
              />
            </div>
          )}
        </div>

        {originalCurrency !== baseCurrency && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-ink-muted">
            <div className="flex items-center gap-1.5">
              <span>1 {originalCurrency} =</span>
              <input
                type="number"
                inputMode="decimal"
                step="0.000001"
                min="0.000001"
                value={exchangeRate}
                onChange={(e) => applyRate(e.target.value, "manual")}
                className="w-24 rounded-lg border border-line bg-surface px-2 py-0.5 text-xs font-medium tabular-nums text-ink focus:border-brand focus:outline-none"
                aria-label="Exchange rate"
              />
              <span>{baseCurrency}</span>
              <button
                type="button"
                onClick={() => void fetchFxRate(originalCurrency, baseCurrency, expenseDate)}
                disabled={fxLoading}
                className="rounded p-0.5 text-brand hover:bg-brand-soft"
                aria-label="Refresh exchange rate"
              >
                <RefreshCw className={`h-3 w-3 ${fxLoading ? "animate-spin" : ""}`} />
              </button>
            </div>
            <span className="font-semibold tabular-nums text-ink">
              {preview?.baseCents ? `≈ ${formatMoneyFromCents(preview.baseCents, baseCurrency)}` : ""}
              {hasRate && fxSource === "manual" ? " (แก้เอง)" : ""}
            </span>
          </div>
        )}
      </div>

      {/* 3. Simple Payer + Couple-First Quick Split */}
      <div className="space-y-2.5 rounded-2xl border border-line bg-surface p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs text-ink-muted">
            <span>จ่ายโดย</span>
            <select
              value={paidBy}
              onChange={(e) => setPaidBy(e.target.value)}
              className="rounded-lg border border-line bg-surface-muted px-2 py-1 text-xs font-semibold text-ink focus:border-brand focus:outline-none"
              aria-label="Paid by"
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id === me.id ? "คุณ" : (m.name?.split(" ")[0] ?? m.email)}
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex rounded-xl bg-surface-muted p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setSplitType("equal");
                setShowCustomSplit(false);
                setPickedIds(null);
              }}
              className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                splitType === "equal" && !showCustomSplit
                  ? "bg-surface text-ink shadow-sm"
                  : "text-ink-muted"
              }`}
            >
              หารเท่ากัน
            </button>
            {members.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setSplitType("full_owed");
                  setShowCustomSplit(false);
                  const other = members.find((m) => m.id !== paidBy);
                  setPickedIds(other ? [other.id] : [paidBy]);
                }}
                className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                  splitType === "full_owed" && !showCustomSplit
                    ? "bg-surface text-ink shadow-sm"
                    : "text-ink-muted"
                }`}
              >
                จ่ายแทน
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowCustomSplit((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition-colors ${
                showCustomSplit || (splitType !== "equal" && splitType !== "full_owed")
                  ? "bg-surface text-brand shadow-sm"
                  : "text-ink-muted"
              }`}
            >
              <SlidersHorizontal className="h-3 w-3" />
              กำหนดเอง
            </button>
          </div>
        </div>

        {!showCustomSplit && quickSummaryText && (
          <p className="text-center text-xs font-medium text-brand">{quickSummaryText}</p>
        )}

        {showCustomSplit && (
          <div className="space-y-2.5 border-t border-line pt-2.5">
            <div className="grid grid-cols-5 gap-1 rounded-xl bg-surface-muted p-0.5">
              {ADVANCED_SPLIT_MODES.map((mode) => (
                <button
                  key={mode.value}
                  type="button"
                  onClick={() => {
                    setSplitType(mode.value);
                    if (mode.value === "itemized" && itemRows.length === 0) {
                      setItemRows([
                        {
                          id: `it-0-${Date.now()}`,
                          name: "",
                          amount: "",
                          assignedUserIds: members.map((m) => m.id),
                        },
                      ]);
                    } else if (selectedIds.length === 0) {
                      setPickedIds(null);
                    }
                  }}
                  className={`rounded-lg py-1 text-[11px] font-medium transition-colors ${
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
              <div className="space-y-2">
                {itemRows.map((row, idx) => (
                  <div key={row.id} className="space-y-1.5 rounded-xl bg-surface-muted p-2">
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        placeholder={`รายการ ${idx + 1}`}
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
                        className="w-20 rounded-lg border border-line bg-surface px-2 py-1.5 text-right text-xs tabular-nums text-ink"
                      />
                      {itemRows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setItemRows((prev) => prev.filter((r) => r.id !== row.id))}
                          className="rounded-lg p-1 text-ink-muted hover:text-owe"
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
                            {shortMemberName(m.id)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      setItemRows((prev) => [
                        ...prev,
                        {
                          id: `it-${Date.now()}-${Math.random()}`,
                          name: "",
                          amount: "",
                          assignedUserIds: members.map((m) => m.id),
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    เพิ่มรายการ
                  </button>

                  <div className="flex items-center gap-2 text-[11px] text-ink-muted">
                    <span>SC</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.1"
                      min="0"
                      max="100"
                      value={serviceChargePct}
                      onChange={(e) => setServiceChargePct(e.target.value)}
                      className="w-12 rounded-md border border-line bg-surface px-1.5 py-0.5 text-center tabular-nums text-ink"
                    />
                    <button
                      type="button"
                      onClick={() => setServiceChargePct(serviceChargePct === "10" ? "0" : "10")}
                      className="text-brand hover:underline"
                    >
                      10%
                    </button>
                    <span className="ml-1">VAT</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.1"
                      min="0"
                      max="100"
                      value={vatPct}
                      onChange={(e) => setVatPct(e.target.value)}
                      className="w-12 rounded-md border border-line bg-surface px-1.5 py-0.5 text-center tabular-nums text-ink"
                    />
                    <button
                      type="button"
                      onClick={() => setVatPct(vatPct === "7" ? "0" : "7")}
                      className="text-brand hover:underline"
                    >
                      7%
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                {members.map((m) => {
                  const isSelected = selectedIds.includes(m.id);
                  const splitPreview = preview?.splits?.find((s) => s.userId === m.id);
                  return (
                    <div key={m.id} className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleParticipant(m.id)}
                          className="h-4 w-4 rounded accent-teal-700"
                        />
                        <span>{shortMemberName(m.id)}</span>
                      </label>
                      <div className="flex items-center gap-2">
                        {isSelected &&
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
                        <span className="min-w-[64px] text-right text-xs font-medium tabular-nums text-ink-muted">
                          {splitPreview
                            ? formatMoneyFromCents(splitPreview.owedCents, baseCurrency)
                            : "—"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {preview?.error && <p className="text-xs text-owe">{preview.error}</p>}
          </div>
        )}
      </div>

      {/* 4. Optional Receipt & Note (Date is auto-stamped on Add; editable only on Edit) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <label
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
              receiptFile
                ? "border-brand bg-brand-soft text-brand"
                : "border-line bg-surface text-ink-muted hover:text-ink"
            }`}
          >
            <ImagePlus className="h-3.5 w-3.5" />
            <span className="max-w-[130px] truncate">
              {receiptFile ? receiptFile.name : "แนบสลิป"}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
            />
          </label>

          <button
            type="button"
            onClick={() => setShowNoteInput((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
              note.trim() || showNoteInput
                ? "border-brand bg-brand-soft text-brand"
                : "border-line bg-surface text-ink-muted hover:text-ink"
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            โน้ต
          </button>
        </div>

        {editingExpense && (
          <input
            type="date"
            value={expenseDate}
            onChange={(e) => setExpenseDate(e.target.value)}
            className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
            aria-label="วันที่"
            required
          />
        )}

        {showNoteInput && (
          <input
            type="text"
            placeholder="โน้ตสั้นๆ (เช่น จ่ายผ่าน YouTrip)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
          />
        )}
      </div>

      {error && (
        <div className="rounded-xl bg-owe-soft px-3 py-2 text-xs font-medium text-owe">
          {error}
        </div>
      )}

      {/* 5. Primary CTA */}
      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-2xl bg-brand py-3 text-sm font-bold text-white hover:bg-brand-hover active:scale-[0.99] transition disabled:opacity-60 tabular-nums"
      >
        {submitting
          ? "กำลังบันทึก..."
          : editingExpense
            ? `บันทึกการแก้ไข${ctaAmountText}`
            : `บันทึก${ctaAmountText}`}
      </button>
    </form>
  );
}
