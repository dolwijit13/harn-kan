"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, HandCoins } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { ExpenseList } from "@/components/expense-list";
import { formatMoneyFromDecimal } from "@/lib/currencies";
import {
  formatMonthLabel,
  getCurrentMonthString,
  shiftMonth,
} from "@/lib/utils";
import type { ExpenseDTO, SettlementDTO } from "@/lib/types";

export default function ExpensesPage() {
  const { activeGroupId, activeGroup } = useWorkspace();
  const [tab, setTab] = useState<"expenses" | "settlements">("expenses");
  const [month, setMonth] = useState(getCurrentMonthString());
  const [filterByMonth, setFilterByMonth] = useState(true);
  const [categoryId, setCategoryId] = useState("");

  const expensesQuery = useQuery({
    queryKey: ["expenses", activeGroupId, filterByMonth ? month : "all", categoryId],
    queryFn: async () => {
      const params = new URLSearchParams({ groupId: activeGroupId! });
      if (filterByMonth) params.set("month", month);
      if (categoryId) params.set("categoryId", categoryId);
      const res = await fetch(`/api/expenses?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load expenses");
      return res.json() as Promise<{ expenses: ExpenseDTO[] }>;
    },
    enabled: Boolean(activeGroupId) && tab === "expenses",
  });

  const settlementsQuery = useQuery({
    queryKey: ["settlements", activeGroupId],
    queryFn: async () => {
      const res = await fetch(`/api/settlements?groupId=${activeGroupId}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load settlements");
      return res.json() as Promise<{ settlements: SettlementDTO[] }>;
    },
    enabled: Boolean(activeGroupId) && tab === "settlements",
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold tracking-tight text-ink">Expenses</h1>

        <div className="inline-flex rounded-xl border border-line bg-surface-muted p-1">
          <button
            type="button"
            onClick={() => setTab("expenses")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === "expenses" ? "bg-surface text-ink shadow-sm" : "text-ink-muted"
            }`}
          >
            Bills
          </button>
          <button
            type="button"
            onClick={() => setTab("settlements")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === "settlements" ? "bg-surface text-ink shadow-sm" : "text-ink-muted"
            }`}
          >
            Settlements
          </button>
        </div>
      </div>

      {tab === "expenses" ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl border border-line bg-surface px-1.5 py-1">
              <button
                type="button"
                onClick={() => {
                  setFilterByMonth(true);
                  setMonth((m) => shiftMonth(m, -1));
                }}
                className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setFilterByMonth((v) => !v)}
                className="min-w-[88px] px-2 text-center text-xs font-semibold text-ink"
              >
                {filterByMonth ? formatMonthLabel(month) : "All months"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFilterByMonth(true);
                  setMonth((m) => shiftMonth(m, 1));
                }}
                className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink focus:border-brand focus:outline-none"
              aria-label="Filter by category"
            >
              <option value="">All categories</option>
              {(activeGroup?.categories ?? []).map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.nameTh} ({cat.name})
                </option>
              ))}
            </select>
          </div>

          {expensesQuery.isLoading ? (
            <div className="h-64 animate-pulse rounded-2xl bg-surface-muted" />
          ) : (
            <ExpenseList expenses={expensesQuery.data?.expenses ?? []} />
          )}
        </>
      ) : settlementsQuery.isLoading ? (
        <div className="h-48 animate-pulse rounded-2xl bg-surface-muted" />
      ) : (settlementsQuery.data?.settlements ?? []).length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface p-8 text-center">
          <p className="text-sm font-medium text-ink">No settlements recorded yet</p>
          <p className="mt-1 text-xs text-ink-muted">
            Use &ldquo;Settle Up&rdquo; on the Home screen when transferring money back.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {(settlementsQuery.data?.settlements ?? []).map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3.5">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                  <HandCoins className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">
                    {s.fromUserName ?? "Member"} paid {s.toUserName ?? "Member"}
                  </p>
                  <p className="text-xs text-ink-muted truncate">
                    {new Date(s.settledAt).toLocaleDateString("en-GB", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                    {s.note ? ` · ${s.note}` : ""}
                  </p>
                </div>
              </div>
              <span className="shrink-0 text-sm font-semibold tabular-nums text-brand">
                {formatMoneyFromDecimal(s.amountBase, s.currency)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
