"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Paperclip, Pencil, Trash2 } from "lucide-react";
import { CategoryIcon } from "./category-icon";
import { ConfirmDialog } from "./confirm-dialog";
import { ExpenseDetailSheet } from "./expense-detail-sheet";
import { useWorkspace } from "./workspace-provider";
import { formatMoneyFromDecimal } from "@/lib/currencies";
import { decimalToCents } from "@/lib/money";
import { formatDisplayDate } from "@/lib/utils";
import type { ExpenseDTO } from "@/lib/types";

export function ExpenseList({
  expenses,
  compact = false,
}: {
  expenses: ExpenseDTO[];
  compact?: boolean;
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
        throw new Error("Failed to delete expense");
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
      <div className="rounded-2xl border border-line bg-surface p-8 text-center">
        <p className="text-sm font-medium text-ink">No expenses yet</p>
        <p className="mt-1 text-xs text-ink-muted">
          Tap the + button below to log your first shared expense.
        </p>
      </div>
    );
  }

  return (
    <>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {expenses.map((exp) => {
          const isForeign = exp.originalCurrency !== exp.baseCurrency;
          const mySplit = exp.splits.find((s) => s.userId === me?.id);
          const myShareCents = mySplit ? decimalToCents(mySplit.owedAmountBase) : 0;
          const baseCents = decimalToCents(exp.baseAmount);
          const iPaid = exp.paidBy === me?.id;
          const myDeltaCents = iPaid ? baseCents - myShareCents : -myShareCents;

          const deltaLabel =
            myDeltaCents > 0 ? "you lent" : myDeltaCents < 0 ? "you owe" : "settled";

          const deltaFormatted = formatMoneyFromDecimal(
            (Math.abs(myDeltaCents) / 100).toFixed(2),
            exp.baseCurrency
          );

          return (
            <li
              key={exp.id}
              className="flex items-center gap-3 px-4 py-3.5 hover:bg-surface-muted/50 transition-colors"
            >
              <button
                type="button"
                onClick={() => setSelected(exp)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
                  style={{ backgroundColor: exp.category.color }}
                >
                  <CategoryIcon name={exp.category.icon} className="h-4.5 w-4.5" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-sm font-semibold text-ink">{exp.description}</p>
                    {exp.hasReceipt && (
                      <Paperclip className="h-3 w-3 shrink-0 text-ink-muted" aria-label="Has receipt" />
                    )}
                    {exp.splitType === "itemized" && (
                      <span className="shrink-0 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand">
                        Itemized
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-ink-muted">
                    {formatDisplayDate(exp.expenseDate)} ·{" "}
                    {iPaid ? "You paid" : `${exp.paidByName ?? "Partner"} paid`}{" "}
                    {formatMoneyFromDecimal(exp.baseAmount, exp.baseCurrency)}
                    {isForeign && (
                      <span className="ml-1 inline-block rounded bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
                        {formatMoneyFromDecimal(exp.originalAmount, exp.originalCurrency)}
                      </span>
                    )}
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-2 shrink-0">
                <div className="text-right">
                  <p className="text-[11px] font-medium text-ink-muted">{deltaLabel}</p>
                  <p
                    className={`text-sm font-semibold tabular-nums ${
                      myDeltaCents > 0
                        ? "text-brand"
                        : myDeltaCents < 0
                          ? "text-owe"
                          : "text-ink-muted"
                    }`}
                  >
                    {deltaFormatted}
                  </p>
                </div>

                {!compact && (
                  <div className="flex items-center gap-0.5 pl-1">
                    <button
                      type="button"
                      onClick={() => openEditExpense(exp)}
                      className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors"
                      aria-label={`Edit ${exp.description}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleting(exp)}
                      className="rounded-lg p-1.5 text-ink-muted hover:bg-owe-soft hover:text-owe transition-colors"
                      aria-label={`Delete ${exp.description}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <ExpenseDetailSheet
        expense={selected}
        onClose={() => setSelected(null)}
        onEdit={(exp) => openEditExpense(exp)}
        onDelete={(exp) => setDeleting(exp)}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete expense?"
        description={
          deleting
            ? `Remove "${deleting.description}" (${formatMoneyFromDecimal(deleting.baseAmount, deleting.baseCurrency)})? Balances and monthly analytics will recalculate immediately.`
            : ""
        }
        confirmLabel="Delete"
        destructive
        loading={deleteLoading}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}
