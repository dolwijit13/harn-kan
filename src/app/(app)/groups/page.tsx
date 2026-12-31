"use client";

import { useState } from "react";
import { Check, Settings2 } from "lucide-react";
import { SegmentedControl } from "@/components/segmented-control";
import { useWorkspace } from "@/components/workspace-provider";
import { SpaceSettingsDialog } from "@/components/space-settings-dialog";
import { useLanguage } from "@/components/language-provider";
import { SUPPORTED_CURRENCIES, formatMoneyFromCents } from "@/lib/currencies";
import { errorText } from "@/lib/i18n";
import type { GroupSummaryDTO } from "@/lib/types";

export default function GroupsPage() {
  const { language, t } = useLanguage();
  const { me, groups, activeGroupId, setActiveGroupId, invalidateWorkspace } = useWorkspace();

  const [name, setName] = useState("");
  const [type, setType] = useState<"couple" | "group">("group");
  const [defaultCurrency, setDefaultCurrency] = useState(me?.defaultCurrency ?? "THB");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingGroup, setEditingGroup] = useState<GroupSummaryDTO | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), type, defaultCurrency }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? t("สร้างกลุ่มไม่สำเร็จ", "Couldn't create the group"));
      }
      const created = (await res.json()) as { id: string };
      setName("");
      await invalidateWorkspace();
      setActiveGroupId(created.id);
    } catch (err) {
      setError(errorText(err, language));
    } finally {
      setCreating(false);
    }
  };

  const copyInvite = async (groupId: string, inviteCode: string) => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/invite/${inviteCode}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(groupId);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h1 className="hk-heading">{t("กลุ่มของคุณ", "Your groups")}</h1>
        <ul className="hk-list">
          {groups.map((g) => (
            <li key={g.id} className="!gap-0 !py-0 !pr-1">
              <button
                type="button"
                onClick={() => setActiveGroupId(g.id)}
                aria-pressed={g.id === activeGroupId}
                className="flex min-h-[58px] min-w-0 flex-1 items-center gap-2 py-2 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate font-semibold">{g.name}</span>
                    {g.id === activeGroupId && (
                      <Check
                        className="h-4 w-4 shrink-0 text-brand"
                        aria-label={t("กำลังใช้", "In use")}
                      />
                    )}
                  </span>
                  <span className="block text-[13px] text-ink-muted">
                    {t(
                      `${g.memberCount} คน ใช้ ${g.defaultCurrency}`,
                      `People: ${g.memberCount}, ${g.defaultCurrency}`
                    )}
                  </span>
                </span>
                <span
                  className={`shrink-0 font-semibold tabular-nums ${
                    g.myNetBalanceCents > 0
                      ? "text-brand"
                      : g.myNetBalanceCents < 0
                        ? "text-owe"
                        : "text-ink-muted"
                  }`}
                >
                  {formatMoneyFromCents(g.myNetBalanceCents, g.defaultCurrency, {
                    showSign: true,
                  })}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void copyInvite(g.id, g.inviteCode)}
                className="ml-1 min-h-11 w-[76px] shrink-0 text-center text-sm font-semibold text-brand"
              >
                {copiedId === g.id ? t("คัดลอกแล้ว", "Copied") : t("คัดลอกลิงก์", "Copy link")}
              </button>
              <button
                type="button"
                onClick={() => setEditingGroup(g)}
                className="flex h-11 w-11 shrink-0 items-center justify-center text-ink-muted hover:text-ink"
                aria-label={t(`ตั้งค่า ${g.name}`, `Settings for ${g.name}`)}
              >
                <Settings2 className="h-5 w-5" />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <form onSubmit={handleCreate} className="space-y-2">
        <h2 className="hk-heading">{t("สร้างกลุ่มใหม่", "Create a group")}</h2>
        <div className="space-y-4 rounded-xl bg-surface p-4">
          <div>
            <label htmlFor="group-name" className="hk-label">
              {t("ชื่อกลุ่ม", "Group name")}
            </label>
            <input
              id="group-name"
              type="text"
              placeholder={t("เช่น ทริปญี่ปุ่น, บ้าน", "Japan trip, home...")}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              className="hk-field"
              required
            />
          </div>
          <div>
            <label htmlFor="group-currency" className="hk-label">
              {t("สกุลเงินของกลุ่ม", "Group currency")}
            </label>
            <select
              id="group-currency"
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
          <div>
            <p className="hk-label" aria-hidden="true">
              {t("จำนวนคน", "Group size")}
            </p>
            <SegmentedControl
              label={t("จำนวนคน", "Group size")}
              options={[
                { value: "couple", label: t("สองคน", "Two people") },
                { value: "group", label: t("หลายคน", "More people") },
              ]}
              value={type}
              onChange={setType}
            />
          </div>

          {error && (
            <p className="hk-error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" disabled={creating} className="hk-btn hk-btn-primary w-full">
            {creating ? t("กำลังสร้าง...", "Creating...") : t("สร้างกลุ่ม", "Create group")}
          </button>
        </div>
      </form>

      <SpaceSettingsDialog group={editingGroup} onClose={() => setEditingGroup(null)} />
    </div>
  );
}
