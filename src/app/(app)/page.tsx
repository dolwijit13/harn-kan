"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Check, Copy } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { ExpenseList } from "@/components/expense-list";
import { useLanguage } from "@/components/language-provider";
import { formatMoneyFromCents, formatMoneyFromDecimal } from "@/lib/currencies";
import { transferLabel } from "@/lib/utils";
import type { ExpenseDTO, SettlementDTO } from "@/lib/types";

export default function HomePage() {
  const { t } = useLanguage();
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

  const expensesQuery = useQuery({
    queryKey: ["expenses", activeGroupId, "recent"],
    queryFn: async () => {
      const res = await fetch(`/api/expenses?groupId=${activeGroupId}&limit=6`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error(t("โหลดรายการไม่สำเร็จ", "Couldn't load the expenses"));
      return res.json() as Promise<{ expenses: ExpenseDTO[] }>;
    },
    enabled: Boolean(activeGroupId),
  });

  const settlementsQuery = useQuery({
    queryKey: ["settlements", activeGroupId],
    queryFn: async () => {
      const res = await fetch(`/api/settlements?groupId=${activeGroupId}`, { cache: "no-store" });
      if (!res.ok) throw new Error(t("โหลดการโอนไม่สำเร็จ", "Couldn't load the transfers"));
      return res.json() as Promise<{ settlements: SettlementDTO[] }>;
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

  if (!activeGroup && (loadingGroups || loadingGroupDetail)) {
    return (
      <div className="animate-pulse space-y-5" aria-busy="true">
        <div className="h-20 w-48 rounded-xl bg-surface-muted" />
        <div className="h-28 rounded-xl bg-surface-muted" />
        <div className="h-64 rounded-xl bg-surface-muted" />
      </div>
    );
  }

  if (!activeGroup) {
    if (errorMessage) {
      return (
        <div className="space-y-3 rounded-xl bg-surface p-6 text-center">
          <p className="text-[15px] font-semibold text-ink">
            {t("เปิดกลุ่มนี้ไม่ได้", "Couldn't open this group")}
          </p>
          <p className="text-sm text-owe">{errorMessage}</p>
          <button
            type="button"
            onClick={() => void invalidateWorkspace()}
            className="hk-btn hk-btn-primary"
          >
            {t("ลองใหม่", "Try again")}
          </button>
        </div>
      );
    }
    return null;
  }

  const baseCurrency = activeGroup.defaultCurrency;
  const myNetCents = activeGroup.myNetBalanceCents;

  return (
    <div className="space-y-5">
      <section className="px-1">
        <h1 className="text-[15px] text-ink-muted">
          {myNetCents > 0
            ? t("คุณได้คืน", "You get back")
            : myNetCents < 0
              ? t("คุณค้าง", "You owe")
              : t("ไม่มียอดค้าง", "All settled")}
        </h1>
        <p
          className={`text-[42px] font-bold leading-tight tracking-tight tabular-nums ${
            myNetCents > 0 ? "text-brand" : myNetCents < 0 ? "text-owe" : "text-ink"
          }`}
        >
          {formatMoneyFromCents(Math.abs(myNetCents), baseCurrency)}
        </p>
      </section>

      {activeGroup.simplifiedDebts.length > 0 && (
        <ul className="hk-list" aria-label={t("ยอดที่ต้องโอน", "Who pays whom")}>
          {activeGroup.simplifiedDebts.map((d) => (
            <li key={`${d.fromUserId}-${d.toUserId}`} className="!py-0">
              <span className="min-w-0 flex-1 break-words">{transferLabel(d, me?.id, t)}</span>
              <span className="shrink-0 font-semibold tabular-nums">
                {formatMoneyFromDecimal(d.amountBase, baseCurrency)}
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
                className="-mr-2 min-h-[50px] shrink-0 px-2 font-semibold text-brand"
              >
                {t("เคลียร์", "Settle")}
              </button>
            </li>
          ))}
        </ul>
      )}

      {activeGroup.members.length === 1 && (
        <section className="space-y-3 rounded-xl bg-surface p-4">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">
              {t("ชวนเพื่อนเข้ากลุ่ม", "Invite someone")}
            </h2>
            <p className="mt-0.5 text-sm text-ink-muted">
              {t("ส่งลิงก์นี้ให้คนที่จะหารด้วยกัน", "Send this link to the people you split with")}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyInvite()}
            className="hk-btn hk-btn-primary w-full"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? t("คัดลอกแล้ว", "Copied") : t("คัดลอกลิงก์ชวน", "Copy invite link")}
          </button>
        </section>
      )}

      {expensesQuery.isLoading ? (
        <div className="h-40 animate-pulse rounded-xl bg-surface-muted" />
      ) : (
        <ExpenseList
          expenses={expensesQuery.data?.expenses ?? []}
          settlements={settlementsQuery.data?.settlements ?? []}
          limit={6}
          showMonths
          action={
            <Link
              href="/expenses"
              prefetch={true}
              className="-my-2 px-1 py-2 text-[15px] font-medium text-brand"
            >
              {t("ดูทั้งหมด", "See all")}
            </Link>
          }
        />
      )}
    </div>
  );
}
