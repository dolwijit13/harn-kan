"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pause, Play, Trash2 } from "lucide-react";
import { useWorkspace } from "./workspace-provider";
import { useLanguage } from "./language-provider";
import { guessCategory } from "@/lib/category-guess";
import { SUPPORTED_CURRENCIES, formatMoneyFromDecimal } from "@/lib/currencies";
import { errorText, type LocalizedText } from "@/lib/i18n";
import { centsToDecimal, decimalToCents } from "@/lib/money";
import { formatDisplayDate, getTodayDateString } from "@/lib/utils";
import type { RecurringExpenseDTO } from "@/lib/types";
import type { RecurringFrequency } from "@/db/schema";

const FREQUENCY_LABELS: Record<RecurringFrequency, LocalizedText> = {
  weekly: { th: "ทุกสัปดาห์", en: "Weekly" },
  biweekly: { th: "ทุก 2 สัปดาห์", en: "Every 2 weeks" },
  monthly: { th: "ทุกเดือน", en: "Monthly" },
  yearly: { th: "ทุกปี", en: "Yearly" },
};

export function RecurringPanel() {
  const { language, t } = useLanguage();
  const { me, activeGroupId, activeGroup, invalidateWorkspace } = useWorkspace();
  const queryClient = useQueryClient();

  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(
    me?.defaultCurrency ?? activeGroup?.defaultCurrency ?? "THB"
  );
  const [frequency, setFrequency] = useState<RecurringFrequency>("monthly");
  const [nextRunDate, setNextRunDate] = useState(getTodayDateString());
  // Null means the description decides.
  const [pickedCategoryId, setPickedCategoryId] = useState<string | null>(null);
  const categoryId = useMemo(
    () => pickedCategoryId ?? (activeGroup && guessCategory(description, activeGroup)?.id),
    [pickedCategoryId, description, activeGroup]
  );
  const [submitting, setSubmitting] = useState(false);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const recurringQuery = useQuery({
    queryKey: ["recurring", activeGroupId],
    queryFn: async () => {
      const res = await fetch(`/api/recurring?groupId=${activeGroupId}`, { cache: "no-store" });
      if (!res.ok) throw new Error(t("โหลดบิลประจำไม่สำเร็จ", "Couldn't load the recurring bills"));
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
          categoryId,
          frequency,
          nextRunDate,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? t("เพิ่มบิลไม่สำเร็จ", "Couldn't add the bill"));
      }
      setDescription("");
      setAmount("");
      setPickedCategoryId(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["recurring", activeGroupId] }),
        queryClient.invalidateQueries({ queryKey: ["activity", activeGroupId] }),
      ]);
      setMessage(t("เพิ่มบิลแล้ว", "Bill added"));
    } catch (err) {
      setError(errorText(err, language));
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
      if (!res.ok) throw new Error(t("บันทึกบิลไม่สำเร็จ", "Couldn't record the bills"));
      const data = (await res.json()) as { createdCount: number; skippedCount: number };
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["recurring", activeGroupId] }),
        queryClient.invalidateQueries({ queryKey: ["activity", activeGroupId] }),
        invalidateWorkspace(),
      ]);
      setMessage(
        data.createdCount > 0
          ? t(`บันทึกแล้ว ${data.createdCount} รายการ`, `Recorded: ${data.createdCount}`)
          : t("วันนี้ยังไม่มีบิลถึงกำหนด", "No bills are due today")
      );
    } catch (err) {
      setError(errorText(err, language));
    } finally {
      setRunning(false);
    }
  };

  const items = recurringQuery.data?.recurring ?? [];

  return (
    <div className="space-y-5">
      {message && (
        <p className="rounded-xl bg-brand-soft px-3.5 py-2.5 text-sm text-ink" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="hk-error" role="alert">
          {error}
        </p>
      )}

      {recurringQuery.isLoading ? (
        <div className="h-32 animate-pulse rounded-xl bg-surface-muted" />
      ) : items.length === 0 ? (
        <div className="rounded-xl bg-surface p-6 text-center">
          <p className="text-[15px] font-semibold text-ink">
            {t("ยังไม่มีบิลประจำ", "No recurring bills yet")}
          </p>
          <p className="mt-1 text-sm text-ink-muted">
            {t(
              "เพิ่มค่าเช่าหรือค่าเน็ตไว้ แอปจะบันทึกให้เองเมื่อถึงวัน",
              "Add rent or internet, and the app records it on the day it's due"
            )}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <ul className="hk-list">
            {items.map((item) => (
              <li key={item.id} className="!gap-0 !pr-1">
                <div className="min-w-0 flex-1">
                  <p className={`truncate ${item.isActive ? "" : "text-ink-muted"}`}>
                    {item.description}
                  </p>
                  <p className="text-[13px] text-ink-muted">
                    {item.isActive ? "" : t("หยุดไว้ ", "Paused. ")}
                    {FREQUENCY_LABELS[item.frequency][language]} {t("ถัดไป", "· next")}{" "}
                    {formatDisplayDate(item.nextRunDate, language)}
                  </p>
                </div>
                <span className="mx-1 shrink-0 font-semibold tabular-nums">
                  {formatMoneyFromDecimal(item.originalAmount, item.originalCurrency)}
                </span>
                <button
                  type="button"
                  onClick={() => void handleToggle(item)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center text-ink-muted hover:text-ink"
                  aria-label={`${item.isActive ? t("หยุด", "Pause") : t("เริ่มต่อ", "Resume")} ${item.description}`}
                >
                  {item.isActive ? (
                    <Pause className="h-[18px] w-[18px]" />
                  ) : (
                    <Play className="h-[18px] w-[18px]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(item)}
                  className="flex h-11 w-10 shrink-0 items-center justify-center text-ink-muted hover:text-owe"
                  aria-label={t(`ลบ ${item.description}`, `Delete ${item.description}`)}
                >
                  <Trash2 className="h-[18px] w-[18px]" />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => void handleRunDue()}
            disabled={running}
            className="hk-btn w-full bg-surface text-brand"
          >
            {running
              ? t("กำลังบันทึก...", "Saving...")
              : t("บันทึกบิลที่ถึงกำหนดตอนนี้", "Record bills due now")}
          </button>
        </div>
      )}

      <form onSubmit={handleCreate} className="space-y-2">
        <h2 className="hk-heading">{t("เพิ่มบิลประจำ", "Add a recurring bill")}</h2>
        <div className="space-y-4 rounded-xl bg-surface p-4">
          <div>
            <label htmlFor="bill-name" className="hk-label">
              {t("ชื่อบิล", "Bill name")}
            </label>
            <input
              id="bill-name"
              type="text"
              placeholder={t("เช่น ค่าเช่า, Netflix", "Rent, Netflix...")}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={120}
              className="hk-field"
              required
            />
          </div>

          <div className="grid grid-cols-[104px_1fr] gap-3">
            <div>
              <label htmlFor="bill-currency" className="hk-label">
                {t("สกุลเงิน", "Currency")}
              </label>
              <select
                id="bill-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="hk-field"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="bill-amount" className="hk-label">
                {t("จำนวนเงิน", "Amount")}
              </label>
              <input
                id="bill-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="hk-field tabular-nums"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="bill-frequency" className="hk-label">
                {t("ความถี่", "Repeats")}
              </label>
              <select
                id="bill-frequency"
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}
                className="hk-field"
              >
                {(Object.keys(FREQUENCY_LABELS) as RecurringFrequency[]).map((f) => (
                  <option key={f} value={f}>
                    {FREQUENCY_LABELS[f][language]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="bill-category" className="hk-label">
                {t("หมวดหมู่", "Category")}
              </label>
              <select
                id="bill-category"
                value={categoryId ?? ""}
                onChange={(e) => setPickedCategoryId(e.target.value)}
                className="hk-field"
              >
                {(activeGroup?.categories ?? []).map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {t(cat.nameTh, cat.name)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="bill-date" className="hk-label">
              {t("เริ่มวันที่", "Start date")}
            </label>
            <input
              id="bill-date"
              type="date"
              value={nextRunDate}
              onChange={(e) => setNextRunDate(e.target.value)}
              className="hk-field appearance-none"
              required
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !activeGroup}
            className="hk-btn hk-btn-primary w-full"
          >
            {submitting ? t("กำลังเพิ่ม...", "Adding...") : t("เพิ่มบิล", "Add bill")}
          </button>
        </div>
      </form>
    </div>
  );
}
