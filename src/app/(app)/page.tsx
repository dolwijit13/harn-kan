"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Check, Copy, HandCoins, Plus } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { ExpenseList } from "@/components/expense-list";
import { formatMoneyFromCents, formatMoneyFromDecimal } from "@/lib/currencies";
import { centsToDecimal } from "@/lib/money";
import { getCurrentMonthString, formatMonthLabel } from "@/lib/utils";
import type { ExpenseDTO } from "@/lib/types";
import type { MonthlyAnalyticsResult } from "@/lib/analytics";

export default function HomePage() {
  const {
    me,
    activeGroupId,
    activeGroup,
    loadingGroups,
    loadingGroupDetail,
    errorMessage,
    openAddExpense,
    openSettleUp,
    invalidateWorkspace,
  } = useWorkspace();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !activeGroup) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("add") === "1") {
      openAddExpense();
      window.history.replaceState({}, "", "/");
    }
  }, [activeGroup, openAddExpense]);

  const currentMonth = getCurrentMonthString();

  const expensesQuery = useQuery({
    queryKey: ["expenses", activeGroupId, "recent"],
    queryFn: async () => {
      const res = await fetch(`/api/expenses?groupId=${activeGroupId}&limit=6`, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load expenses");
      return res.json() as Promise<{ expenses: ExpenseDTO[] }>;
    },
    enabled: Boolean(activeGroupId),
  });

  const analyticsQuery = useQuery({
    queryKey: ["analytics", activeGroupId, currentMonth, 6],
    queryFn: async () => {
      const res = await fetch(
        `/api/analytics?groupId=${activeGroupId}&month=${currentMonth}&months=6`,
        { cache: "no-store" }
      );
      if (!res.ok) throw new Error("Failed to load summary");
      return res.json() as Promise<MonthlyAnalyticsResult & { currency: string }>;
    },
    enabled: Boolean(activeGroupId),
  });

  const handleCopyInvite = async () => {
    if (!activeGroup || typeof window === "undefined") return;
    const link = `${window.location.origin}/invite/${activeGroup.inviteCode}`;
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (loadingGroups || loadingGroupDetail) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-36 rounded-2xl bg-surface-muted" />
        <div className="h-24 rounded-2xl bg-surface-muted" />
        <div className="h-64 rounded-2xl bg-surface-muted" />
      </div>
    );
  }

  if (!activeGroup) {
    if (errorMessage) {
      return (
        <div className="rounded-2xl border border-line bg-surface p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-ink">Unable to load your space</p>
          <p className="text-xs text-owe">{errorMessage}</p>
          <button
            type="button"
            onClick={() => void invalidateWorkspace()}
            className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover transition-colors"
          >
            Retry
          </button>
        </div>
      );
    }
    return null;
  }

  const baseCurrency = activeGroup.defaultCurrency;
  const myNetCents = activeGroup.myNetBalanceCents;
  const otherMembers = activeGroup.members.filter((m) => m.id !== me?.id);
  const partner = otherMembers[0] ?? null;

  const balanceTone =
    myNetCents > 0 ? "text-brand" : myNetCents < 0 ? "text-owe" : "text-ink";
  const balanceTitle =
    myNetCents > 0
      ? partner && otherMembers.length === 1
        ? `${partner.name ?? "Partner"} owes you`
        : "You are owed"
      : myNetCents < 0
        ? partner && otherMembers.length === 1
          ? `You owe ${partner.name ?? "Partner"}`
          : "You owe"
        : "All settled up";

  const recentExpenses = (expensesQuery.data?.expenses ?? []).slice(0, 6);

  return (
    <div className="space-y-5">
      {/* Net Balance Hero */}
      <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
              {activeGroup.name} · Net Balance
            </p>
            <p className="mt-2 text-sm font-medium text-ink-muted">{balanceTitle}</p>
            <p className={`mt-1 text-3xl sm:text-4xl font-bold tracking-tight tabular-nums ${balanceTone}`}>
              {formatMoneyFromCents(Math.abs(myNetCents), baseCurrency)}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (partner && myNetCents !== 0) {
                  openSettleUp({
                    fromUserId: myNetCents < 0 ? me!.id : partner.id,
                    toUserId: myNetCents < 0 ? partner.id : me!.id,
                    amount: centsToDecimal(Math.abs(myNetCents)),
                  });
                } else {
                  openSettleUp();
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface-muted px-3.5 py-2 text-xs font-semibold text-ink hover:bg-line/60 transition-colors"
            >
              <HandCoins className="h-4 w-4 text-brand" />
              Settle Up
            </button>
            <button
              type="button"
              onClick={openAddExpense}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-hover transition-colors"
            >
              <Plus className="h-4 w-4" />
              Add Expense
            </button>
          </div>
        </div>

        {/* Multi-member pairwise list when > 2 members */}
        {otherMembers.length > 1 && (
          <div className="mt-4 grid gap-2 border-t border-line pt-4 sm:grid-cols-2">
            {otherMembers.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between rounded-xl bg-surface-muted px-3 py-2 text-xs"
              >
                <span className="font-medium text-ink">{m.name ?? m.email}</span>
                <span
                  className={`font-semibold tabular-nums ${
                    m.pairwiseBalanceCents > 0
                      ? "text-brand"
                      : m.pairwiseBalanceCents < 0
                        ? "text-owe"
                        : "text-ink-muted"
                  }`}
                >
                  {m.pairwiseBalanceCents > 0
                    ? `owes ${formatMoneyFromCents(m.pairwiseBalanceCents, baseCurrency)}`
                    : m.pairwiseBalanceCents < 0
                      ? `you owe ${formatMoneyFromCents(Math.abs(m.pairwiseBalanceCents), baseCurrency)}`
                      : "settled"}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Simplified Debts for >2-member groups */}
      {activeGroup.members.length > 2 && activeGroup.simplifiedDebts.length > 0 && (
        <section className="rounded-2xl border border-line bg-surface p-4 space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Simplified Transfers ({activeGroup.simplifiedDebts.length})
          </h2>
          <ul className="space-y-2">
            {activeGroup.simplifiedDebts.map((d) => (
              <li
                key={`${d.fromUserId}-${d.toUserId}`}
                className="flex items-center justify-between gap-3 rounded-xl bg-surface-muted px-3 py-2 text-xs"
              >
                <span className="text-ink min-w-0 truncate">
                  <strong className="font-semibold">{d.fromUserName ?? "Member"}</strong> pays{" "}
                  <strong className="font-semibold">{d.toUserName ?? "Member"}</strong>{" "}
                  <span className="font-semibold tabular-nums text-brand">
                    {formatMoneyFromDecimal(d.amountBase, baseCurrency)}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    openSettleUp({
                      fromUserId: d.fromUserId,
                      toUserId: d.toUserId,
                      amount: d.amountBase,
                    })
                  }
                  className="shrink-0 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-brand-soft hover:text-brand"
                >
                  Settle
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Invite Partner Prompt when solo */}
      {activeGroup.members.length === 1 && (
        <section className="flex flex-col gap-3 rounded-2xl border border-dashed border-brand/40 bg-brand-soft/60 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-ink">Invite your partner</p>
            <p className="text-xs text-ink-muted">
              Share this invite link so they can sign in with Google and split bills here.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyInvite()}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover transition-colors"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied!" : "Copy Invite Link"}
          </button>
        </section>
      )}

      {/* Current Month Snapshot */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-line bg-surface p-4">
          <p className="text-xs text-ink-muted">{formatMonthLabel(currentMonth)} Total</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-ink">
            {analyticsQuery.data
              ? formatMoneyFromDecimal(analyticsQuery.data.totalHouseholdAmount, baseCurrency)
              : "—"}
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-4">
          <p className="text-xs text-ink-muted">My Share</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-brand">
            {analyticsQuery.data
              ? formatMoneyFromDecimal(analyticsQuery.data.myShareAmount, baseCurrency)
              : "—"}
          </p>
        </div>
        <Link
          href="/analytics"
          className="col-span-2 flex items-center justify-between rounded-2xl border border-line bg-surface p-4 hover:bg-surface-muted/60 transition-colors sm:col-span-1"
        >
          <div>
            <p className="text-xs text-ink-muted">Monthly Charts</p>
            <p className="mt-1 text-sm font-semibold text-ink">View Analytics</p>
          </div>
          <ArrowRight className="h-4 w-4 text-brand" />
        </Link>
      </section>

      {/* Recent Expenses */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink">Recent Expenses</h2>
          <Link
            href="/expenses"
            className="text-xs font-medium text-brand hover:underline"
          >
            See all
          </Link>
        </div>

        {expensesQuery.isLoading ? (
          <div className="h-40 animate-pulse rounded-2xl bg-surface-muted" />
        ) : (
          <ExpenseList expenses={recentExpenses} />
        )}
      </section>
    </div>
  );
}
