"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, FileText, ImagePlus, RefreshCw } from "lucide-react";
import { ModalShell } from "./modal-shell";
import { CategoryIcon } from "./category-icon";
import {
  getPairLabel,
  getPairOptions,
  ItemizedEditor,
  PairView,
  PayerView,
  SplitView,
  type DraftItemRow,
  type PairOption,
} from "./expense-split-views";
import { useWorkspace } from "./workspace-provider";
import { useLanguage } from "./language-provider";
import { SUPPORTED_CURRENCIES, formatMoneyFromCents, getCurrencyInfo } from "@/lib/currencies";
import { compressReceiptImage } from "@/lib/image-compress";
import { errorText, type LocalizedText } from "@/lib/i18n";
import {
  calculateItemizedSplits,
  calculateSplits,
  centsToDecimal,
  convertToBaseCents,
  decimalToCents,
} from "@/lib/money";
import { getTodayDateString, spaceLatin } from "@/lib/utils";
import type { SplitType } from "@/db/schema";
import type { ExpenseDTO, GroupDetailDTO, MeDTO } from "@/lib/types";

type SheetView = "main" | "category" | "pair" | "payer" | "split";

const VIEW_TITLES: Record<Exclude<SheetView, "main">, LocalizedText> = {
  category: { th: "หมวดหมู่", en: "Category" },
  pair: { th: "ใครจ่าย หารยังไง", en: "Who paid and how to split" },
  payer: { th: "ใครจ่าย", en: "Who paid" },
  split: { th: "หารยังไง", en: "How to split" },
};

const PILL_CLASS =
  "inline-flex h-11 items-center gap-1 rounded-xl bg-brand-soft px-3.5 text-base font-semibold text-brand";

