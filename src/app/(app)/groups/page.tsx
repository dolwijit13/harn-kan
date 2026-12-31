"use client";

import { useState } from "react";
import { Check, Copy, Plus, Settings2, Users } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { SpaceSettingsDialog } from "@/components/space-settings-dialog";
import { SUPPORTED_CURRENCIES, formatMoneyFromCents } from "@/lib/currencies";
import type { GroupSummaryDTO } from "@/lib/types";

export default function GroupsPage() {
  const {
    me,
    groups,
    activeGroupId,
    setActiveGroupId,
    invalidateWorkspace,
  } = useWorkspace();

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
        throw new Error(body.error ?? "Failed to create space");
      }
      const created = (await res.json()) as { id: string };
      setName("");
      await invalidateWorkspace();
      setActiveGroupId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create space");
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
    <div className="space-y-5">
      <h1 className="text-xl font-bold tracking-tight text-ink">Spaces & Groups</h1>

      <ul className="space-y-3">
        {groups.map((g) => {
          const isActive = g.id === activeGroupId;
          return (
            <li
              key={g.id}
              className={`rounded-2xl border bg-surface p-4 transition-colors ${
                isActive ? "border-brand" : "border-line"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setActiveGroupId(g.id)}
                  className="text-left min-w-0 flex-1"
                >
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-ink">{g.name}</span>
                    {isActive && (
                      <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
                    <Users className="h-3.5 w-3.5" />
                    {g.memberCount} {g.memberCount === 1 ? "member" : "members"} · Base{" "}
                    {g.defaultCurrency}
                  </p>
                </button>

                <div className="flex items-center gap-2">
                  <span
                    className={`mr-1 text-sm font-semibold tabular-nums ${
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

                  <button
                    type="button"
                    onClick={() => void copyInvite(g.id, g.inviteCode)}
                    className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface-muted px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-line/60 transition-colors"
                  >
                    {copiedId === g.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-brand" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Invite
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditingGroup(g)}
                    className="inline-flex items-center justify-center rounded-xl border border-line bg-surface-muted p-1.5 text-ink-muted hover:text-ink hover:bg-line/60 transition-colors"
                    aria-label={`Settings for ${g.name}`}
                  >
                    <Settings2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {/* Create New Space */}
      <form
        onSubmit={handleCreate}
        className="space-y-4 rounded-2xl border border-line bg-surface p-5"
      >
        <h2 className="text-sm font-semibold text-ink">Create New Space / Trip</h2>

        <div className="grid gap-3 sm:grid-cols-3">
          <input
            type="text"
            placeholder="Japan Trip 2027, House Bills..."
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            className="sm:col-span-2 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-brand focus:outline-none"
            required
          />

          <select
            value={defaultCurrency}
            onChange={(e) => setDefaultCurrency(e.target.value)}
            className="rounded-xl border border-line bg-surface px-3 py-2.5 text-sm font-medium text-ink focus:border-brand focus:outline-none"
            aria-label="Base currency"
          >
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                Base: {c.code}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setType("couple")}
            className={`rounded-xl border px-3 py-1.5 text-xs font-medium ${
              type === "couple"
                ? "border-brand bg-brand-soft text-brand"
                : "border-line text-ink-muted"
            }`}
          >
            Couple (1-on-1)
          </button>
          <button
            type="button"
            onClick={() => setType("group")}
            className={`rounded-xl border px-3 py-1.5 text-xs font-medium ${
              type === "group"
                ? "border-brand bg-brand-soft text-brand"
                : "border-line text-ink-muted"
            }`}
          >
            Group / Trip
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-owe-soft px-3 py-2 text-xs font-medium text-owe">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover transition-colors disabled:opacity-60"
        >
          <Plus className="h-4 w-4" />
          {creating ? "Creating..." : "Create Space"}
        </button>
      </form>

      <SpaceSettingsDialog
        group={editingGroup}
        onClose={() => setEditingGroup(null)}
      />
    </div>
  );
}
