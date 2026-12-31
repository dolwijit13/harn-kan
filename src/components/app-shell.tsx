"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  ChevronDown,
  Home,
  Plus,
  ReceiptText,
  RefreshCw,
  Settings,
  Users,
} from "lucide-react";
import { useWorkspace } from "./workspace-provider";
import { ExpenseSheet } from "./expense-sheet";
import { SettleUpDialog } from "./settle-up-dialog";
import { useLanguage } from "./language-provider";

const NAV_ITEMS = [
  { href: "/", label: { th: "หน้าแรก", en: "Home" }, icon: Home },
  { href: "/expenses", label: { th: "รายการ", en: "Expenses" }, icon: ReceiptText },
  { href: "/analytics", label: { th: "สรุป", en: "Summary" }, icon: BarChart3 },
  { href: "/settings", label: { th: "ตั้งค่า", en: "Settings" }, icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { language, t } = useLanguage();
  const pathname = usePathname();
  const { groups, activeGroupId, activeGroup, setActiveGroupId, openAddExpense } = useWorkspace();
  const queryClient = useQueryClient();
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    await queryClient.invalidateQueries();
    setRefreshing(false);
  };

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  const activePath = pendingHref ?? pathname;
  const isNavigating = Boolean(pendingHref && pendingHref !== pathname);
  const handleNavClick = (href: string) => {
    setPendingHref(href === pathname ? null : href);
  };

  return (
    <div className="bg-canvas text-ink">
      <header className="sticky top-0 z-30 bg-canvas pt-safe">
        {isNavigating && (
          <div className="pointer-events-none absolute top-0 left-0 right-0 h-0.5 overflow-hidden">
            <div className="hk-nav-progress h-full w-1/3 bg-brand" />
          </div>
        )}
        <div className="mx-auto flex h-14 max-w-4xl items-center px-4">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href="/"
              prefetch={true}
              onClick={() => handleNavClick("/")}
              className="flex items-center gap-2 shrink-0"
            >
              <Image
                src="/icons/icon-192.png"
                alt=""
                width={32}
                height={32}
                className="rounded-lg"
              />
              <span className="hidden text-sm font-bold tracking-tight sm:inline">
                {t("หารกัน", "Harn Kan")}
              </span>
            </Link>

            {groups.length > 0 && (
              <div className="relative min-w-0">
                <select
                  value={activeGroupId ?? ""}
                  onChange={(e) => setActiveGroupId(e.target.value)}
                  className="appearance-none h-11 max-w-[180px] truncate rounded-xl bg-transparent pl-1 pr-7 text-base font-semibold text-ink [field-sizing:content] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  aria-label={t("เลือกกลุ่ม", "Pick a group")}
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 h-4 w-4 -translate-y-1/2" />
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            aria-label={t("รีเฟรช", "Refresh")}
            className="ml-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink hover:bg-surface-muted"
          >
            <RefreshCw className={`h-5 w-5 ${refreshing ? "animate-spin" : ""}`} />
          </button>

          <nav className="hidden items-center gap-1 md:flex" aria-label={t("เมนูหลัก", "Main menu")}>
            {NAV_ITEMS.map((item) => {
              const active = activePath === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={true}
                  onClick={() => handleNavClick(item.href)}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    active ? "font-semibold text-brand" : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {item.label[language]}
                </Link>
              );
            })}
            <Link
              href="/groups"
              prefetch={true}
              onClick={() => handleNavClick("/groups")}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                activePath === "/groups"
                  ? "font-semibold text-brand"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              {t("กลุ่ม", "Groups")}
            </Link>
            <button
              type="button"
              onClick={openAddExpense}
              disabled={!activeGroup}
              className="hk-btn hk-btn-primary ml-2"
            >
              <Plus className="h-4 w-4" />
              {t("เพิ่มรายการ", "Add expense")}
            </button>
          </nav>

          <Link
            href="/groups"
            prefetch={true}
            onClick={() => handleNavClick("/groups")}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl md:hidden ${
              activePath === "/groups" ? "text-brand" : "text-ink"
            }`}
            aria-label={t("จัดการกลุ่ม", "Manage groups")}
          >
            <Users className="h-5 w-5" />
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 pb-28 pt-2 md:pb-10">{children}</main>

      <nav
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-line bg-canvas pb-safe md:hidden"
        aria-label={t("เมนูหลัก", "Main menu")}
      >
        <div className="mx-auto grid max-w-md grid-cols-5 items-center px-2 pt-2">
          {NAV_ITEMS.slice(0, 2).map((item) => {
            const Icon = item.icon;
            const active = activePath === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                onClick={() => handleNavClick(item.href)}
                className={`flex flex-col items-center gap-0.5 py-1 text-[11px] font-medium ${
                  active ? "text-brand" : "text-ink-muted"
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label[language]}</span>
              </Link>
            );
          })}

          <div className="flex justify-center">
            <button
              type="button"
              onClick={openAddExpense}
              disabled={!activeGroup}
              aria-label={t("เพิ่มรายการ", "Add expense")}
              className="flex h-[50px] w-[50px] items-center justify-center rounded-full bg-brand text-on-brand hover:bg-brand-hover disabled:opacity-50"
            >
              <Plus className="h-6 w-6" />
            </button>
          </div>

          {NAV_ITEMS.slice(2).map((item) => {
            const Icon = item.icon;
            const active = activePath === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                onClick={() => handleNavClick(item.href)}
                className={`flex flex-col items-center gap-0.5 py-1 text-[11px] font-medium ${
                  active ? "text-brand" : "text-ink-muted"
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label[language]}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      <ExpenseSheet />
      <SettleUpDialog />
    </div>
  );
}