export function ExpenseSheet() {
  const { language, t } = useLanguage();
  const { me, activeGroup, expenseSheetOpen, editingExpense, closeExpenseSheet } = useWorkspace();
  const [view, setView] = useState<SheetView>("main");
  const mainTitle = editingExpense
    ? t("แก้ไขรายการ", "Edit expense")
    : t("เพิ่มรายการ", "Add expense");

  return (
    <ModalShell
      open={expenseSheetOpen}
      onClose={closeExpenseSheet}
      onBack={view === "main" ? undefined : () => setView("main")}
      title={view === "main" ? mainTitle : VIEW_TITLES[view][language]}
      wide
    >
      <div className="flex min-h-[27rem] flex-col">
        {me && activeGroup ? (
          <ExpenseForm
            key={`${activeGroup.id}:${editingExpense?.id ?? "new"}`}
            me={me}
            activeGroup={activeGroup}
            editingExpense={editingExpense}
            view={view}
            onViewChange={setView}
          />
        ) : (
          <div className="h-64 animate-pulse rounded-xl bg-surface-muted" />
        )}
      </div>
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
  view,
  onViewChange,
}: {
  me: MeDTO;
  activeGroup: GroupDetailDTO;
  editingExpense: ExpenseDTO | null;
  view: SheetView;
  onViewChange: (view: SheetView) => void;
}) {
  const { language, t } = useLanguage();
  const { closeExpenseSheet, invalidateWorkspace } = useWorkspace();
  const { categories, defaultCurrency: baseCurrency } = activeGroup;
  const members = useMemo(
    () => [...activeGroup.members].sort((a, b) => Number(b.id === me.id) - Number(a.id === me.id)),
    [activeGroup.members, me.id]
  );
  const itemized = editingExpense?.itemizedData;

  const [description, setDescription] = useState(editingExpense?.description ?? "");
  const [originalAmount, setOriginalAmount] = useState(editingExpense?.originalAmount ?? "");
  const [originalCurrency, setOriginalCurrency] = useState(
    editingExpense?.originalCurrency ?? (me.defaultCurrency || baseCurrency)
  );
  const [exchangeRate, setExchangeRate] = useState("");
  const [fxSource, setFxSource] = useState<"identity" | "cache" | "frankfurter" | "manual">(
    "identity"
  );
  const [fxLoading, setFxLoading] = useState(false);
  const fxLookup = useRef(0);
  const [paidBy, setPaidBy] = useState(editingExpense?.paidBy ?? me.id);
  const pairOptions = useMemo(() => getPairOptions(members, me.id), [members, me.id]);
  // In a larger space, an equal split without the payer gives the same amounts as full_owed.
  const [splitType, setSplitType] = useState<SplitType>(
    !editingExpense || (editingExpense.splitType === "full_owed" && pairOptions.length === 0)
      ? "equal"
      : editingExpense.splitType
  );
  const [categoryId, setCategoryId] = useState(
    editingExpense?.categoryId ??
      (categories.find((c) => c.slug === "other") ?? categories[0])?.id ??
      ""
  );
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

  useEffect(() => onViewChange("main"), [onViewChange]);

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
    try {
      const params = new URLSearchParams({ from, to, date });
      const res = await fetch(`/api/fx?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`Rate request failed (${res.status})`);
      const data = (await res.json()) as { rate: string; source: "cache" | "frankfurter" };
      if (lookup === fxLookup.current) applyRate(data.rate, data.source);
    } catch {
      if (lookup !== fxLookup.current) return;
      applyRate("", "manual");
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

  const nameOf = (userId: string) => {
    if (userId === me.id) return t("คุณ", "You");
    const found = members.find((m) => m.id === userId);
    return found?.name?.split(" ")[0] ?? found?.email ?? t("สมาชิก", "Member");
  };

  const participants = useMemo(
    () =>
      members
        .filter((m) => selectedIds.includes(m.id))
        .filter((m) => splitType !== "full_owed" || m.id !== paidBy)
        .map((m) => ({
          userId: m.id,
          value:
            splitType === "exact" || splitType === "percentage"
              ? customValues[m.id] || "0"
              : splitType === "shares"
                ? customValues[m.id] || "1"
                : undefined,
        })),
    [members, selectedIds, splitType, paidBy, customValues]
  );

  const preview = useMemo(() => {
    const empty = { baseCents: 0, origTotalCents: 0, splits: null, error: null };
    try {
      if (splitType === "itemized") {
        const validItems = itemRows.filter((it) => Number(it.amount) > 0);
        if (validItems.length === 0)
          return {
            ...empty,
            error: t("ใส่ราคารายการเพื่อดูยอดหาร", "Enter item prices to see the split"),
          };
        const res = calculateItemizedSplits({
          items: validItems.map((it) => ({ ...it, name: it.name.trim() || t("รายการ", "Item") })),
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

      if (!(Number(originalAmount) > 0)) return empty;
      const origTotalCents = decimalToCents(originalAmount);
      if (!hasRate) return { ...empty, origTotalCents };
      const baseCents = convertToBaseCents(origTotalCents, exchangeRate);

      let splitError: string | null = null;
      if (splitType === "exact") {
        const leftCents =
          baseCents - participants.reduce((sum, p) => sum + decimalToCents(p.value ?? "0"), 0);
        const left = formatMoneyFromCents(Math.abs(leftCents), baseCurrency);
        if (leftCents !== 0)
          splitError =
            leftCents > 0
              ? t(`เหลืออีก ${left}`, `${left} left`)
              : t(`เกินมา ${left}`, `${left} too much`);
      } else if (splitType === "percentage") {
        const total = Number(participants.reduce((sum, p) => sum + Number(p.value), 0).toFixed(4));
        if (total !== 100)
          splitError = t(`รวม ${total}% ต้องครบ 100%`, `The total is ${total}%. It must be 100%`);
      }
      if (splitError) return { baseCents, origTotalCents, splits: null, error: splitError };

      return {
        baseCents,
        origTotalCents,
        splits: calculateSplits({
          baseAmountCents: baseCents,
          splitType,
          participants,
          paidByUserId: paidBy,
        }),
        error: null,
      };
    } catch (e) {
      return { ...empty, error: errorText(e, language) };
    }
  }, [
    splitType,
    itemRows,
    serviceChargePct,
    vatPct,
    originalAmount,
    hasRate,
    exchangeRate,
    baseCurrency,
    participants,
    paidBy,
    language,
    t,
  ]);

  const splitsEqually = splitType === "equal" || splitType === "full_owed";
  const selectedPair = pairOptions.find(
    (o) =>
      splitsEqually &&
      o.payerId === paidBy &&
      (o.splitType === "equal"
        ? participants.length === 2
        : participants.length === 1 && participants[0].userId === o.otherId)
  );

  const splitLabel = (() => {
    switch (splitType) {
      case "exact":
        return t("ระบุยอด", "Amounts");
      case "percentage":
        return t("หารเป็น %", "Split by %");
      case "shares":
        return t("หารตามสัดส่วน", "Split by shares");
      case "itemized":
        return t("แยกรายการ", "Items");
      case "equal":
      case "full_owed":
        if (participants.length === members.length) return t("หารเท่ากัน", "Split equally");
        return participants.length === 1
          ? spaceLatin(
              t(
                `${nameOf(participants[0].userId)}ออกทั้งหมด`,
                `${nameOf(participants[0].userId)} only`
              )
            )
          : t(`หาร ${participants.length} คน`, `Split ${participants.length} ways`);
    }
  })();

  const summary = (() => {
    if (!splitsEqually || !preview.splits) return null;
    const [first] = preview.splits;
    const amount = formatMoneyFromCents(first.owedCents, baseCurrency);
    if (preview.splits.length > 1) return t(`คนละ ${amount}`, `${amount} each`);
    return first.userId === paidBy
      ? t("ไม่มีใครค้าง", "Nobody owes anything")
      : spaceLatin(
          t(
            `${nameOf(first.userId)}ค้าง${nameOf(paidBy)} ${amount}`,
            `${nameOf(first.userId)} → ${nameOf(paidBy)} ${amount}`
          )
        );
  })();

  const changeSplitType = (next: SplitType) => {
    // The itemized total becomes the amount, so leaving the itemized tab doesn't lose it.
    if (splitType === "itemized" && next !== "itemized" && preview.origTotalCents > 0) {
      setOriginalAmount(centsToDecimal(preview.origTotalCents));
    }
    setSplitType(next);
  };

  const selectPair = (option: PairOption) => {
    setPaidBy(option.payerId);
    changeSplitType(option.splitType);
    setPickedIds(
      option.splitType === "equal" ? [option.payerId, option.otherId] : [option.otherId]
    );
    onViewChange("main");
  };

  const toggleParticipant = (userId: string) => {
    const next = selectedIds.includes(userId)
      ? selectedIds.filter((id) => id !== userId)
      : [...selectedIds, userId];
    if (next.length > 0) setPickedIds(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!description.trim()) {
      setError(t("กรุณาใส่ชื่อรายการ", "Enter what the expense is for"));
      return;
    }

    const effectiveCategoryId =
      categoryId || categories.find((c) => c.slug === "other")?.id || categories[0]?.id || "";
    if (!effectiveCategoryId) {
      setError(t("ไม่พบหมวดหมู่ กรุณาลองใหม่อีกครั้ง", "No category found. Try again"));
      return;
    }

    // Always stamp today's date automatically for new expenses.
    const finalDate = editingExpense ? expenseDate : getTodayDateString();

    if (splitType !== "itemized" && !(Number(originalAmount) > 0)) {
      setError(t("กรุณาใส่จำนวนเงิน", "Enter an amount"));
      return;
    }
    if (!hasRate) {
      setError(
        fxLoading
          ? t("กำลังดึงเรต รอสักครู่", "Getting the rate. One moment")
          : t("กรุณาใส่เรต", "Enter a rate")
      );
      return;
    }
    if (!preview.splits) {
      onViewChange("split");
      return;
    }

    const itemizedData =
      splitType === "itemized"
        ? {
            items: itemRows
              .filter((r) => Number(r.amount) > 0)
              .map((r) => ({
                name: r.name.trim() || t("รายการ", "Item"),
                amount: centsToDecimal(decimalToCents(r.amount)),
                assignedUserIds: r.assignedUserIds,
              })),
            serviceChargePct: serviceChargePct || "0",
            vatPct: vatPct || "0",
          }
        : null;

    setSubmitting(true);
    try {
      const payload = {
        ...(editingExpense ? {} : { groupId: activeGroup.id }),
        description: description.trim(),
        originalAmount: centsToDecimal(preview.origTotalCents),
        originalCurrency,
        exchangeRate,
        paidBy,
        splitType,
        categoryId: effectiveCategoryId,
        expenseDate: finalDate,
        note: note.trim() || null,
        participants: itemizedData
          ? preview.splits.map((s) => ({ userId: s.userId }))
          : participants,
        itemizedData,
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
        throw new Error(body.error ?? t("บันทึกไม่สำเร็จ", "Couldn't save"));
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
          throw new Error(
            t(
              `บันทึกรายการแล้ว แต่แนบสลิปไม่สำเร็จ: ${rBody.error ?? "อัปโหลดไม่ได้"}`,
              `Saved, but the receipt didn't upload: ${rBody.error ?? "the upload failed"}`
            )
          );
        }
      }

      await invalidateWorkspace();
      closeExpenseSheet();
    } catch (err) {
      setError(errorText(err, language));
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

  if (view === "category") {
    return (
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => {
              setCategoryId(cat.id);
              onViewChange("main");
            }}
            aria-pressed={cat.id === selectedCategory?.id}
            className={`flex flex-col items-center gap-2 rounded-xl px-1.5 py-3 text-xs font-medium ${
              cat.id === selectedCategory?.id
                ? "bg-brand-soft text-brand"
                : "text-ink-muted hover:bg-surface-muted hover:text-ink"
            }`}
          >
            <span
              className="flex h-11 w-11 items-center justify-center rounded-xl text-white"
              style={{ backgroundColor: cat.color }}
            >
              <CategoryIcon name={cat.icon} className="h-5 w-5" />
            </span>
            {t(cat.nameTh, cat.name)}
          </button>
        ))}
      </div>
    );
  }

  if (view === "pair") {
    return (
      <PairView
        options={pairOptions}
        selected={selectedPair}
        baseCents={preview.baseCents}
        baseCurrency={baseCurrency}
        myId={me.id}
        nameOf={nameOf}
        onSelect={selectPair}
        onCustom={() => {
          if (splitType === "full_owed") setSplitType("equal");
          onViewChange("split");
        }}
      />
    );
  }

  if (view === "payer") {
    return (
      <PayerView
        members={members}
        paidBy={paidBy}
        nameOf={nameOf}
        onSelect={(id) => {
          setPaidBy(id);
          onViewChange("main");
        }}
      />
    );
  }

  if (view === "split") {
    return (
      <SplitView
        members={members}
        nameOf={nameOf}
        splitType={splitType}
        onSplitTypeChange={changeSplitType}
        selectedIds={selectedIds}
        onToggleMember={toggleParticipant}
        customValues={customValues}
        onCustomValueChange={(id, value) => setCustomValues((prev) => ({ ...prev, [id]: value }))}
        splits={preview.splits}
        baseCurrency={baseCurrency}
        status={
          preview.error ??
          (splitType === "itemized"
            ? t(
                `รวม ${formatMoneyFromCents(preview.origTotalCents, originalCurrency)}`,
                `Total ${formatMoneyFromCents(preview.origTotalCents, originalCurrency)}`
              )
            : summary)
        }
        statusIsError={preview.error !== null}
        onDone={() => onViewChange("main")}
      >
        <ItemizedEditor
          members={members}
          nameOf={nameOf}
          rows={itemRows}
          onRowsChange={setItemRows}
          serviceChargePct={serviceChargePct}
          onServiceChargePctChange={setServiceChargePct}
          vatPct={vatPct}
          onVatPctChange={setVatPct}
        />
      </SplitView>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      onChange={() => setError(null)}
      noValidate
      className="flex flex-1 flex-col"
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onViewChange("category")}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-white"
            style={{ backgroundColor: selectedCategory?.color }}
            aria-label={t(
              `หมวดหมู่: ${selectedCategory?.nameTh}`,
              `Category: ${selectedCategory?.name}`
            )}
          >
            <CategoryIcon name={selectedCategory?.icon ?? "Receipt"} className="h-6 w-6" />
          </button>
          <input
            type="text"
            placeholder={t("ค่าอะไร? เช่น ข้าวเย็น, กาแฟ", "What for? Dinner, coffee...")}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={120}
            className="h-12 min-w-0 flex-1 rounded-none border-b-2 border-line bg-transparent text-lg text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
            autoFocus={!description}
          />
        </div>

        <div className="flex items-center gap-3">
          <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-lg font-bold text-ink focus-within:ring-2 focus-within:ring-brand">
            {currencyInfo.symbol}
            <select
              value={originalCurrency}
              onChange={(e) => setOriginalCurrency(e.target.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
              aria-label={t("สกุลเงิน", "Currency")}
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} {c.symbol}
                </option>
              ))}
            </select>
          </div>
          {splitType === "itemized" ? (
            <span className="flex h-12 flex-1 items-center border-b-2 border-line text-3xl font-bold tabular-nums text-ink">
              {centsToDecimal(preview.origTotalCents)}
            </span>
          ) : (
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              placeholder="0"
              value={originalAmount}
              onChange={(e) => setOriginalAmount(e.target.value)}
              aria-label={t("จำนวนเงิน", "Amount")}
              className="h-12 min-w-0 flex-1 rounded-none border-b-2 border-line bg-transparent text-3xl font-bold tabular-nums text-ink placeholder:text-ink-muted placeholder:opacity-70 focus:border-brand focus:outline-none"
            />
          )}
        </div>

        {originalCurrency !== baseCurrency && (
          <div className="pl-[3.75rem] text-sm text-ink-muted">
            <div className="flex items-center gap-1.5">
              1 {originalCurrency} =
              <input
                type="number"
                inputMode="decimal"
                step="0.000001"
                min="0.000001"
                value={exchangeRate}
                onChange={(e) => applyRate(e.target.value, "manual")}
                className="h-9 w-24 rounded-lg border border-line bg-surface px-2 tabular-nums text-ink focus:border-brand focus:outline-none"
                aria-label={t("เรต", "Rate")}
              />
              {baseCurrency}
              <button
                type="button"
                onClick={() => void fetchFxRate(originalCurrency, baseCurrency, expenseDate)}
                disabled={fxLoading}
                className="p-1.5 text-brand"
                aria-label={t("ดึงเรตใหม่", "Get the rate again")}
              >
                <RefreshCw className={`h-4 w-4 ${fxLoading ? "animate-spin" : ""}`} />
              </button>
            </div>
            <p
              className={`mt-1 min-h-5 font-semibold tabular-nums ${hasRate || fxLoading ? "text-ink" : "text-owe"}`}
            >
              {!hasRate &&
                (fxLoading
                  ? t("กำลังดึงเรต...", "Getting the rate...")
                  : t("ไม่มีเรต ใส่เองได้เลย", "No rate found. Type it in"))}
              {preview.baseCents > 0 &&
                `≈ ${formatMoneyFromCents(preview.baseCents, baseCurrency)}`}
              {hasRate && fxSource === "manual" && t(" (แก้เอง)", " (edited)")}
            </p>
          </div>
        )}
      </div>

      <div className="mt-7 text-center">
        <div className="flex flex-wrap items-center justify-center gap-1.5 text-base text-ink">
          {selectedPair ? (
            <button type="button" onClick={() => onViewChange("pair")} className={PILL_CLASS}>
              {getPairLabel(selectedPair, nameOf, t)}
              <ChevronDown className="h-4 w-4" />
            </button>
          ) : (
            <>
              {t("จ่ายโดย", "Paid by")}
              <button type="button" onClick={() => onViewChange("payer")} className={PILL_CLASS}>
                {nameOf(paidBy)}
                <ChevronDown className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => onViewChange("split")} className={PILL_CLASS}>
                {splitLabel}
                <ChevronDown className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
        <p
          className={`mt-2.5 min-h-5 text-sm tabular-nums ${preview.error ? "text-owe" : "text-ink-muted"}`}
        >
          {preview.error ?? summary}
        </p>
      </div>

      <div className="mt-auto space-y-3 pt-4">
        {editingExpense && (
          <input
            type="date"
            value={expenseDate}
            onChange={(e) => setExpenseDate(e.target.value)}
            className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink focus:border-brand focus:outline-none"
            aria-label={t("วันที่", "Date")}
          />
        )}
        {showNoteInput && (
          <input
            type="text"
            placeholder={t("โน้ตสั้นๆ (เช่น จ่ายผ่าน YouTrip)", "Short note (paid with YouTrip)")}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink focus:border-brand focus:outline-none"
          />
        )}
        <div className="flex justify-center gap-7 text-sm">
          <label
            className={`flex h-9 cursor-pointer items-center gap-1.5 ${receiptFile ? "text-brand" : "text-ink-muted hover:text-ink"}`}
          >
            <ImagePlus className="h-5 w-5" />
            <span className="max-w-[130px] truncate">
              {receiptFile?.name ?? t("แนบสลิป", "Add receipt")}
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
            className={`flex h-9 items-center gap-1.5 ${note.trim() || showNoteInput ? "text-brand" : "text-ink-muted hover:text-ink"}`}
          >
            <FileText className="h-5 w-5" />
            {t("โน้ต", "Note")}
          </button>
        </div>
        {error && (
          <p role="alert" className="rounded-xl bg-owe-soft px-3 py-2 text-sm font-medium text-owe">
            {error}
          </p>
        )}
        <button type="submit" disabled={submitting} className="hk-btn hk-btn-primary w-full">
          {submitting ? t("กำลังบันทึก...", "Saving...") : t("บันทึก", "Save")}
        </button>
      </div>
    </form>
  );
}
