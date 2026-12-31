"use client";

import { Check, ChevronRight, Plus, Trash2 } from "lucide-react";
import type { SplitType } from "@/db/schema";
import { formatMoneyFromCents, getCurrencyInfo } from "@/lib/currencies";
import type { LocalizedText, PickText } from "@/lib/i18n";
import { calculateSplits, type CalculatedSplit } from "@/lib/money";
import { spaceLatin } from "@/lib/utils";
import type { MemberDTO } from "@/lib/types";
import { useLanguage } from "./language-provider";

const SPLIT_TABS: Array<{ value: SplitType; label: LocalizedText }> = [
  { value: "equal", label: { th: "เท่ากัน", en: "Equal" } },
  { value: "exact", label: { th: "ระบุยอด", en: "Amounts" } },
  { value: "percentage", label: { th: "%", en: "%" } },
  { value: "shares", label: { th: "สัดส่วน", en: "Shares" } },
  { value: "itemized", label: { th: "แยกรายการ", en: "Items" } },
];

export interface DraftItemRow {
  id: string;
  name: string;
  amount: string;
  assignedUserIds: string[];
}

/** Describes who pays for two members. The other member owes the payer half or all of it. */
export interface PairOption {
  payerId: string;
  otherId: string;
  splitType: "equal" | "full_owed";
}

export function getPairOptions(members: MemberDTO[], myId: string): PairOption[] {
  const other = members.find((m) => m.id !== myId);
  if (members.length !== 2 || !other) return [];
  return [
    { payerId: myId, otherId: other.id, splitType: "equal" },
    { payerId: myId, otherId: other.id, splitType: "full_owed" },
    { payerId: other.id, otherId: myId, splitType: "equal" },
    { payerId: other.id, otherId: myId, splitType: "full_owed" },
  ];
}

export function getPairLabel(
  option: PairOption,
  nameOf: (id: string) => string,
  t: PickText
): string {
  const payer = nameOf(option.payerId);
  return spaceLatin(
    option.splitType === "equal"
      ? t(`${payer}จ่าย หารเท่ากัน`, `${payer} paid, split equally`)
      : t(`${payer}จ่ายแทน${nameOf(option.otherId)}ทั้งหมด`, `${payer} paid, owed in full`)
  );
}

const ROW_CLASS =
  "flex min-h-16 w-full items-center justify-between gap-3 border-b border-line px-5 py-3 text-left";

export function PairView({
  options,
  selected,
  baseCents,
  baseCurrency,
  myId,
  nameOf,
  onSelect,
  onCustom,
}: {
  options: PairOption[];
  selected: PairOption | undefined;
  baseCents: number;
  baseCurrency: string;
  myId: string;
  nameOf: (id: string) => string;
  onSelect: (option: PairOption) => void;
  onCustom: () => void;
}) {
  const { t } = useLanguage();
  const owedCents = ({ payerId, otherId, splitType }: PairOption) =>
    baseCents > 0
      ? calculateSplits({
          baseAmountCents: baseCents,
          splitType,
          participants: [{ userId: payerId }, { userId: otherId }],
          paidByUserId: payerId,
        }).find((s) => s.userId === otherId)?.owedCents
      : undefined;

  return (
    <div className="-mx-5 -mt-2">
      {options.map((option) => {
        const cents = owedCents(option);
        return (
          <button
            key={`${option.payerId}-${option.splitType}`}
            type="button"
            onClick={() => onSelect(option)}
            aria-pressed={option === selected}
            className={`${ROW_CLASS} ${option === selected ? "bg-brand-soft" : "hover:bg-surface-muted"}`}
          >
            <span>
              <span className="block text-base font-semibold text-ink">
                {getPairLabel(option, nameOf, t)}
              </span>
              <span
                className={`block text-sm tabular-nums ${option.payerId === myId ? "text-brand" : "text-owe"}`}
              >
                {spaceLatin(
                  t(
                    `${nameOf(option.otherId)}ค้าง${nameOf(option.payerId)}`,
                    `${nameOf(option.otherId)} → ${nameOf(option.payerId)}`
                  )
                )}
                {cents === undefined ? "" : ` ${formatMoneyFromCents(cents, baseCurrency)}`}
              </span>
            </span>
            {option === selected && <Check className="h-5 w-5 shrink-0 text-brand" />}
          </button>
        );
      })}
      <button
        type="button"
        onClick={onCustom}
        className={`${ROW_CLASS} text-base font-medium text-ink-muted hover:bg-surface-muted`}
      >
        {t("หารแบบอื่น", "Split another way")}
        <ChevronRight className="h-5 w-5" />
      </button>
    </div>
  );
}

