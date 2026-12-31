"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { ModalShell } from "./modal-shell";
import { ConfirmDialog } from "./confirm-dialog";
import { useWorkspace } from "./workspace-provider";
import { useLanguage } from "./language-provider";
import { SUPPORTED_CURRENCIES } from "@/lib/currencies";
import { errorText } from "@/lib/i18n";
import type { GroupDetailDTO, GroupSummaryDTO } from "@/lib/types";

const ACTIVE_GROUP_KEY = "harn-kan:active-group-id";

export function SpaceSettingsDialog({
  group,
  onClose,
}: {
  group: GroupSummaryDTO | null;
  onClose: () => void;
}) {
  const { language, t } = useLanguage();
  const { me, invalidateWorkspace } = useWorkspace();
  const [name, setName] = useState("");
  const [defaultCurrency, setDefaultCurrency] = useState("THB");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmMode, setConfirmMode] = useState<"leave" | "delete" | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  useEffect(() => {
    if (!group) return;
    setName(group.name);
    setDefaultCurrency(group.defaultCurrency);
    setError(null);
    setSaved(false);
    setConfirmMode(null);
  }, [group]);

  const detailQuery = useQuery({
    queryKey: ["group", group?.id],
    queryFn: async () => {
      const res = await fetch(`/api/groups/${group!.id}`, { cache: "no-store" });
      if (!res.ok) throw new Error(t("โหลดสมาชิกไม่สำเร็จ", "Couldn't load the members"));
      return res.json() as Promise<GroupDetailDTO>;
    },
    enabled: Boolean(group),
  });

  if (!group) return null;

  const members = detailQuery.data?.members ?? [];
  const memberCount = members.length || group.memberCount;
  const canLeave = memberCount > 1;
  const canDelete = group.role === "owner" || memberCount === 1;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError(t("กรุณาใส่ชื่อกลุ่ม", "Enter a group name"));
      return;
    }
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const res = await fetch(`/api/groups/${group.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          defaultCurrency,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? t("บันทึกไม่สำเร็จ", "Couldn't save"));
      }
      await invalidateWorkspace();
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
    } catch (err) {
      setError(errorText(err, language));
    } finally {
      setSaving(false);
    }
  };

  const cleanupActiveSelection = () => {
    if (typeof window !== "undefined") {
      const current = window.localStorage.getItem(ACTIVE_GROUP_KEY);
      if (current === group.id) {
        window.localStorage.removeItem(ACTIVE_GROUP_KEY);
      }
    }
  };

  const handleConfirmDanger = async () => {
    if (!confirmMode) return;
    setActionLoading(true);
    setError(null);
    try {
      const res =
        confirmMode === "leave"
          ? await fetch(`/api/groups/${group.id}/leave`, { method: "POST" })
          : await fetch(`/api/groups/${group.id}`, { method: "DELETE" });

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? t("ดำเนินการไม่สำเร็จ", "That didn't work. Try again"));
      }

      cleanupActiveSelection();
      setConfirmMode(null);
      onClose();
      await invalidateWorkspace();
    } catch (err) {
      setError(errorText(err, language));
      setConfirmMode(null);
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <>
      <ModalShell open={Boolean(group)} onClose={onClose} title={t("ตั้งค่ากลุ่ม", "Group settings")}>
        <div className="space-y-6 pb-2">
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label htmlFor="space-name" className="hk-label">
                {t("ชื่อกลุ่ม", "Group name")}
              </label>
              <input
                id="space-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                className="hk-field"
                required
              />
            </div>
            <div>
              <label htmlFor="space-currency" className="hk-label">
                {t("สกุลเงินของกลุ่ม", "Group currency")}
              </label>
              <select
                id="space-currency"
                value={defaultCurrency}
                onChange={(e) => setDefaultCurrency(e.target.value)}
                className="hk-field"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} {c.name[language]}
                  </option>
                ))}
              </select>
            </div>

            {error && (
              <p className="hk-error" role="alert">
                {error}
              </p>
            )}

            <button type="submit" disabled={saving} className="hk-btn hk-btn-primary w-full">
              {saved && <Check className="h-4 w-4" />}
              {saving
                ? t("กำลังบันทึก...", "Saving...")
                : saved
                  ? t("บันทึกแล้ว", "Saved")
                  : t("บันทึก", "Save")}
            </button>
          </form>

          <section>
            <h3 className="text-[15px] font-semibold text-ink">
              {t(`สมาชิก ${memberCount} คน`, `Members (${memberCount})`)}
            </h3>
            {detailQuery.isLoading ? (
              <div className="mt-2 h-12 animate-pulse rounded-xl bg-surface-muted" />
            ) : (
              <ul className="divide-y divide-line">
                {members.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-[15px]">
                        {m.name ?? m.email}
                        {m.id === me?.id ? t(" (คุณ)", " (you)") : ""}
                      </p>
                      <p className="truncate text-[13px] text-ink-muted">{m.email}</p>
                    </div>
                    {m.role === "owner" && (
                      <span className="shrink-0 text-[13px] text-ink-muted">
                        {t("เจ้าของ", "Owner")}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="space-y-2">
            {canLeave && (
              <button
                type="button"
                onClick={() => setConfirmMode("leave")}
                className="hk-btn hk-btn-plain w-full"
              >
                {t("ออกจากกลุ่ม", "Leave group")}
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => setConfirmMode("delete")}
                className="hk-btn hk-btn-danger w-full"
              >
                {t("ลบกลุ่มถาวร", "Delete group forever")}
              </button>
            )}
          </div>
        </div>
      </ModalShell>

      <ConfirmDialog
        open={confirmMode === "leave"}
        title={t(`ออกจาก "${group.name}"?`, `Leave "${group.name}"?`)}
        description={t(
          "คุณจะไม่เห็นรายการในกลุ่มนี้อีก แต่คนอื่นยังใช้ต่อได้ ถ้าคุณเป็นเจ้าของ กลุ่มจะโอนให้สมาชิกคนถัดไป",
          "You won't see this group's expenses anymore, but the others can keep using it. If you're the owner, the next member becomes the owner."
        )}
        confirmLabel={t("ออกจากกลุ่ม", "Leave group")}
        destructive
        loading={actionLoading}
        onConfirm={() => void handleConfirmDanger()}
        onCancel={() => setConfirmMode(null)}
      />

      <ConfirmDialog
        open={confirmMode === "delete"}
        title={t(`ลบ "${group.name}"?`, `Delete "${group.name}"?`)}
        description={t(
          "รายการ สลิป คอมเมนต์ และการโอนทั้งหมดในกลุ่มนี้จะหายไป และกู้คืนไม่ได้",
          "All expenses, receipts, comments and transfers in this group will be gone, and you can't get them back."
        )}
        confirmLabel={t("ลบถาวร", "Delete forever")}
        destructive
        loading={actionLoading}
        onConfirm={() => void handleConfirmDanger()}
        onCancel={() => setConfirmMode(null)}
      />
    </>
  );
}
