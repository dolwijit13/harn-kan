"use client";

import { ModalShell } from "./modal-shell";
import { useLanguage } from "./language-provider";

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useLanguage();
  return (
    <ModalShell open={open} onClose={onCancel} title={title}>
      <p className="text-[15px] leading-relaxed text-ink-muted">{description}</p>
      <div className="mt-5 grid grid-cols-2 gap-2 pb-2">
        <button type="button" onClick={onCancel} disabled={loading} className="hk-btn hk-btn-plain">
          {t("ปิด", "Close")}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={loading}
          className={`hk-btn ${destructive ? "hk-btn-danger" : "hk-btn-primary"}`}
        >
          {loading ? t("รอสักครู่", "One moment") : confirmLabel}
        </button>
      </div>
    </ModalShell>
  );
}
