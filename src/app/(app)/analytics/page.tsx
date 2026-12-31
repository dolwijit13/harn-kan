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
import { formatMoneyFromDecimal } from "@/lib/currencies";
import { formatMonthLabel, getCurrentMonthString } from "@/lib/utils";
import type { MonthlyAnalyticsResult } from "@/lib/analytics";

export default function AnalyticsPage() {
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
      if (!res.ok) throw new Error("โหลดสรุปไม่สำเร็จ");
      return res.json() as Promise<MonthlyAnalyticsResult & { currency: string }>;
    },
    enabled: Boolean(activeGroupId),
    placeholderData: keepPreviousData,
  });

  const data = analyticsQuery.data;
  const currency = data?.currency ?? activeGroup?.defaultCurrency ?? "THB";

  return (
    <div className="space-y-5">
      <MonthPicker month={month} onChange={setMonth}>
        <h1 className="text-[17px] font-semibold text-ink">{formatMonthLabel(month)}</h1>
      </MonthPicker>

      {data ? (
        <>
          <dl className="hk-list">
            <SummaryRow
              label="ทั้งหมด"
              detail={`${data.expenseCount} รายการ`}
              value={formatMoneyFromDecimal(data.totalHouseholdAmount, currency)}
            />
            <SummaryRow
              label="ส่วนของคุณ"
              detail={`คุณจ่ายไป ${formatMoneyFromDecimal(data.myPaidAmount, currency)}`}
              value={formatMoneyFromDecimal(data.myShareAmount, currency)}
              highlight
            />
            <SummaryRow
              label="ส่วนของคนอื่น"
              value={formatMoneyFromDecimal(data.partnerShareAmount, currency)}
            />
            <SummaryRow
              label="เทียบกับเดือนก่อน"
              detail={`เดือนก่อน ${formatMoneyFromDecimal(data.previousMonthTotalAmount, currency)}`}
              value={
                data.momChangePercent === null
                  ? "—"
                  : `${Math.round(data.momChangePercent) > 0 ? "+" : ""}${Math.round(data.momChangePercent)}%`
              }
            />
          </dl>

          <SegmentedControl
            label="ดูยอดของใคร"
            options={[
              { value: "household", label: "ทั้งหมด" },
              { value: "mine", label: "ส่วนของคุณ" },
            ]}
            value={scope}
            onChange={setScope}
          />

          <section className="space-y-2">
            <h2 className="hk-heading">หมวดหมู่</h2>
            <CategoryList data={data.categoryBreakdown} currency={currency} scope={scope} />
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="hk-heading">ย้อนหลัง</h2>
              <div className="w-44">
                <SegmentedControl
                  label="จำนวนเดือน"
                  options={[
                    { value: 6, label: "6 เดือน" },
                    { value: 12, label: "12 เดือน" },
                  ]}
                  value={trendMonths}
                  onChange={setTrendMonths}
                />
              </div>
            </div>
            <MonthlyTrend data={data.monthlyTrend} currency={currency} scope={scope} />
          </section>
        </>
      ) : analyticsQuery.isError ? (
        <p className="hk-error" role="alert">
          {analyticsQuery.error.message}
        </p>
      ) : (
        <div className="animate-pulse space-y-5" aria-busy="true">
          <div className="h-52 rounded-xl bg-surface-muted" />
          <div className="h-52 rounded-xl bg-surface-muted" />
          <div className="h-44 rounded-xl bg-surface-muted" />
        </div>
      )}
    </div>
  );
}

function SummaryRow({
  label,
  detail,
  value,
  highlight = false,
}: {
  label: string;
  detail?: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="justify-between">
      <dt>
        {label}
        {detail && <span className="block text-[13px] text-ink-muted">{detail}</span>}
      </dt>
      <dd className={`font-semibold tabular-nums ${highlight ? "text-brand" : ""}`}>{value}</dd>
    </div>
  );
}
