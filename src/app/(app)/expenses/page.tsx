"use client";

import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Download, Search } from "lucide-react";
import { MonthPicker } from "@/components/month-picker";
import { SegmentedControl } from "@/components/segmented-control";
import { useWorkspace } from "@/components/workspace-provider";
import { ExpenseList } from "@/components/expense-list";
import { RecurringPanel } from "@/components/recurring-panel";
import { SettlementList } from "@/components/settlement-list";
import { ActivityFeed } from "@/components/activity-feed";
import { useLanguage } from "@/components/language-provider";
import { SUPPORTED_CURRENCIES } from "@/lib/currencies";
import { filterSettlements } from "@/lib/timeline";
import { formatMonthLabel, getCurrentMonthString } from "@/lib/utils";
import type { ExpenseDTO, SettlementDTO } from "@/lib/types";

const TABS = [
  { value: "expenses", label: { th: "รายการ", en: "Expenses" } },
  { value: "recurring", label: { th: "บิลประจำ", en: "Recurring" } },
  { value: "settlements", label: { th: "การโอน", en: "Transfers" } },
  { value: "activity", label: { th: "ประวัติ", en: "History" } },
] as const;

type ExpensesTab = (typeof TABS)[number]["value"];

export default function ExpensesPage() {
  const { language, t } = useLanguage();
  const { me, activeGroupId, activeGroup } = useWorkspace();
  const [tab, setTab] = useState<ExpensesTab>("expenses");
  const [month, setMonth] = useState(getCurrentMonthString());
  const [filterByMonth, setFilterByMonth] = useState(true);
  const [categoryId, setCategoryId] = useState("");
  const [currency, setCurrency] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("tab") === "settlements") setTab("settlements");
  }, []);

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
      if (!res.ok) throw new Error(t("โหลดรายการไม่สำเร็จ", "Couldn't load the expenses"));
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
      if (!res.ok) throw new Error(t("โหลดการโอนไม่สำเร็จ", "Couldn't load the transfers"));
      return res.json() as Promise<{ settlements: SettlementDTO[] }>;
    },
    enabled: Boolean(activeGroupId) && (tab === "expenses" || tab === "settlements"),
  });

  const visibleSettlements = useMemo(
    () =>
      filterSettlements(
        settlementsQuery.data?.settlements ?? [],
        {
          month: filterByMonth ? month : undefined,
          categoryId: categoryId || undefined,
          currency: currency || undefined,
          search: search.trim() || undefined,
          myId: me?.id,
        },
        t
      ),
    [
      settlementsQuery.data?.settlements,
      filterByMonth,
      month,
      categoryId,
      currency,
      search,
      me?.id,
      t,
    ]
  );

  const exportUrl = activeGroupId ? `/api/expenses/export?${buildFilterParams().toString()}` : "#";

  return (
    <div className="space-y-4">
      <header>
        <h1 className="sr-only">{t("รายการ", "Expenses")}</h1>
        <SegmentedControl
          label={t("ประเภท", "Type")}
          options={TABS.map((tab) => ({ ...tab, label: tab.label[language] }))}
          value={tab}
          onChange={setTab}
        />
      </header>

      {tab === "expenses" && (
        <>
          <MonthPicker
            month={month}
            onChange={(next) => {
              setFilterByMonth(true);
              setMonth(next);
            }}
          >
            <button
              type="button"
              onClick={() => setFilterByMonth((v) => !v)}
              className="min-h-11 px-3 text-center text-ink"
            >
              <span className="block text-[17px] font-semibold leading-tight">
                {filterByMonth ? formatMonthLabel(month, language) : t("ทุกเดือน", "All months")}
              </span>
              <span className="block text-xs text-brand">
                {filterByMonth ? t("ดูทุกเดือน", "See all months") : t("ดูทีละเดือน", "See one month")}
              </span>
            </button>
          </MonthPicker>

          <div className="grid grid-cols-[1fr_1fr_44px] gap-2">
            <div className="relative col-span-3">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                type="search"
                placeholder={t("ค้นหาชื่อหรือโน้ต", "Search names or notes")}
                aria-label={t("ค้นหาชื่อหรือโน้ต", "Search names or notes")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="hk-field !bg-surface !pl-10"
              />
            </div>

            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="hk-field !bg-surface"
              aria-label={t("กรองตามหมวดหมู่", "Filter by category")}
            >
              <option value="">{t("ทุกหมวด", "Category")}</option>
              {(activeGroup?.categories ?? []).map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {t(cat.nameTh, cat.name)}
                </option>
              ))}
            </select>

            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="hk-field !bg-surface"
              aria-label={t("กรองตามสกุลเงิน", "Filter by currency")}
            >
              <option value="">{t("ทุกสกุลเงิน", "Currency")}</option>
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code}
                </option>
              ))}
            </select>

            <a
              href={exportUrl}
              download
              className="flex h-11 items-center justify-center rounded-xl bg-surface text-ink"
              aria-label={t("ดาวน์โหลด CSV", "Download CSV")}
              title={t("ดาวน์โหลด CSV", "Download CSV")}
            >
              <Download className="h-5 w-5" />
            </a>
          </div>

          {expensesQuery.isLoading ? (
            <div className="h-64 animate-pulse rounded-xl bg-surface-muted" />
          ) : (
            <ExpenseList
              expenses={expensesQuery.data?.expenses ?? []}
              settlements={visibleSettlements}
              showMonths={!filterByMonth}
              emptyText={
                search.trim() || categoryId || currency
                  ? t("ไม่พบรายการที่ค้นหา", "No expenses match")
                  : filterByMonth
                    ? t("เดือนนี้ยังไม่มีรายการ", "No expenses this month")
                    : undefined
              }
            />
          )}
        </>
      )}

      {tab === "recurring" && <RecurringPanel />}

      {tab === "settlements" &&
        (settlementsQuery.isLoading ? (
          <div className="h-48 animate-pulse rounded-xl bg-surface-muted" />
        ) : (
          <SettlementList settlements={settlementsQuery.data?.settlements ?? []} />
        ))}

      {tab === "activity" && <ActivityFeed />}
    </div>
  );
}