export function PayerView({
  members,
  paidBy,
  nameOf,
  onSelect,
}: {
  members: MemberDTO[];
  paidBy: string;
  nameOf: (id: string) => string;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="-mx-5 -mt-2">
      {members.map((m) => (
        <button
          key={m.id}
          type="button"
          onClick={() => onSelect(m.id)}
          aria-pressed={m.id === paidBy}
          className={`${ROW_CLASS} text-base font-medium text-ink ${m.id === paidBy ? "bg-brand-soft" : "hover:bg-surface-muted"}`}
        >
          {nameOf(m.id)}
          {m.id === paidBy && <Check className="h-5 w-5 text-brand" />}
        </button>
      ))}
    </div>
  );
}

export function SplitView({
  members,
  nameOf,
  splitType,
  onSplitTypeChange,
  selectedIds,
  onToggleMember,
  customValues,
  onCustomValueChange,
  splits,
  baseCurrency,
  status,
  statusIsError,
  onDone,
  children,
}: {
  members: MemberDTO[];
  nameOf: (id: string) => string;
  splitType: SplitType;
  onSplitTypeChange: (type: SplitType) => void;
  selectedIds: string[];
  onToggleMember: (id: string) => void;
  customValues: Record<string, string>;
  onCustomValueChange: (id: string, value: string) => void;
  splits: CalculatedSplit[] | null;
  baseCurrency: string;
  status: string | null;
  statusIsError: boolean;
  onDone: () => void;
  /** Replaces the member list for an itemized bill. */
  children: React.ReactNode;
}) {
  const { language, t } = useLanguage();
  const unit =
    splitType === "exact"
      ? getCurrencyInfo(baseCurrency).symbol
      : splitType === "percentage"
        ? "%"
        : splitType === "shares"
          ? t("ส่วน", "shares")
          : null;

  return (
    <div className="flex flex-1 flex-col">
      <div className="-mt-2 mb-2 flex justify-between text-sm">
        {SPLIT_TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => onSplitTypeChange(tab.value)}
            aria-pressed={splitType === tab.value}
            className={`h-11 border-b-2 px-1 ${
              splitType === tab.value
                ? "border-brand font-bold text-brand"
                : "border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            {tab.label[language]}
          </button>
        ))}
      </div>

      {splitType === "itemized"
        ? children
        : members.map((m) => {
            const isSelected = selectedIds.includes(m.id);
            const owedCents = splits?.find((s) => s.userId === m.id)?.owedCents;
            return (
              <div
                key={m.id}
                className="flex min-h-14 items-center justify-between gap-3 border-b border-line"
              >
                <label className="flex flex-1 cursor-pointer items-center gap-3 py-3 text-base text-ink">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggleMember(m.id)}
                    className="h-5 w-5 rounded accent-brand"
                  />
                  {nameOf(m.id)}
                </label>
                {isSelected && unit && (
                  <span className="flex items-center gap-1.5 text-sm text-ink-muted">
                    <input
                      type="number"
                      inputMode="decimal"
                      step={splitType === "exact" ? "0.01" : "0.1"}
                      min="0"
                      placeholder={splitType === "shares" ? "1" : "0"}
                      value={customValues[m.id] ?? ""}
                      onChange={(e) => onCustomValueChange(m.id, e.target.value)}
                      className="h-10 w-24 rounded-lg border border-line bg-surface px-2 text-right text-base tabular-nums text-ink focus:border-brand focus:outline-none"
                      aria-label={`${nameOf(m.id)} ${unit}`}
                    />
                    {unit}
                  </span>
                )}
                {splitType !== "exact" && (
                  <span className="min-w-20 text-right text-sm tabular-nums text-ink-muted">
                    {isSelected
                      ? owedCents !== undefined && formatMoneyFromCents(owedCents, baseCurrency)
                      : t("ไม่หาร", "Not included")}
                  </span>
                )}
              </div>
            );
          })}

      <div className="mt-auto pt-4">
        <p
          className={`mb-3 min-h-5 text-center text-sm tabular-nums ${statusIsError ? "text-owe" : "text-ink-muted"}`}
        >
          {status}
        </p>
        <button type="button" onClick={onDone} className="hk-btn hk-btn-primary w-full">
          {t("เสร็จ", "Done")}
        </button>
      </div>
    </div>
  );
}

const PCT_INPUT_CLASS =
  "h-9 w-14 rounded-lg border border-line bg-surface text-center tabular-nums text-ink focus:border-brand focus:outline-none";

export function ItemizedEditor({
  members,
  nameOf,
  rows,
  onRowsChange,
  serviceChargePct,
  onServiceChargePctChange,
  vatPct,
  onVatPctChange,
}: {
  members: MemberDTO[];
  nameOf: (id: string) => string;
  rows: DraftItemRow[];
  onRowsChange: (rows: DraftItemRow[]) => void;
  serviceChargePct: string;
  onServiceChargePctChange: (value: string) => void;
  vatPct: string;
  onVatPctChange: (value: string) => void;
}) {
  const { t } = useLanguage();
  const updateRow = (id: string, patch: Partial<DraftItemRow>) =>
    onRowsChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  const toggleAssignee = (row: DraftItemRow, userId: string) => {
    const assigned = row.assignedUserIds.includes(userId)
      ? row.assignedUserIds.filter((id) => id !== userId)
      : [...row.assignedUserIds, userId];
    if (assigned.length > 0) updateRow(row.id, { assignedUserIds: assigned });
  };

  return (
    <div className="space-y-3 pt-1">
      {rows.map((row, idx) => (
        <div key={row.id} className="space-y-2 rounded-xl bg-surface-muted p-2.5">
          <div className="flex gap-2">
            <input
              type="text"
              placeholder={t(`รายการ ${idx + 1}`, `Item ${idx + 1}`)}
              value={row.name}
              onChange={(e) => updateRow(row.id, { name: e.target.value })}
              maxLength={80}
              className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 text-base text-ink focus:border-brand focus:outline-none"
            />
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              placeholder="0"
              value={row.amount}
              onChange={(e) => updateRow(row.id, { amount: e.target.value })}
              aria-label={t(`ราคารายการ ${idx + 1}`, `Price of item ${idx + 1}`)}
              className="h-10 w-24 rounded-lg border border-line bg-surface px-2 text-right text-base tabular-nums text-ink focus:border-brand focus:outline-none"
            />
            {rows.length > 1 && (
              <button
                type="button"
                onClick={() => onRowsChange(rows.filter((r) => r.id !== row.id))}
                className="px-1.5 text-ink-muted hover:text-owe"
                aria-label={t(`ลบรายการ ${idx + 1}`, `Remove item ${idx + 1}`)}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {members.map((m) => {
              const active = row.assignedUserIds.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => toggleAssignee(row, m.id)}
                  aria-pressed={active}
                  className={`h-8 rounded-full border px-3 text-sm font-medium ${
                    active
                      ? "border-brand bg-brand-soft text-brand"
                      : "border-line bg-surface text-ink-muted"
                  }`}
                >
                  {nameOf(m.id)}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      <button
        type="button"
        onClick={() =>
          onRowsChange([
            ...rows,
            {
              id: crypto.randomUUID(),
              name: "",
              amount: "",
              assignedUserIds: members.map((m) => m.id),
            },
          ])
        }
        className="inline-flex h-9 items-center gap-1 text-sm font-semibold text-brand hover:underline"
      >
        <Plus className="h-4 w-4" />
        {t("เพิ่มรายการ", "Add item")}
      </button>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-muted">
        {[
          {
            label: "SC",
            value: serviceChargePct,
            preset: "10",
            onChange: onServiceChargePctChange,
          },
          { label: "VAT", value: vatPct, preset: "7", onChange: onVatPctChange },
        ].map((tax) => (
          <span key={tax.label} className="flex items-center gap-2">
            {tax.label}
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              min="0"
              max="100"
              value={tax.value}
              onChange={(e) => tax.onChange(e.target.value)}
              aria-label={`${tax.label} %`}
              className={PCT_INPUT_CLASS}
            />
            <button
              type="button"
              onClick={() => tax.onChange(tax.value === tax.preset ? "0" : tax.preset)}
              className="h-9 text-brand hover:underline"
            >
              {tax.preset}%
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}
