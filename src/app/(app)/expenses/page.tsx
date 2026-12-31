"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  HandCoins,
  Search,
} from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { ExpenseList } from "@/components/expense-list";
import { RecurringPanel } from "@/components/recurring-panel";
import { ActivityFeed } from "@/components/activity-feed";
import { SUPPORTED_CURRENCIES, formatMoneyFromDecimal } from "@/lib/currencies";
import {
  formatMonthLabel,
  getCurrentMonthString,
  shiftMonth,
} from "@/lib/utils";
import type { ExpenseDTO, SettlementDTO } from "@/lib/types";

type ExpensesTab = "expenses" | "recurring" | "settlements" | "activity";

export default function ExpensesPage() {
  const { activeGroupId, activeGroup } = useWorkspace();
  const [tab, setTab] = useState<ExpensesTab>("expenses");
  const [month, setMonth] = useState(getCurrentMonthString());
  const [filterByMonth, setFilterByMonth] = useState(true);
  const [categoryId, setCategoryId] = useState("");
  const [currency, setCurrency] = useState("");
  const [search, setSearch] = useState("");

  const buildFilterParams = () => {
    const params = new URLSearchParams({ groupId: activeGroupId! });
    if (filterByMonth) params.set("month", month);
    if (categoryId) params.set("categoryId", categoryId);
    if (currency) params.set("currency", currency);
    if (search.trim()) params.set("search", search.trim());
    return params;
  };

  const expensesQuery = useQuery({
    queryKey: [
      "expenses",
      activeGroupId,
      filterByMonth ? month : "all",
      categoryId,
      currency,
      search.trim(),
    ],
    queryFn: async () => {
      const res = await fetch(`/api/expenses?${buildFilterParams().toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Failed to load expenses");
      return res.json() as Promise<{ expenses: ExpenseDTO[] }>;
    },
    enabled: Boolean(activeGroupId) && tab === "expenses",
    placeholderData: keepPreviousData,
  });

  const settlementsQuery = useQuery({
    queryKey: ["settlements", activeGroupId],
    queryFn: async () => {
      const res = await fetch(`/api/settlements?groupId=${activeGroupId}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Failed to load settlements");
      return res.json() as Promise<{ settlements: SettlementDTO[] }>;
    },
    enabled: Boolean(activeGroupId) && tab === "settlements",
  });

  const exportUrl = activeGroupId
    ? `/api/expenses/export?${buildFilterParams().toString()}`
    : "#";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold tracking-tight text-ink">Expenses</h1>

        <div className="inline-flex rounded-xl border border-line bg-surface-muted p-1 overflow-x-auto max-w-full">
          {(
            [
              ["expenses", "Bills"],
              ["recurring", "Recurring"],
              ["settlements", "Settlements"],
              ["activity", "Activity"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                tab === key ? "bg-surface text-ink shadow-sm" : "text-ink-muted"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === "expenses" && (
        <>
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
                <input
                  type="search"
                  placeholder="Search description or note..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full rounded-xl border border-line bg-surface pl-8 pr-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>

              <a
                href={exportUrl}
                download
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-muted transition-colors"
                aria-label="Export CSV"
              >
                <Download className="h-3.5 w-3.5 text-brand" />
                <span className="hidden sm:inline">CSV</span>
              </a>
            </div>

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
                  className="min-w-[84px] px-1.5 text-center text-xs font-semibold text-ink"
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

              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink focus:border-brand focus:outline-none"
                aria-label="Filter by currency"
              >
                <option value="">All currencies</option>
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {expensesQuery.isLoading ? (
            <div className="h-64 animate-pulse rounded-2xl bg-surface-muted" />
          ) : (
            <ExpenseList expenses={expensesQuery.data?.expenses ?? []} />
          )}
        </>
      )}

      {tab === "recurring" && <RecurringPanel />}

      {tab === "settlements" &&
        (settlementsQuery.isLoading ? (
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
        ))}

      {tab === "activity" && <ActivityFeed />}
    </div>
  );
}
