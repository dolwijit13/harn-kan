"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pause, Play, Plus, RefreshCw, Repeat, Trash2 } from "lucide-react";
import { useWorkspace } from "./workspace-provider";
import { SUPPORTED_CURRENCIES, formatMoneyFromDecimal } from "@/lib/currencies";
import { centsToDecimal, decimalToCents } from "@/lib/money";
import { formatDisplayDate, getTodayDateString } from "@/lib/utils";
import type { RecurringExpenseDTO } from "@/lib/types";
import type { RecurringFrequency } from "@/db/schema";

const FREQUENCY_LABELS: Record<RecurringFrequency, string> = {
  weekly: "Weekly",
  biweekly: "Every 2 weeks",
  monthly: "Monthly",
  yearly: "Yearly",
};

export function RecurringPanel() {
  const { me, activeGroupId, activeGroup, invalidateWorkspace } = useWorkspace();
  const queryClient = useQueryClient();

  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(me?.defaultCurrency ?? activeGroup?.defaultCurrency ?? "THB");
  const [frequency, setFrequency] = useState<RecurringFrequency>("monthly");
  const [nextRunDate, setNextRunDate] = useState(getTodayDateString());
  const [categoryId, setCategoryId] = useState(activeGroup?.categories[0]?.id ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const recurringQuery = useQuery({
    queryKey: ["recurring", activeGroupId],
    queryFn: async () => {
      const res = await fetch(`/api/recurring?groupId=${activeGroupId}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load recurring bills");
      return res.json() as Promise<{ recurring: RecurringExpenseDTO[] }>;
    },
    enabled: Boolean(activeGroupId),
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !me) return;
    setSubmitting(true);
    setError(null);
    setMessage(null);

    try {
      const res = await fetch("/api/recurring", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupId: activeGroup.id,
          description: description.trim(),
          originalAmount: centsToDecimal(decimalToCents(amount)),
          originalCurrency: currency,
          paidBy: me.id,
          splitType: "equal",
          participants: activeGroup.members.map((m) => ({ userId: m.id })),
          categoryId: categoryId || activeGroup.categories[0]?.id,
          frequency,
          nextRunDate,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? "Failed to create recurring bill");
      }
      setDescription("");
      setAmount("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["recurring", activeGroupId] }),
        queryClient.invalidateQueries({ queryKey: ["activity", activeGroupId] }),
      ]);
      setMessage("Recurring bill scheduled.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create recurring bill");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggle = async (item: RecurringExpenseDTO) => {
    const res = await fetch(`/api/recurring/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !item.isActive }),
    });
    if (res.ok) {
      await queryClient.invalidateQueries({ queryKey: ["recurring", activeGroupId] });
    }
  };

  const handleDelete = async (item: RecurringExpenseDTO) => {
    const res = await fetch(`/api/recurring/${item.id}`, { method: "DELETE" });
    if (res.ok) {
      await queryClient.invalidateQueries({ queryKey: ["recurring", activeGroupId] });
    }
  };

  const handleRunDue = async () => {
    if (!activeGroupId) return;
    setRunning(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/recurring/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupId: activeGroupId }),
      });
      if (!res.ok) throw new Error("Failed to run due recurring bills");
      const data = (await res.json()) as { createdCount: number; skippedCount: number };
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["recurring", activeGroupId] }),
        queryClient.invalidateQueries({ queryKey: ["activity", activeGroupId] }),
        invalidateWorkspace(),
      ]);
      setMessage(
        data.createdCount > 0
          ? `Created ${data.createdCount} bill(s) from schedule.`
          : "No recurring bills are due today."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run recurring bills");
    } finally {
      setRunning(false);
    }
  };

  const items = recurringQuery.data?.recurring ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-ink-muted">
          Auto-logged daily via scheduled job, or tap Run Due Now.
        </p>
        <button
          type="button"
          onClick={() => void handleRunDue()}
          disabled={running}
          className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-brand ${running ? "animate-spin" : ""}`} />
          Run Due Now
        </button>
      </div>

      {message && (
        <div className="rounded-xl bg-brand-soft px-3.5 py-2 text-xs font-medium text-brand">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-owe-soft px-3.5 py-2 text-xs font-medium text-owe">
          {error}
        </div>
      )}

      {recurringQuery.isLoading ? (
        <div className="h-32 animate-pulse rounded-2xl bg-surface-muted" />
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface p-6 text-center">
          <Repeat className="mx-auto h-5 w-5 text-ink-muted" />
          <p className="mt-2 text-sm font-medium text-ink">No recurring bills yet</p>
          <p className="mt-0.5 text-xs text-ink-muted">
            Schedule rent, Netflix, internet, or shared subscriptions below.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {items.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-3 px-4 py-3.5">
              <div className="min-w-0">
                <p className={`truncate text-sm font-semibold ${item.isActive ? "text-ink" : "text-ink-muted line-through"}`}>
                  {item.description}
                </p>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {FREQUENCY_LABELS[item.frequency]} · Next {formatDisplayDate(item.nextRunDate)} ·{" "}
                  {item.isActive ? "Active" : "Paused"}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="mr-1 text-sm font-semibold tabular-nums text-ink">
                  {formatMoneyFromDecimal(item.originalAmount, item.originalCurrency)}
                </span>
                <button
                  type="button"
                  onClick={() => void handleToggle(item)}
                  className="rounded-lg border border-line p-1.5 text-ink-muted hover:text-ink"
                  aria-label={item.isActive ? "Pause recurring bill" : "Resume recurring bill"}
                >
                  {item.isActive ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(item)}
                  className="rounded-lg border border-line p-1.5 text-ink-muted hover:text-owe"
                  aria-label={`Delete ${item.description}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Add Recurring Form */}
      <form
        onSubmit={handleCreate}
        className="space-y-3 rounded-2xl border border-line bg-surface p-4"
      >
        <h3 className="text-sm font-semibold text-ink">Add Recurring Bill</h3>

        <div className="grid gap-2.5 sm:grid-cols-3">
          <input
            type="text"
            placeholder="Rent, Netflix, Wi-Fi..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={120}
            className="sm:col-span-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
            required
          />
          <div className="flex gap-1.5">
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-20 rounded-xl border border-line bg-surface-muted px-2 py-2 text-xs font-semibold text-ink"
              aria-label="Currency"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code}
                </option>
              ))}
            </select>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="flex-1 min-w-0 rounded-xl border border-line bg-surface px-3 py-2 text-sm tabular-nums text-ink focus:border-brand focus:outline-none"
              required
            />
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-3">
          <select
            value={frequency}
            onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}
            className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink"
            aria-label="Frequency"
          >
            {(Object.keys(FREQUENCY_LABELS) as RecurringFrequency[]).map((f) => (
              <option key={f} value={f}>
                {FREQUENCY_LABELS[f]}
              </option>
            ))}
          </select>

          <select
            value={categoryId || activeGroup?.categories[0]?.id || ""}
            onChange={(e) => setCategoryId(e.target.value)}
            className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink"
            aria-label="Category"
          >
            {(activeGroup?.categories ?? []).map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.nameTh} ({cat.name})
              </option>
            ))}
          </select>

          <input
            type="date"
            value={nextRunDate}
            onChange={(e) => setNextRunDate(e.target.value)}
            className="rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink"
            aria-label="Next run date"
            required
          />
        </div>

        <button
          type="submit"
          disabled={submitting || !activeGroup}
          className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
        >
          <Plus className="h-3.5 w-3.5" />
          {submitting ? "Scheduling..." : "Schedule Bill"}
        </button>
      </form>
    </div>
  );
}
