"use client";

import { ModalShell } from "./modal-shell";

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "ยืนยัน",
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
      <p className="text-[15px] leading-relaxed text-ink-muted">{description}</p>
      <div className="mt-5 grid grid-cols-2 gap-2 pb-2">
        <button type="button" onClick={onCancel} disabled={loading} className="hk-btn hk-btn-plain">
          ปิด
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={loading}
          className={`hk-btn ${destructive ? "hk-btn-danger" : "hk-btn-primary"}`}
        >
          {loading ? "รอสักครู่" : confirmLabel}
        </button>
      </div>
    </ModalShell>
  );
}
