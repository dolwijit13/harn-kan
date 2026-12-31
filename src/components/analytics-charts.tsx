"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMoneyFromDecimal } from "@/lib/currencies";
import type { CategoryBreakdownItem, MonthlyTrendItem } from "@/lib/analytics";

export function CategoryDonutChart({
  data,
  currency,
  scope,
}: {
  data: CategoryBreakdownItem[];
  currency: string;
  scope: "household" | "mine";
}) {
  const chartData = data
    .map((item) => ({
      ...item,
      value: Number(scope === "mine" ? item.myShareAmount : item.totalAmount),
      displayAmount: scope === "mine" ? item.myShareAmount : item.totalAmount,
      displayPct: scope === "mine" ? item.mySharePercentage : item.percentage,
    }))
    .filter((d) => d.value > 0);

  if (chartData.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-sm text-ink-muted">
        No spending recorded in this month yet.
      </div>
    );
  }

  return (
    <div className="grid gap-6 sm:grid-cols-[220px_1fr] sm:items-center">
      <div className="h-52 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              dataKey="value"
              nameKey="nameTh"
              cx="50%"
              cy="50%"
              innerRadius={56}
              outerRadius={84}
              paddingAngle={2}
              stroke="none"
            >
              {chartData.map((entry) => (
                <Cell key={entry.categoryId} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value: number) =>
                formatMoneyFromDecimal(value.toFixed(2), currency)
              }
              contentStyle={{
                borderRadius: "12px",
                border: "1px solid var(--border-line)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--text-ink)",
                fontSize: "12px",
              }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>

      <ul className="space-y-2.5">
        {chartData.map((item) => (
          <li key={item.categoryId} className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className="h-3 w-3 shrink-0 rounded-full"
                style={{ backgroundColor: item.color }}
              />
              <span className="truncate text-sm text-ink">{item.nameTh}</span>
              <span className="text-xs text-ink-muted tabular-nums">
                {item.displayPct.toFixed(1)}%
              </span>
            </div>
            <span className="shrink-0 text-sm font-semibold tabular-nums text-ink">
              {formatMoneyFromDecimal(item.displayAmount, currency)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function MonthlyTrendBarChart({
  data,
  currency,
}: {
  data: MonthlyTrendItem[];
  currency: string;
}) {
  const chartData = data.map((d) => ({
    month: d.month,
    label: d.label,
    total: Number(d.totalAmount),
    mine: Number(d.myShareAmount),
  }));

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-line)" />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "var(--text-muted)", fontSize: 12 }}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: "var(--text-muted)", fontSize: 11 }}
            tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v))}
          />
          <Tooltip
            formatter={(value: number, name: string) => [
              formatMoneyFromDecimal(value.toFixed(2), currency),
              name === "total" ? "Total Household" : "My Share",
            ]}
            contentStyle={{
              borderRadius: "12px",
              border: "1px solid var(--border-line)",
              backgroundColor: "var(--bg-surface)",
              color: "var(--text-ink)",
              fontSize: "12px",
            }}
          />
          <Bar
            dataKey="total"
            name="total"
            fill="#0F766E"
            radius={[6, 6, 0, 0]}
            maxBarSize={32}
          />
          <Bar
            dataKey="mine"
            name="mine"
            fill="#9C6644"
            radius={[6, 6, 0, 0]}
            maxBarSize={32}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
