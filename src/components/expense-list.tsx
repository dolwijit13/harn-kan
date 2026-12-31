"use client";

import { Fragment, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { HandCoins, Paperclip } from "lucide-react";
import { CategoryIcon } from "./category-icon";
import { ConfirmDialog } from "./confirm-dialog";
import { ExpenseDetailSheet } from "./expense-detail-sheet";
import { ModalShell } from "./modal-shell";
import { useWorkspace } from "./workspace-provider";
import { useLanguage } from "./language-provider";
import { formatMoneyFromCents, formatMoneyFromDecimal } from "@/lib/currencies";
import { errorText } from "@/lib/i18n";
import { decimalToCents } from "@/lib/money";
import { buildTimeline, type TimelineItem } from "@/lib/timeline";
import {
  formatDateTime,
  formatDisplayDate,
  formatMonthLabel,
  formatWeekday,
  spaceLatin,
  transferLabel,
} from "@/lib/utils";
import type { ExpenseDTO, SettlementDTO } from "@/lib/types";

export function ExpenseList({
  expenses,
  settlements = [],
  limit,
  showMonths = false,
  action,
  emptyText,
}: {
  expenses: ExpenseDTO[];
  settlements?: SettlementDTO[];
  limit?: number;
  showMonths?: boolean;
  /** Sits beside the first month heading. */
  action?: React.ReactNode;
  emptyText?: string;
}) {
  const { language, t } = useLanguage();
  const queryClient = useQueryClient();
  const { me, openEditExpense, invalidateWorkspace } = useWorkspace();
  const [selected, setSelected] = useState<ExpenseDTO | null>(null);
  const [deleting, setDeleting] = useState<ExpenseDTO | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const [selectedSettlement, setSelectedSettlement] = useState<SettlementDTO | null>(null);
  const [undoingSettlement, setUndoingSettlement] = useState<SettlementDTO | null>(null);
  const [undoLoading, setUndoLoading] = useState(false);
  const [settlementError, setSettlementError] = useState<string | null>(null);

  const handleDelete = async () => {
    if (!deleting) return;
    const targetId = deleting.id;
    setDeleteLoading(true);
    setDeleting(null);

    const previous = queryClient.getQueriesData<{ expenses: ExpenseDTO[] }>({
      queryKey: ["expenses"],
    });
    queryClient.setQueriesData<{ expenses: ExpenseDTO[] }>({ queryKey: ["expenses"] }, (old) =>
      old ? { expenses: old.expenses.filter((e) => e.id !== targetId) } : old
    );

    try {
      const res = await fetch(`/api/expenses/${targetId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        throw new Error(t("ลบรายการไม่สำเร็จ", "Couldn't delete the expense"));
      }
      await invalidateWorkspace();
    } catch {
      for (const [key, data] of previous) {
        queryClient.setQueryData(key, data);
      }
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleUndoSettlement = async () => {
    if (!undoingSettlement) return;
    setUndoLoading(true);
    setSettlementError(null);
    try {
      const res = await fetch(`/api/settlements/${undoingSettlement.id}`, { method: "DELETE" });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? t("ยกเลิกการโอนไม่สำเร็จ", "Couldn't undo the transfer"));
      }
      await invalidateWorkspace();
    } catch (err) {
      setSettlementError(errorText(err, language));
    } finally {
      setUndoLoading(false);
      setUndoingSettlement(null);
    }
  };

  const timeline = buildTimeline({ expenses, settlements, limit });

  if (timeline.length === 0) {
    return (
      <div className="rounded-xl bg-surface p-6 text-center">
        <p className="text-[15px] font-semibold text-ink">
          {emptyText ?? t("ยังไม่มีรายการ", "No expenses yet")}
        </p>
        {!emptyText && (
          <p className="mt-1 text-sm text-ink-muted">
            {t("กดปุ่ม + เพื่อเพิ่มรายการแรก", "Tap + to add the first one")}
          </p>
        )}
      </div>
    );
  }

  const days: TimelineItem[][] = [];
  for (const item of timeline) {
    const day = days[days.length - 1];
    if (day?.[0].date === item.date) day.push(item);
    else days.push([item]);
  }

  const isRejectingSettlement =
    undoingSettlement !== null && undoingSettlement.createdBy !== me?.id;

  return (
    <>
      <div className="space-y-2.5">
        {settlementError && (
          <p role="alert" className="hk-error">
            {settlementError}
          </p>
        )}

        {days.map((day, index) => {
          const date = day[0].date;
          const month = date.slice(0, 7);
          const isNewMonth = month !== days[index - 1]?.[0].date.slice(0, 7);
          return (
            <Fragment key={date}>
              {showMonths && isNewMonth && (
                <div className={`flex items-center justify-between ${index > 0 ? "pt-3" : ""}`}>
                  <h2 className="hk-heading">{formatMonthLabel(month, language)}</h2>
                  {index === 0 && action}
                </div>
              )}
              <section
                aria-label={formatDisplayDate(date, language)}
                className="grid grid-cols-[58px_minmax(0,1fr)] sm:grid-cols-[76px_minmax(0,1fr)]"
              >
                <div className="pl-1 pt-2" aria-hidden="true">
                  <p className="text-[32px] font-bold leading-none tracking-tight tabular-nums">
                    {Number(date.slice(8))}
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">{formatWeekday(date, language)}</p>
                </div>
                <ul className="hk-list">
                  {day.map((item) =>
                    item.kind === "expense" ? (
                      <li key={`expense-${item.expense.id}`} className="!p-0">
                        <ExpenseRow
                          expense={item.expense}
                          myId={me?.id}
                          onSelect={() => setSelected(item.expense)}
                        />
                      </li>
                    ) : (
                      <li key={`settlement-${item.settlement.id}`} className="!p-0">
                        <SettlementRow
                          settlement={item.settlement}
                          myId={me?.id}
                          onSelect={() => {
                            setSettlementError(null);
                            setSelectedSettlement(item.settlement);
                          }}
                        />
                      </li>
                    )
                  )}
                </ul>
              </section>
            </Fragment>
          );
        })}
      </div>

      <ExpenseDetailSheet
        expense={selected}
        onClose={() => setSelected(null)}
        onEdit={(exp) => openEditExpense(exp)}
        onDelete={(exp) => setDeleting(exp)}
      />

      <SettlementDetailSheet
        settlement={selectedSettlement}
        myId={me?.id}
        onClose={() => setSelectedSettlement(null)}
        onUndo={(settlement) => {
          setSelectedSettlement(null);
          setUndoingSettlement(settlement);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title={t("ลบรายการนี้?", "Delete this expense?")}
        description={
          deleting
            ? t(
                `"${deleting.description}" ${formatMoneyFromDecimal(deleting.baseAmount, deleting.baseCurrency)} จะหายไปจากยอดค้างและสรุปรายเดือน`,
                `"${deleting.description}" ${formatMoneyFromDecimal(deleting.baseAmount, deleting.baseCurrency)} will be gone from the balances and the monthly summary`
              )
            : ""
        }
        confirmLabel={t("ลบ", "Delete")}
        destructive
        loading={deleteLoading}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleting(null)}
      />

      <ConfirmDialog
        open={Boolean(undoingSettlement)}
        title={
          isRejectingSettlement
            ? t("ยังไม่ได้รับเงินนี้?", "Didn't get this money?")
            : t("ยกเลิกการโอนนี้?", "Undo this transfer?")
        }
        description={
          undoingSettlement
            ? `${transferLabel(undoingSettlement, me?.id, t)} ${formatMoneyFromDecimal(undoingSettlement.amountBase, undoingSettlement.currency)} ${t("จะไม่ถูกนับ ยอดค้างจะกลับมาเหมือนเดิม และคนอื่นในกลุ่มจะได้แจ้งเตือน", "won't count anymore. The debt comes back, and the others in the group get a notification")}`
            : ""
        }
        confirmLabel={
          isRejectingSettlement ? t("ยังไม่ได้รับ", "Not received") : t("ยกเลิกการโอน", "Undo transfer")
        }
        destructive
        loading={undoLoading}
        onConfirm={() => void handleUndoSettlement()}
        onCancel={() => setUndoingSettlement(null)}
      />
    </>
  );
}

function ExpenseRow({
  expense,
  myId,
  onSelect,
}: {
  expense: ExpenseDTO;
  myId: string | undefined;
  onSelect: () => void;
}) {
  const { t } = useLanguage();
  const mySplit = expense.splits.find((s) => s.userId === myId);
  const myShareCents = mySplit ? decimalToCents(mySplit.owedAmountBase) : 0;
  const iPaid = expense.paidBy === myId;
  const deltaCents = iPaid ? decimalToCents(expense.baseAmount) - myShareCents : -myShareCents;
  const payer = iPaid ? t("คุณ", "You") : (expense.paidByName ?? t("สมาชิก", "Member"));

  return (
    <button
      type="button"
      onClick={onSelect}
      className="flex min-h-[54px] w-full items-center gap-2.5 py-2 pr-3.5 text-left"
    >
      <CategoryIcon name={expense.category.icon} className="h-5 w-5 shrink-0 text-ink-muted" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate">{expense.description}</span>
          {expense.hasReceipt && (
            <Paperclip
              className="h-3.5 w-3.5 shrink-0 text-ink-muted"
              aria-label={t("มีสลิป", "Has a receipt")}
            />
          )}
        </span>
        <span className="block truncate text-[13px] text-ink-muted">
          {spaceLatin(t(`${payer}จ่าย`, `${payer} paid`))}{" "}
          {formatMoneyFromDecimal(expense.baseAmount, expense.baseCurrency)}
          {expense.originalCurrency !== expense.baseCurrency &&
            ` (${formatMoneyFromDecimal(expense.originalAmount, expense.originalCurrency)})`}
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span
          className={`block font-semibold tabular-nums ${
            deltaCents > 0 ? "text-brand" : deltaCents < 0 ? "text-owe" : "text-ink-muted"
          }`}
        >
          {formatMoneyFromCents(Math.abs(deltaCents), expense.baseCurrency)}
        </span>
        <span className="block text-[13px] text-ink-muted">
          {deltaCents > 0
            ? t("คุณได้คืน", "You get back")
            : deltaCents < 0
              ? t("คุณค้าง", "You owe")
              : t("ไม่ค้าง", "Even")}
        </span>
      </span>
    </button>
  );
}

function SettlementRow({
  settlement,
  myId,
  onSelect,
}: {
  settlement: SettlementDTO;
  myId: string | undefined;
  onSelect: () => void;
}) {
  const { t } = useLanguage();
  return (
    <button
      type="button"
      onClick={onSelect}
      className="flex min-h-[54px] w-full items-center gap-2.5 py-2 pr-3.5 text-left"
    >
      <HandCoins className="h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{transferLabel(settlement, myId, t)}</span>
        <span className="block truncate text-[13px] text-ink-muted">
          {t("การโอน", "Transfer")}
          {settlement.note && ` · ${settlement.note}`}
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className="block font-semibold tabular-nums text-brand">
          {formatMoneyFromDecimal(settlement.amountBase, settlement.currency)}
        </span>
        <span className="block text-[13px] text-ink-muted">{t("โอนแล้ว", "Paid")}</span>
      </span>
    </button>
  );
}

function SettlementDetailSheet({
  settlement,
  myId,
  onClose,
  onUndo,
}: {
  settlement: SettlementDTO | null;
  myId: string | undefined;
  onClose: () => void;
  onUndo: (settlement: SettlementDTO) => void;
}) {
  const { language, t } = useLanguage();
  if (!settlement) return null;

  const canUndo = settlement.createdBy === myId || settlement.toUserId === myId;
  const fromName =
    settlement.fromUserId === myId
      ? t("คุณ", "You")
      : (settlement.fromUserName ?? t("สมาชิก", "Member"));
  const toName =
    settlement.toUserId === myId ? t("คุณ", "You") : (settlement.toUserName ?? t("สมาชิก", "Member"));

  const details: Array<{ label: string; value: string }> = [
    { label: t("วันที่", "Date"), value: formatDateTime(settlement.settledAt, language) },
    { label: t("คนโอน", "From"), value: fromName },
    { label: t("คนรับ", "To"), value: toName },
  ];
  if (settlement.note) details.push({ label: t("โน้ต", "Note"), value: settlement.note });

  return (
    <ModalShell open={Boolean(settlement)} onClose={onClose} title={t("การโอน", "Transfer")}>
      <div className="space-y-5 pb-2">
        <section>
          <p className="text-[34px] font-bold leading-tight tracking-tight tabular-nums text-brand">
            {formatMoneyFromDecimal(settlement.amountBase, settlement.currency)}
          </p>
          <dl className="mt-2 divide-y divide-line">
            {details.map((d) => (
              <div key={d.label} className="flex justify-between gap-4 py-2 text-[15px]">
                <dt className="text-ink-muted">{d.label}</dt>
                <dd className="min-w-0 break-words text-right tabular-nums">{d.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {canUndo && (
          <button
            type="button"
            onClick={() => onUndo(settlement)}
            className="hk-btn hk-btn-danger w-full"
          >
            {settlement.createdBy === myId
              ? t("ยกเลิกการโอน", "Undo transfer")
              : t("ยังไม่ได้รับเงินนี้", "I didn't get this money")}
          </button>
        )}
      </div>
    </ModalShell>
  );
}
