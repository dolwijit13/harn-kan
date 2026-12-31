"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, TrendingDown, TrendingUp } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { formatMoneyFromDecimal } from "@/lib/currencies";
import {
  formatMonthLabel,
  getCurrentMonthString,
  shiftMonth,
} from "@/lib/utils";
import type { MonthlyAnalyticsResult } from "@/lib/analytics";

const CategoryDonutChart = dynamic(
  () => import("@/components/analytics-charts").then((m) => m.CategoryDonutChart),
  {
    ssr: false,
    loading: () => <div className="h-52 w-full animate-pulse rounded-xl bg-surface-muted" />,
  }
);

const MonthlyTrendBarChart = dynamic(
  () => import("@/components/analytics-charts").then((m) => m.MonthlyTrendBarChart),
  {
    ssr: false,
    loading: () => <div className="h-64 w-full animate-pulse rounded-xl bg-surface-muted" />,
  }
);

export default function AnalyticsPage() {
  const { activeGroupId, activeGroup } = useWorkspace();
  const [month, setMonth] = useState(getCurrentMonthString());
  const [scope, setScope] = useState<"household" | "mine">("household");
  const [trendMonths, setTrendMonths] = useState<6 | 12>(6);

  const analyticsQuery = useQuery({
    queryKey: ["analytics", activeGroupId, month, trendMonths],
    queryFn: async () => {
      const res = await fetch(
        `/api/analytics?groupId=${activeGroupId}&month=${month}&months=${trendMonths}`,
        { cache: "no-store" }
      );
      if (!res.ok) throw new Error("Failed to load analytics");
      return res.json() as Promise<MonthlyAnalyticsResult & { currency: string }>;
    },
    enabled: Boolean(activeGroupId),
    placeholderData: keepPreviousData,
  });

  const data = analyticsQuery.data;
  const currency = data?.currency ?? activeGroup?.defaultCurrency ?? "THB";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold tracking-tight text-ink">Analytics</h1>

        <div className="flex items-center gap-1 rounded-xl border border-line bg-surface px-1.5 py-1">
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[92px] text-center text-xs font-semibold text-ink">
            {formatMonthLabel(month)}
          </span>
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {analyticsQuery.isLoading || !data ? (
        <div className="space-y-4 animate-pulse">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="h-24 rounded-2xl bg-surface-muted" />
            <div className="h-24 rounded-2xl bg-surface-muted" />
            <div className="h-24 rounded-2xl bg-surface-muted" />
            <div className="h-24 rounded-2xl bg-surface-muted" />
          </div>
          <div className="h-64 rounded-2xl bg-surface-muted" />
          <div className="h-72 rounded-2xl bg-surface-muted" />
        </div>
      ) : (
        <>
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-line bg-surface p-4">
              <p className="text-xs text-ink-muted">Total Household</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-ink">
                {formatMoneyFromDecimal(data.totalHouseholdAmount, currency)}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                {data.expenseCount} bills
              </p>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-4">
              <p className="text-xs text-ink-muted">My Share</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-brand">
                {formatMoneyFromDecimal(data.myShareAmount, currency)}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Paid {formatMoneyFromDecimal(data.myPaidAmount, currency)}
              </p>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-4">
              <p className="text-xs text-ink-muted">Partner / Others</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-ink">
                {formatMoneyFromDecimal(data.partnerShareAmount, currency)}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-muted">Shared portion</p>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-4">
              <p className="text-xs text-ink-muted">vs Last Month</p>
              {data.momChangePercent === null ? (
                <p className="mt-1 text-lg font-bold text-ink-muted">—</p>
              ) : (
                <p
                  className={`mt-1 inline-flex items-center gap-1 text-lg font-bold tabular-nums ${
                    data.momChangePercent > 0 ? "text-owe" : "text-brand"
                  }`}
                >
                  {data.momChangePercent > 0 ? (
                    <TrendingUp className="h-4 w-4" />
                  ) : (
                    <TrendingDown className="h-4 w-4" />
                  )}
                  {data.momChangePercent > 0 ? "+" : ""}
                  {data.momChangePercent.toFixed(1)}%
                </p>
              )}
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Prev {formatMoneyFromDecimal(data.previousMonthTotalAmount, currency)}
              </p>
            </div>
          </div>

          {/* Category Donut Chart */}
          <section className="rounded-2xl border border-line bg-surface p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">Spending by Category</h2>
              <div className="inline-flex rounded-lg border border-line bg-surface-muted p-0.5">
                <button
                  type="button"
                  onClick={() => setScope("household")}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    scope === "household" ? "bg-surface text-ink shadow-sm" : "text-ink-muted"
                  }`}
                >
                  Total
                </button>
                <button
                  type="button"
                  onClick={() => setScope("mine")}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    scope === "mine" ? "bg-surface text-ink shadow-sm" : "text-ink-muted"
                  }`}
                >
                  My Share
                </button>
              </div>
            </div>
            <CategoryDonutChart
              data={data.categoryBreakdown}
              currency={currency}
              scope={scope}
            />
          </section>

          {/* Monthly Trend Bar Chart */}
          <section className="rounded-2xl border border-line bg-surface p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-ink">Monthly Trend</h2>
                <p className="text-xs text-ink-muted">
                  Settlements are excluded from spending totals.
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-line bg-surface-muted p-0.5">
                <button
                  type="button"
                  onClick={() => setTrendMonths(6)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                    trendMonths === 6 ? "bg-surface text-ink shadow-sm" : "text-ink-muted"
                  }`}
                >
                  6M
                </button>
                <button
                  type="button"
                  onClick={() => setTrendMonths(12)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                    trendMonths === 12 ? "bg-surface text-ink shadow-sm" : "text-ink-muted"
                  }`}
                >
                  12M
                </button>
              </div>
            </div>
            <MonthlyTrendBarChart data={data.monthlyTrend} currency={currency} />
            <div className="mt-3 flex items-center justify-center gap-5 text-xs text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#0F766E]" />
                Total Household
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#9C6644]" />
                My Share
              </span>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
