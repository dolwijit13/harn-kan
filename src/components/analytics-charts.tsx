import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { CategoryIcon } from "./category-icon";
import { useLanguage } from "./language-provider";
import { formatMoneyFromDecimal } from "@/lib/currencies";
import { formatShortMonthLabel } from "@/lib/utils";
import { percentChange, type CategoryBreakdownItem, type MonthlyTrendItem } from "@/lib/analytics";

export type AnalyticsScope = "household" | "mine";

const COMPACT_NUMBER = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** Most rows the category list has before it is opened, with the "more" row included. */
const CLOSED_ROW_COUNT = 4;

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
  const [open, setOpen] = useState(false);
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

  const canOpen = rows.length > CLOSED_ROW_COUNT;
  const shownRows = canOpen && !open ? rows.slice(0, CLOSED_ROW_COUNT - 1) : rows;

  return (
    <ul className="hk-list">
      {shownRows.map((row) => (
        <li key={row.id} className="min-h-10 py-1.5">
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
      {canOpen && (
        <li className="min-h-10 py-0">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="flex min-h-10 flex-1 items-center gap-3 text-left text-ink-muted"
          >
            <ChevronDown className={`h-5 w-5 shrink-0 ${open ? "rotate-180" : ""}`} />
            {open
              ? t("ย่อรายการ", "Show fewer")
              : t(
                  `ดูอีก ${rows.length - shownRows.length} หมวด`,
                  `Show ${rows.length - shownRows.length} more`
                )}
          </button>
        </li>
      )}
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
  const [previous, current] = bars.slice(-2);
  const change = percentChange(Number(current.amount), Number(previous.amount));
  const max = Math.max(...bars.map((bar) => Number(bar.amount)), 1);

  return (
    <div className="space-y-2 rounded-xl bg-surface p-3.5">
      <p className="flex justify-between gap-3 text-[13px] text-ink-muted">
        {change === null ? (
          t(`${previous.label} ไม่มีรายการ`, `No expenses in ${previous.label}`)
        ) : (
          <>
            <span>
              {t(
                `${previous.label} ใช้ไป ${formatMoneyFromDecimal(previous.amount, currency)}`,
                `${previous.label} was ${formatMoneyFromDecimal(previous.amount, currency)}`
              )}
            </span>
            <span className="font-semibold tabular-nums text-ink">
              {change > 0 ? "+" : ""}
              {change}%
            </span>
          </>
        )}
      </p>
      <ol className="flex gap-1.5 sm:gap-3">
        {bars.map((bar, index) => (
          <li key={bar.month} className="min-w-0 flex-1 text-center">
            <div className="flex h-28 flex-col justify-end" aria-hidden="true">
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
    </div>
  );
}
