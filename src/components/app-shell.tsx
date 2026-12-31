"use client";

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

const NAV_ITEMS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/expenses", label: "Expenses", icon: ReceiptText },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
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
    <div className="min-h-screen bg-canvas text-ink">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-sm pt-safe">
        {isNavigating && (
          <div className="pointer-events-none absolute top-0 left-0 right-0 h-0.5 overflow-hidden">
            <div className="hk-nav-progress h-full w-1/3 bg-brand" />
          </div>
        )}
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              prefetch={true}
              onClick={() => handleNavClick("/")}
              className="flex items-center gap-2 shrink-0"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-sm font-bold text-white">
                ห
              </span>
              <span className="hidden text-sm font-bold tracking-tight sm:inline">
                หารกัน
              </span>
            </Link>

            {groups.length > 0 && (
              <div className="relative min-w-0">
                <select
                  value={activeGroupId ?? ""}
                  onChange={(e) => setActiveGroupId(e.target.value)}
                  className="appearance-none rounded-xl border border-line bg-surface-muted py-1.5 pl-3 pr-8 text-xs font-semibold text-ink focus:border-brand focus:outline-none truncate max-w-[180px]"
                  aria-label="Active space"
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.defaultCurrency})
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            aria-label="Refresh"
            className="ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          </button>

          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const active = activePath === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={true}
                  onClick={() => handleNavClick(item.href)}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? "bg-brand-soft text-brand"
                      : "text-ink-muted hover:bg-surface-muted hover:text-ink"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <Link
              href="/groups"
              prefetch={true}
              onClick={() => handleNavClick("/groups")}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                activePath === "/groups"
                  ? "bg-brand-soft text-brand"
                  : "text-ink-muted hover:bg-surface-muted hover:text-ink"
              }`}
            >
              Spaces
            </Link>
            <button
              type="button"
              onClick={openAddExpense}
              disabled={!activeGroup}
              className="ml-2 inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-hover active:scale-95 transition disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Add Expense
            </button>
          </nav>

          {/* Mobile Groups Shortcut */}
          <Link
            href="/groups"
            prefetch={true}
            onClick={() => handleNavClick("/groups")}
            className={`flex shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors md:hidden ${
              activePath === "/groups"
                ? "border-brand bg-brand-soft text-brand"
                : "border-line text-ink-muted hover:text-ink"
            }`}
            aria-label="Manage spaces"
          >
            <Users className="h-3.5 w-3.5" />
            Spaces
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-4xl px-4 py-5 pb-28 md:pb-10">{children}</main>

      {/* Mobile Bottom Navigation */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-line bg-surface pb-safe md:hidden"
        aria-label="Mobile navigation"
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
                className={`flex flex-col items-center gap-0.5 py-1 text-[11px] font-medium active:scale-95 transition-transform ${
                  active ? "text-brand" : "text-ink-muted"
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          <div className="flex justify-center">
            <button
              type="button"
              onClick={openAddExpense}
              disabled={!activeGroup}
              aria-label="Add Expense"
              className="flex h-12 w-12 -translate-y-2 items-center justify-center rounded-2xl bg-brand text-white shadow-md hover:bg-brand-hover active:scale-95 transition disabled:opacity-50"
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
                className={`flex flex-col items-center gap-0.5 py-1 text-[11px] font-medium active:scale-95 transition-transform ${
                  active ? "text-brand" : "text-ink-muted"
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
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
