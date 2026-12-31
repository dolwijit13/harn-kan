"use client";

import { ModalShell } from "./modal-shell";

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ModalShell open={open} onClose={onCancel} title={title}>
      <p className="text-sm text-ink-muted leading-relaxed">{description}</p>
      <div className="mt-6 flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={onCancel}
          disabled={loading}
          className="rounded-xl border border-line px-4 py-2 text-sm font-medium text-ink hover:bg-surface-muted transition-colors"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={loading}
          className={`rounded-xl px-4 py-2 text-sm font-semibold text-white transition-colors disabled:opacity-60 ${
            destructive
              ? "bg-owe hover:opacity-90"
              : "bg-brand hover:bg-brand-hover"
          }`}
        >
          {loading ? "Working..." : confirmLabel}
        </button>
      </div>
    </ModalShell>
  );
}
