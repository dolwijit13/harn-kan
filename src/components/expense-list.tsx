"use client";

import { Fragment, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Paperclip } from "lucide-react";
import { CategoryIcon } from "./category-icon";
import { ConfirmDialog } from "./confirm-dialog";
import { ExpenseDetailSheet } from "./expense-detail-sheet";
import { useWorkspace } from "./workspace-provider";
import { formatMoneyFromCents, formatMoneyFromDecimal } from "@/lib/currencies";
import { decimalToCents } from "@/lib/money";
import {
  formatDisplayDate,
  formatMonthLabel,
  formatWeekday,
  spaceLatin,
} from "@/lib/utils";
import type { ExpenseDTO } from "@/lib/types";

export function ExpenseList({
  expenses,
  showMonths = false,
  action,
  emptyText,
}: {
  expenses: ExpenseDTO[];
  showMonths?: boolean;
  /** Sits beside the first month heading. */
  action?: React.ReactNode;
  emptyText?: string;
}) {
  const queryClient = useQueryClient();
  const { me, openEditExpense, invalidateWorkspace } = useWorkspace();
  const [selected, setSelected] = useState<ExpenseDTO | null>(null);
  const [deleting, setDeleting] = useState<ExpenseDTO | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const handleDelete = async () => {
    if (!deleting) return;
    const targetId = deleting.id;
    setDeleteLoading(true);
    setDeleting(null);

    const previous = queryClient.getQueriesData<{ expenses: ExpenseDTO[] }>({
      queryKey: ["expenses"],
    });
    queryClient.setQueriesData<{ expenses: ExpenseDTO[] }>(
      { queryKey: ["expenses"] },
      (old) =>
        old ? { expenses: old.expenses.filter((e) => e.id !== targetId) } : old
    );

    try {
      const res = await fetch(`/api/expenses/${targetId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        throw new Error("ลบรายการไม่สำเร็จ");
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

  if (expenses.length === 0) {
    return (
      <div className="rounded-xl bg-surface p-6 text-center">
        <p className="text-[15px] font-semibold text-ink">{emptyText ?? "ยังไม่มีรายการ"}</p>
        {!emptyText && (
          <p className="mt-1 text-sm text-ink-muted">กดปุ่ม + เพื่อเพิ่มรายการแรก</p>
        )}
      </div>
    );
  }

  const days: ExpenseDTO[][] = [];
  for (const expense of expenses) {
    const day = days[days.length - 1];
    if (day?.[0].expenseDate === expense.expenseDate) day.push(expense);
    else days.push([expense]);
  }

  return (
    <>
      <div className="space-y-2.5">
        {days.map((day, index) => {
          const date = day[0].expenseDate;
          const month = date.slice(0, 7);
          const isNewMonth = month !== days[index - 1]?.[0].expenseDate.slice(0, 7);
          return (
            <Fragment key={date}>
              {showMonths && isNewMonth && (
                <div className={`flex items-center justify-between ${index > 0 ? "pt-3" : ""}`}>
                  <h2 className="hk-heading">{formatMonthLabel(month)}</h2>
                  {index === 0 && action}
                </div>
              )}
              <section
                aria-label={formatDisplayDate(date)}
                className="grid grid-cols-[58px_minmax(0,1fr)] sm:grid-cols-[76px_minmax(0,1fr)]"
              >
                <div className="pl-1 pt-2" aria-hidden="true">
                  <p className="text-[32px] font-bold leading-none tracking-tight tabular-nums">
                    {Number(date.slice(8))}
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">{formatWeekday(date)}</p>
                </div>
                <ul className="hk-list">
                  {day.map((expense) => (
                    <li key={expense.id} className="!p-0">
                      <ExpenseRow
                        expense={expense}
                        myId={me?.id}
                        onSelect={() => setSelected(expense)}
                      />
                    </li>
                  ))}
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

      <ConfirmDialog
        open={Boolean(deleting)}
        title="ลบรายการนี้?"
        description={
          deleting
            ? `"${deleting.description}" ${formatMoneyFromDecimal(deleting.baseAmount, deleting.baseCurrency)} จะหายไปจากยอดค้างและสรุปรายเดือน`
            : ""
        }
        confirmLabel="ลบ"
        destructive
        loading={deleteLoading}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleting(null)}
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
  const mySplit = expense.splits.find((s) => s.userId === myId);
  const myShareCents = mySplit ? decimalToCents(mySplit.owedAmountBase) : 0;
  const iPaid = expense.paidBy === myId;
  const deltaCents = iPaid ? decimalToCents(expense.baseAmount) - myShareCents : -myShareCents;
  const payer = iPaid ? "คุณ" : (expense.paidByName ?? "สมาชิก");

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
            <Paperclip className="h-3.5 w-3.5 shrink-0 text-ink-muted" aria-label="มีสลิป" />
          )}
        </span>
        <span className="block truncate text-[13px] text-ink-muted">
          {spaceLatin(`${payer}จ่าย`)}{" "}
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
          {deltaCents > 0 ? "คุณได้คืน" : deltaCents < 0 ? "คุณค้าง" : "ไม่ค้าง"}
        </span>
      </span>
    </button>
  );
}
