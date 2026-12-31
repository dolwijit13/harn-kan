"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, LogOut, Trash2 } from "lucide-react";
import { ModalShell } from "./modal-shell";
import { ConfirmDialog } from "./confirm-dialog";
import { useWorkspace } from "./workspace-provider";
import { SUPPORTED_CURRENCIES } from "@/lib/currencies";
import type { GroupDetailDTO, GroupSummaryDTO } from "@/lib/types";

const ACTIVE_GROUP_KEY = "harn-kan:active-group-id";

export function SpaceSettingsDialog({
  group,
  onClose,
}: {
  group: GroupSummaryDTO | null;
  onClose: () => void;
}) {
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
      if (!res.ok) throw new Error("Failed to load members");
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
      setError("กรุณาใส่ชื่อ Space");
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
        throw new Error(body.error ?? "บันทึกไม่สำเร็จ");
      }
      await invalidateWorkspace();
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
    } catch (err) {
      setError(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ");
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
        throw new Error(body.error ?? "ดำเนินการไม่สำเร็จ");
      }

      cleanupActiveSelection();
      setConfirmMode(null);
      onClose();
      await invalidateWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "ดำเนินการไม่สำเร็จ");
      setConfirmMode(null);
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <>
      <ModalShell open={Boolean(group)} onClose={onClose} title="Space Settings">
        <div className="space-y-5">
          {/* General */}
          <form onSubmit={handleSave} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">ชื่อ Space</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-brand focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">สกุลเงินหลัก (Base)</label>
              <select
                value={defaultCurrency}
                onChange={(e) => setDefaultCurrency(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm font-medium text-ink focus:border-brand focus:outline-none"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol}) — {c.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
            >
              {saved ? <Check className="h-4 w-4" /> : null}
              {saving ? "กำลังบันทึก..." : saved ? "บันทึกแล้ว" : "บันทึก"}
            </button>
          </form>

          {/* Members */}
          <div className="space-y-2 border-t border-line pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              สมาชิก ({memberCount})
            </h3>
            {detailQuery.isLoading ? (
              <div className="h-12 animate-pulse rounded-xl bg-surface-muted" />
            ) : (
              <ul className="divide-y divide-line rounded-xl border border-line">
                {members.map((m) => (
                  <li key={m.id} className="flex items-center justify-between px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">
                        {m.name ?? m.email}
                        {m.id === me?.id ? " (คุณ)" : ""}
                      </p>
                      <p className="truncate text-[11px] text-ink-muted">{m.email}</p>
                    </div>
                    {m.role === "owner" && (
                      <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand">
                        Owner
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {error && (
            <div className="rounded-xl bg-owe-soft px-3 py-2 text-xs font-medium text-owe">
              {error}
            </div>
          )}

          {/* Danger Zone */}
          <div className="space-y-2 border-t border-line pt-4">
            {canLeave && (
              <button
                type="button"
                onClick={() => setConfirmMode("leave")}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-line px-4 py-2.5 text-xs font-semibold text-ink hover:bg-surface-muted transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
                ออกจาก Space นี้
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => setConfirmMode("delete")}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-owe/30 bg-owe-soft px-4 py-2.5 text-xs font-semibold text-owe hover:opacity-90 transition-opacity"
              >
                <Trash2 className="h-3.5 w-3.5" />
                ลบ Space นี้ถาวร
              </button>
            )}
          </div>
        </div>
      </ModalShell>

      <ConfirmDialog
        open={confirmMode === "leave"}
        title={`ออกจาก "${group.name}"?`}
        description="คุณจะไม่เห็นรายการใน Space นี้อีก แต่สมาชิกที่เหลือยังใช้งานต่อได้ (หากคุณเป็น Owner ระบบจะโอนสิทธิ์ให้สมาชิกคนถัดไปอัตโนมัติ)"
        confirmLabel="ออก"
        destructive
        loading={actionLoading}
        onConfirm={() => void handleConfirmDanger()}
        onCancel={() => setConfirmMode(null)}
      />

      <ConfirmDialog
        open={confirmMode === "delete"}
        title={`ลบ "${group.name}"?`}
        description="รายการค่าใช้จ่าย สลิป คอมเมนต์ และประวัติการโอนทั้งหมดใน Space นี้จะถูกลบถาวรและไม่สามารถกู้คืนได้"
        confirmLabel="ลบถาวร"
        destructive
        loading={actionLoading}
        onConfirm={() => void handleConfirmDanger()}
        onCancel={() => setConfirmMode(null)}
      />
    </>
  );
}
