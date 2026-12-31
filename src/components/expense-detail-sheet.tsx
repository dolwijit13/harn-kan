"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ImagePlus,
  MessageSquare,
  Pencil,
  Send,
  Trash2,
} from "lucide-react";
import { ModalShell } from "./modal-shell";
import { useWorkspace } from "./workspace-provider";
import { formatMoneyFromDecimal } from "@/lib/currencies";
import { compressReceiptImage } from "@/lib/image-compress";
import { formatDisplayDate } from "@/lib/utils";
import type { CommentDTO, ExpenseDTO } from "@/lib/types";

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
  const { activeGroup, invalidateWorkspace } = useWorkspace();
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
        if (!res.ok) throw new Error("Unable to load receipt");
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
      if (!res.ok) throw new Error("Failed to load comments");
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
        throw new Error(body.error ?? "Failed to post comment");
      }
      setCommentBody("");
      await queryClient.invalidateQueries({ queryKey: ["comments", expense.id] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to post comment");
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
        throw new Error(body.error ?? "Failed to upload receipt");
      }
      setHasReceiptLocal(true);
      await invalidateWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload receipt");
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
      if (!res.ok) throw new Error("Failed to remove receipt");
      setHasReceiptLocal(false);
      setReceiptUrl(null);
      await invalidateWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove receipt");
    } finally {
      setReceiptUploading(false);
    }
  };

  return (
    <ModalShell open={Boolean(expense)} onClose={onClose} title={expense.description} wide>
      <div className="space-y-5">
        {/* Header Summary */}
        <div className="flex items-start justify-between gap-3 rounded-xl bg-surface-muted p-4">
          <div>
            <p className="text-xs text-ink-muted">
              {formatDisplayDate(expense.expenseDate)} · {expense.category.nameTh} · {expense.splitType}
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-ink">
              {formatMoneyFromDecimal(expense.baseAmount, expense.baseCurrency)}
            </p>
            {expense.originalCurrency !== expense.baseCurrency && (
              <p className="mt-0.5 text-xs text-ink-muted">
                Original {formatMoneyFromDecimal(expense.originalAmount, expense.originalCurrency)} ·
                FX {Number(expense.exchangeRate).toFixed(4)}
              </p>
            )}
            <p className="mt-1 text-xs text-ink-muted">
              Paid by <span className="font-medium text-ink">{expense.paidByName ?? "Member"}</span>
            </p>
            {expense.note && (
              <p className="mt-2 text-xs text-ink leading-relaxed">{expense.note}</p>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(expense);
              }}
              className="rounded-lg border border-line bg-surface p-2 text-ink-muted hover:text-ink"
              aria-label="Edit expense"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onDelete(expense);
              }}
              className="rounded-lg border border-line bg-surface p-2 text-ink-muted hover:text-owe"
              aria-label="Delete expense"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Split Breakdown */}
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Split Breakdown
          </h3>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {expense.splits.map((s) => (
              <li key={s.userId} className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                <span className="text-ink">{s.userName ?? memberNameMap.get(s.userId) ?? "Member"}</span>
                <span className="font-semibold tabular-nums text-ink">
                  {formatMoneyFromDecimal(s.owedAmountBase, expense.baseCurrency)}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* Itemized Bill Details */}
        {expense.splitType === "itemized" && expense.itemizedData && (
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Itemized Bill
            </h3>
            <ul className="divide-y divide-line rounded-xl border border-line text-xs">
              {expense.itemizedData.items.map((item, idx) => (
                <li key={`${item.name}-${idx}`} className="flex items-center justify-between gap-2 px-3.5 py-2">
                  <div className="min-w-0">
                    <p className="font-medium text-ink truncate">{item.name}</p>
                    <p className="text-ink-muted truncate">
                      {item.assignedUserIds
                        .map((uid) => memberNameMap.get(uid) ?? "Member")
                        .join(", ")}
                    </p>
                  </div>
                  <span className="shrink-0 font-semibold tabular-nums text-ink">
                    {formatMoneyFromDecimal(item.amount, expense.originalCurrency)}
                  </span>
                </li>
              ))}
              <li className="flex items-center justify-between px-3.5 py-2 text-ink-muted">
                <span>Service Charge {expense.itemizedData.serviceChargePct}% · VAT {expense.itemizedData.vatPct}%</span>
                <span>Included</span>
              </li>
            </ul>
          </div>
        )}

        {/* Receipt Attachment */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Receipt
            </h3>
            <div className="flex items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-line bg-surface-muted px-2.5 py-1 text-xs font-medium text-ink hover:bg-line/60">
                <ImagePlus className="h-3.5 w-3.5 text-brand" />
                {receiptUploading
                  ? "Uploading..."
                  : hasReceiptLocal
                    ? "Replace"
                    : "Attach photo"}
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
              {hasReceiptLocal && (
                <button
                  type="button"
                  onClick={() => void handleRemoveReceipt()}
                  disabled={receiptUploading}
                  className="rounded-lg px-2 py-1 text-xs font-medium text-owe hover:bg-owe-soft"
                >
                  Remove
                </button>
              )}
            </div>
          </div>

          {hasReceiptLocal && (
            <div className="overflow-hidden rounded-xl border border-line bg-surface-muted">
              {receiptLoading ? (
                <div className="h-40 animate-pulse" />
              ) : receiptUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={receiptUrl}
                  alt={`Receipt for ${expense.description}`}
                  className="max-h-72 w-full object-contain"
                />
              ) : (
                <p className="p-4 text-center text-xs text-ink-muted">
                  Could not preview receipt image.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Comments */}
        <div className="space-y-2.5">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted">
            <MessageSquare className="h-3.5 w-3.5" />
            Comments
          </h3>

          <div className="max-h-48 space-y-2 overflow-y-auto rounded-xl border border-line p-3">
            {commentsQuery.isLoading ? (
              <p className="text-xs text-ink-muted">Loading comments...</p>
            ) : (commentsQuery.data?.comments ?? []).length === 0 ? (
              <p className="text-xs text-ink-muted">No comments yet. Leave a note below.</p>
            ) : (
              (commentsQuery.data?.comments ?? []).map((c) => (
                <div key={c.id} className="rounded-lg bg-surface-muted px-3 py-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink">{c.userName ?? "Member"}</span>
                    <span className="text-[10px] text-ink-muted">
                      {new Date(c.createdAt).toLocaleString("en-GB", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <p className="mt-1 text-ink leading-relaxed">{c.body}</p>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleAddComment} className="flex gap-2">
            <input
              type="text"
              placeholder="Write a comment..."
              value={commentBody}
              onChange={(e) => setCommentBody(e.target.value)}
              maxLength={500}
              className="flex-1 rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
            />
            <button
              type="submit"
              disabled={commentSubmitting || !commentBody.trim()}
              className="inline-flex items-center justify-center rounded-xl bg-brand px-3.5 py-2 text-white hover:bg-brand-hover disabled:opacity-50"
              aria-label="Send comment"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>

        {error && (
          <div className="rounded-xl bg-owe-soft px-3 py-2 text-xs font-medium text-owe">
            {error}
          </div>
        )}
      </div>
    </ModalShell>
  );
}
