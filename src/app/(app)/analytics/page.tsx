"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  CategoryList,
  MonthlyTrend,
  type AnalyticsScope,
} from "@/components/analytics-charts";
import { MonthPicker } from "@/components/month-picker";
import { SegmentedControl } from "@/components/segmented-control";
import { useWorkspace } from "@/components/workspace-provider";
import { useLanguage } from "@/components/language-provider";
import { formatMoneyFromDecimal } from "@/lib/currencies";
import { formatMonthLabel, getCurrentMonthString } from "@/lib/utils";
import type { MonthlyAnalyticsResult } from "@/lib/analytics";
import { errorText } from "@/lib/i18n";

export default function AnalyticsPage() {
  const { language, t } = useLanguage();
  const { activeGroupId, activeGroup } = useWorkspace();
  const [month, setMonth] = useState(getCurrentMonthString());
  const [scope, setScope] = useState<AnalyticsScope>("household");
  const [trendMonths, setTrendMonths] = useState<6 | 12>(6);

  const analyticsQuery = useQuery({
    queryKey: ["analytics", activeGroupId, month, trendMonths],
    queryFn: async () => {
      const res = await fetch(
        `/api/analytics?groupId=${activeGroupId}&month=${month}&months=${trendMonths}`,
        { cache: "no-store" }
      );
      if (!res.ok) throw new Error(t("โหลดสรุปไม่สำเร็จ", "Couldn't load the summary"));
      return res.json() as Promise<MonthlyAnalyticsResult & { currency: string }>;
    },
    enabled: Boolean(activeGroupId),
    placeholderData: keepPreviousData,
  });

  const data = analyticsQuery.data;
  const currency = data?.currency ?? activeGroup?.defaultCurrency ?? "THB";

  return (
    <div className="space-y-4">
      <MonthPicker month={month} onChange={setMonth}>
        <h1 className="text-[17px] font-semibold text-ink">{formatMonthLabel(month, language)}</h1>
      </MonthPicker>

      {data ? (
        <>
          <div
            role="group"
            aria-label={t("ดูยอดของใคร", "Whose spending")}
            className="flex rounded-xl bg-line p-0.5"
          >
            <ScopeButton
              label={t("ทั้งหมด", "Everyone")}
              amount={formatMoneyFromDecimal(data.totalHouseholdAmount, currency)}
              detail={t(`${data.expenseCount} รายการ`, `Expenses: ${data.expenseCount}`)}
              selected={scope === "household"}
              onSelect={() => setScope("household")}
            />
            <ScopeButton
              label={t("ส่วนของคุณ", "Your share")}
              amount={formatMoneyFromDecimal(data.myShareAmount, currency)}
              detail={t(
                `คุณจ่ายไป ${formatMoneyFromDecimal(data.myPaidAmount, currency)}`,
                `You paid ${formatMoneyFromDecimal(data.myPaidAmount, currency)}`
              )}
              selected={scope === "mine"}
              onSelect={() => setScope("mine")}
            />
          </div>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="hk-heading">{t("ย้อนหลัง", "Past months")}</h2>
              <div className="w-44">
                <SegmentedControl
                  label={t("จำนวนเดือน", "Number of months")}
                  options={[
                    { value: 6, label: t("6 เดือน", "6 months") },
                    { value: 12, label: t("12 เดือน", "12 months") },
                  ]}
                  value={trendMonths}
                  onChange={setTrendMonths}
                />
              </div>
            </div>
            <MonthlyTrend data={data.monthlyTrend} currency={currency} scope={scope} />
          </section>

          <section className="space-y-2">
            <h2 className="hk-heading">{t("หมวดหมู่", "Categories")}</h2>
            <CategoryList data={data.categoryBreakdown} currency={currency} scope={scope} />
          </section>
        </>
      ) : analyticsQuery.isError ? (
        <p className="hk-error" role="alert">
          {errorText(analyticsQuery.error, language)}
        </p>
      ) : (
        <div className="animate-pulse space-y-4" aria-busy="true">
          <div className="h-[88px] rounded-xl bg-surface-muted" />
          <div className="h-60 rounded-xl bg-surface-muted" />
          <div className="h-44 rounded-xl bg-surface-muted" />
        </div>
      )}
    </div>
  );
}

function ScopeButton({
  label,
  amount,
  detail,
  selected,
  onSelect,
}: {
  label: string;
  amount: string;
  detail: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={`min-w-0 flex-1 rounded-[10px] px-3 py-2 text-left text-[13px] text-ink-muted transition-colors ${
        selected ? "bg-selected" : ""
      }`}
    >
      <span className="block">{label}</span>
      <span
        className={`block truncate text-xl font-semibold tabular-nums ${selected ? "text-ink" : ""}`}
      >
        {amount}
      </span>
      <span className="block truncate tabular-nums">{detail}</span>
    </button>
  );
}
