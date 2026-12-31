"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ModalShell } from "./modal-shell";
import { useWorkspace } from "./workspace-provider";
import { formatMoneyFromDecimal } from "@/lib/currencies";
import { compressReceiptImage } from "@/lib/image-compress";
import { formatDateTime, formatDisplayDate } from "@/lib/utils";
import type { SplitType } from "@/db/schema";
import type { CommentDTO, ExpenseDTO } from "@/lib/types";

const SPLIT_TYPE_LABELS: Record<SplitType, string> = {
  equal: "หารเท่ากัน",
  exact: "ระบุยอด",
  percentage: "เปอร์เซ็นต์",
  shares: "สัดส่วน",
  full_owed: "จ่ายแทนทั้งหมด",
  itemized: "แยกรายการ",
};

export function ExpenseDetailSheet({
  expense,
  onClose,
  onEdit,
  onDelete,
}: {
  expense: ExpenseDTO | null;
  onClose: () => void;
  onEdit: (expense: ExpenseDTO) => void;
  onDelete: (expense: ExpenseDTO) => void;
}) {
  const { me, activeGroup, invalidateWorkspace } = useWorkspace();
  const queryClient = useQueryClient();

  const [commentBody, setCommentBody] = useState("");
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [receiptUploading, setReceiptUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasReceiptLocal, setHasReceiptLocal] = useState(false);

  const memberNameMap = new Map(
    (activeGroup?.members ?? []).map((m) => [m.id, m.name ?? m.email])
  );
  const nameOf = (userId: string, name?: string | null) =>
    userId === me?.id ? "คุณ" : (name ?? memberNameMap.get(userId) ?? "สมาชิก");

  useEffect(() => {
    setHasReceiptLocal(Boolean(expense?.hasReceipt));
    setError(null);
    setCommentBody("");
  }, [expense]);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    if (!expense || !hasReceiptLocal) {
      setReceiptUrl(null);
      return;
    }

    setReceiptLoading(true);
    fetch(`/api/expenses/${expense.id}/receipt`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("เปิดรูปสลิปไม่ได้");
        return res.blob();
      })
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setReceiptUrl(createdUrl);
      })
      .catch(() => {
        if (active) setReceiptUrl(null);
      })
      .finally(() => {
        if (active) setReceiptLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [expense, hasReceiptLocal]);

  const commentsQuery = useQuery({
    queryKey: ["comments", expense?.id],
    queryFn: async () => {
      const res = await fetch(`/api/expenses/${expense!.id}/comments`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("โหลดคอมเมนต์ไม่สำเร็จ");
      return res.json() as Promise<{ comments: CommentDTO[] }>;
    },
    enabled: Boolean(expense),
  });

  if (!expense) return null;

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    setCommentSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/expenses/${expense.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: commentBody.trim() }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? "ส่งคอมเมนต์ไม่สำเร็จ");
      }
      setCommentBody("");
      await queryClient.invalidateQueries({ queryKey: ["comments", expense.id] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "ส่งคอมเมนต์ไม่สำเร็จ");
    } finally {
      setCommentSubmitting(false);
    }
  };

  const handleUploadReceipt = async (file: File | undefined) => {
    if (!file) return;
    setReceiptUploading(true);
    setError(null);
    try {
      const compressed = await compressReceiptImage(file);
      const formData = new FormData();
      formData.append("file", compressed);

      const res = await fetch(`/api/expenses/${expense.id}/receipt`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? "อัปโหลดสลิปไม่สำเร็จ");
      }
      setHasReceiptLocal(true);
      await invalidateWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "อัปโหลดสลิปไม่สำเร็จ");
    } finally {
      setReceiptUploading(false);
    }
  };

  const handleRemoveReceipt = async () => {
    setReceiptUploading(true);
    setError(null);
    try {
      const res = await fetch(`/api/expenses/${expense.id}/receipt`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("ลบสลิปไม่สำเร็จ");
      setHasReceiptLocal(false);
      setReceiptUrl(null);
      await invalidateWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "ลบสลิปไม่สำเร็จ");
    } finally {
      setReceiptUploading(false);
    }
  };

  const isForeign = expense.originalCurrency !== expense.baseCurrency;
  const details: Array<{ label: string; value: string }> = [
    { label: "วันที่", value: formatDisplayDate(expense.expenseDate) },
    { label: "คนจ่าย", value: nameOf(expense.paidBy, expense.paidByName) },
    { label: "หมวดหมู่", value: expense.category.nameTh },
    { label: "วิธีหาร", value: SPLIT_TYPE_LABELS[expense.splitType] },
  ];
  if (isForeign) {
    details.push(
      {
        label: "ยอดเดิม",
        value: formatMoneyFromDecimal(expense.originalAmount, expense.originalCurrency),
      },
      { label: "เรต", value: Number(expense.exchangeRate).toFixed(4) }
    );
  }

  if (expense.note) details.push({ label: "โน้ต", value: expense.note });

  return (
    <ModalShell open={Boolean(expense)} onClose={onClose} title={expense.description} wide>
      <div className="space-y-6 pb-2">
        <section>
          <p className="text-[34px] font-bold leading-tight tracking-tight tabular-nums text-ink">
            {formatMoneyFromDecimal(expense.baseAmount, expense.baseCurrency)}
          </p>
          <dl className="mt-2 divide-y divide-line">
            {details.map((d) => (
              <div key={d.label} className="flex justify-between gap-4 py-2 text-[15px]">
                <dt className="text-ink-muted">{d.label}</dt>
                <dd className="min-w-0 break-words text-right tabular-nums">{d.value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(expense);
              }}
              className="hk-btn hk-btn-plain"
            >
              แก้ไข
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onDelete(expense);
              }}
              className="hk-btn hk-btn-danger"
            >
              ลบ
            </button>
          </div>
        </section>

        <section>
          <h3 className="text-[15px] font-semibold text-ink">ส่วนของแต่ละคน</h3>
          <ul className="mt-1 divide-y divide-line">
            {expense.splits.map((s) => (
              <li key={s.userId} className="flex justify-between gap-3 py-2 text-[15px]">
                <span className="min-w-0 truncate">
                  {nameOf(s.userId, s.userName)}
                </span>
                <span className="font-semibold tabular-nums">
                  {formatMoneyFromDecimal(s.owedAmountBase, expense.baseCurrency)}
                </span>
              </li>
            ))}
          </ul>
        </section>

        {expense.splitType === "itemized" && expense.itemizedData && (
          <section>
            <h3 className="text-[15px] font-semibold text-ink">รายการในบิล</h3>
            <ul className="mt-1 divide-y divide-line text-[15px]">
              {expense.itemizedData.items.map((item, idx) => (
                <li key={`${item.name}-${idx}`} className="flex justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate">{item.name}</p>
                    <p className="truncate text-[13px] text-ink-muted">
                      {item.assignedUserIds
                        .map((uid) => nameOf(uid))
                        .join(", ")}
                    </p>
                  </div>
                  <span className="shrink-0 font-semibold tabular-nums">
                    {formatMoneyFromDecimal(item.amount, expense.originalCurrency)}
                  </span>
                </li>
              ))}
              <li className="flex justify-between gap-3 py-2 text-ink-muted">
                <span>เซอร์วิสชาร์จ</span>
                <span className="tabular-nums">{expense.itemizedData.serviceChargePct}%</span>
              </li>
              <li className="flex justify-between gap-3 py-2 text-ink-muted">
                <span>VAT</span>
                <span className="tabular-nums">{expense.itemizedData.vatPct}%</span>
              </li>
            </ul>
          </section>
        )}

        <section>
          <div className="flex items-center justify-between">
            <h3 className="text-[15px] font-semibold text-ink">สลิป</h3>
            <div className="-mr-2 flex items-center">
              {hasReceiptLocal && (
                <button
                  type="button"
                  onClick={() => void handleRemoveReceipt()}
                  disabled={receiptUploading}
                  className="min-h-11 px-2 text-[15px] font-semibold text-owe"
                >
                  ลบสลิป
                </button>
              )}
              <label className="flex min-h-11 cursor-pointer items-center px-2 text-[15px] font-semibold text-brand focus-within:underline">
                {receiptUploading ? "กำลังอัปโหลด..." : hasReceiptLocal ? "เปลี่ยน" : "แนบรูป"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={receiptUploading}
                  onChange={(e) => {
                    void handleUploadReceipt(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          </div>

          {hasReceiptLocal && (
            <div className="overflow-hidden rounded-xl bg-surface-muted">
              {receiptLoading ? (
                <div className="h-40 animate-pulse" />
              ) : receiptUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={receiptUrl}
                  alt={`สลิปของ ${expense.description}`}
                  className="max-h-72 w-full object-contain"
                />
              ) : (
                <p className="p-4 text-center text-sm text-ink-muted">เปิดรูปสลิปไม่ได้</p>
              )}
            </div>
          )}
        </section>

        <section>
          <h3 className="text-[15px] font-semibold text-ink">คอมเมนต์</h3>
          {commentsQuery.isLoading ? (
            <p className="py-2 text-sm text-ink-muted">กำลังโหลด...</p>
          ) : (
            <ul className="divide-y divide-line">
              {(commentsQuery.data?.comments ?? []).map((c) => (
                <li key={c.id} className="py-2.5 text-[15px]">
                  <div className="flex justify-between gap-3">
                    <span className="min-w-0 truncate font-semibold">{nameOf(c.userId, c.userName)}</span>
                    <span className="shrink-0 text-[13px] text-ink-muted">
                      {formatDateTime(c.createdAt)}
                    </span>
                  </div>
                  <p className="mt-0.5 break-words leading-relaxed">{c.body}</p>
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={handleAddComment} className="mt-2 flex gap-2">
            <input
              type="text"
              placeholder="เขียนคอมเมนต์"
              aria-label="เขียนคอมเมนต์"
              value={commentBody}
              onChange={(e) => setCommentBody(e.target.value)}
              maxLength={500}
              className="hk-field"
            />
            <button
              type="submit"
              disabled={commentSubmitting || !commentBody.trim()}
              className="hk-btn hk-btn-primary shrink-0"
            >
              ส่ง
            </button>
          </form>
        </section>

        {error && (
          <p className="hk-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </ModalShell>
  );
}
