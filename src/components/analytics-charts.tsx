import { CategoryIcon } from "./category-icon";
import { useLanguage } from "./language-provider";
import { formatMoneyFromDecimal } from "@/lib/currencies";
import { formatShortMonthLabel } from "@/lib/utils";
import type { CategoryBreakdownItem, MonthlyTrendItem } from "@/lib/analytics";

export type AnalyticsScope = "household" | "mine";

const COMPACT_NUMBER = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export function CategoryList({
  data,
  currency,
  scope,
}: {
  data: CategoryBreakdownItem[];
  currency: string;
  scope: AnalyticsScope;
}) {
  const { t } = useLanguage();
  const rows = data
    .map((item) => ({
      id: item.categoryId,
      name: t(item.nameTh, item.name),
      icon: item.icon,
      amount: scope === "mine" ? item.myShareAmount : item.totalAmount,
      percentage: scope === "mine" ? item.mySharePercentage : item.percentage,
    }))
    .filter((row) => Number(row.amount) > 0)
    .sort((a, b) => Number(b.amount) - Number(a.amount));

  if (rows.length === 0) {
    return (
      <p className="rounded-xl bg-surface p-6 text-center text-[15px] text-ink-muted">
        {t("เดือนนี้ยังไม่มีรายการ", "No expenses this month")}
      </p>
    );
  }

  return (
    <ul className="hk-list">
      {rows.map((row) => (
        <li key={row.id}>
          <CategoryIcon name={row.icon} className="h-5 w-5 shrink-0 text-ink-muted" />
          <span className="min-w-0 flex-1 truncate">{row.name}</span>
          <span className="text-[13px] tabular-nums text-ink-muted">
            {row.percentage.toFixed(0)}%
          </span>
          <span className="min-w-20 text-right font-semibold tabular-nums">
            {formatMoneyFromDecimal(row.amount, currency)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function MonthlyTrend({
  data,
  currency,
  scope,
}: {
  data: MonthlyTrendItem[];
  currency: string;
  scope: AnalyticsScope;
}) {
  const { language, t } = useLanguage();
  const bars = data.map((item) => ({
    month: item.month,
    label: formatShortMonthLabel(item.month, language),
    amount: scope === "mine" ? item.myShareAmount : item.totalAmount,
  }));
  if (bars.every((bar) => Number(bar.amount) === 0)) {
    return (
      <p className="rounded-xl bg-surface p-6 text-center text-[15px] text-ink-muted">
        {t("ช่วงนี้ยังไม่มีรายการ", "No expenses in these months")}
      </p>
    );
  }
  const max = Math.max(...bars.map((bar) => Number(bar.amount)), 1);

  return (
    <ol className="flex gap-1.5 rounded-xl bg-surface p-3.5 sm:gap-3">
      {bars.map((bar, index) => (
        <li key={bar.month} className="min-w-0 flex-1 text-center">
          <div className="flex h-32 flex-col justify-end" aria-hidden="true">
            <span className="whitespace-nowrap text-[11px] tabular-nums text-ink-muted">
              {(bars.length <= 6 || Number(bar.amount) === max) && Number(bar.amount) > 0
                ? COMPACT_NUMBER.format(Number(bar.amount))
                : ""}
            </span>
            <div
              className={`mt-1 rounded-t ${index === bars.length - 1 ? "bg-brand" : "bg-brand opacity-25"}`}
              style={{ height: `${(Number(bar.amount) / max) * 80}%` }}
            />
          </div>
          <span className="mt-1.5 block text-xs text-ink-muted" aria-hidden="true">
            {bar.label}
          </span>
          <span className="sr-only">
            {bar.label} {formatMoneyFromDecimal(bar.amount, currency)}
          </span>
        </li>
      ))}
    </ol>
  );
}
