"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { signOut } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, LogOut, Smartphone } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { SUPPORTED_CURRENCIES } from "@/lib/currencies";

export default function SettingsPage() {
  const { me, invalidateWorkspace } = useWorkspace();
  const { theme, setTheme } = useTheme();
  const queryClient = useQueryClient();

  const [name, setName] = useState(me?.name ?? "");
  const [defaultCurrency, setDefaultCurrency] = useState(me?.defaultCurrency ?? "THB");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me) return;
    setName(me.name ?? "");
    setDefaultCurrency(me.defaultCurrency ?? "THB");
  }, [me]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const res = await fetch("/api/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          defaultCurrency,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? "Failed to save settings");
      }
      await invalidateWorkspace();
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    queryClient.clear();
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("harn-kan:active-group-id");
    }
    await signOut({ redirectTo: "/login" });
  };

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold tracking-tight text-ink">Settings</h1>

      {/* Profile & Default Currency */}
      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-2xl border border-line bg-surface p-5"
      >
        <h2 className="text-sm font-semibold text-ink">Profile & Currency</h2>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink-muted">Display name</label>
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
          <label className="mb-1.5 block text-xs font-medium text-ink-muted">
            Default Currency (pre-selected when adding expenses)
          </label>
          <select
            value={defaultCurrency}
            onChange={(e) => setDefaultCurrency(e.target.value)}
            className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm font-medium text-ink focus:border-brand focus:outline-none"
          >
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} ({c.symbol}) — {c.name}
              </option>
            ))}
          </select>
        </div>

        {error && (
          <div className="rounded-xl bg-owe-soft px-3 py-2 text-xs font-medium text-owe">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover transition-colors disabled:opacity-60"
        >
          {saved ? <Check className="h-4 w-4" /> : null}
          {saving ? "Saving..." : saved ? "Saved" : "Save Preferences"}
        </button>
      </form>

      {/* Theme */}
      <section className="space-y-3 rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold text-ink">Appearance</h2>
        <div className="grid grid-cols-3 gap-2">
          {(["light", "dark", "system"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTheme(t)}
              className={`rounded-xl border py-2 text-xs font-semibold capitalize transition-colors ${
                theme === t
                  ? "border-brand bg-brand-soft text-brand"
                  : "border-line text-ink-muted hover:text-ink"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </section>

      {/* PWA Install Guide */}
      <section className="space-y-2.5 rounded-2xl border border-line bg-surface p-5">
        <div className="flex items-center gap-2">
          <Smartphone className="h-4 w-4 text-brand" />
          <h2 className="text-sm font-semibold text-ink">Install as Mobile App (PWA)</h2>
        </div>
        <ul className="space-y-1.5 text-xs text-ink-muted leading-relaxed">
          <li>
            <strong className="text-ink">iOS (Safari):</strong> Tap the{" "}
            <span className="font-medium text-ink">Share</span> button, then choose{" "}
            <span className="font-medium text-ink">Add to Home Screen</span>.
          </li>
          <li>
            <strong className="text-ink">Android (Chrome):</strong> Tap the{" "}
            <span className="font-medium text-ink">⋮ Menu</span>, then choose{" "}
            <span className="font-medium text-ink">Install app</span> or{" "}
            <span className="font-medium text-ink">Add to Home screen</span>.
          </li>
        </ul>
      </section>

      {/* Sign Out */}
      <section className="rounded-2xl border border-line bg-surface p-5">
        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="inline-flex items-center gap-2 rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-owe hover:bg-owe-soft transition-colors"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </section>
    </div>
  );
}
