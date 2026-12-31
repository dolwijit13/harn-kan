"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { signOut } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import { Bell, Check, LogOut, Smartphone } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { SUPPORTED_CURRENCIES } from "@/lib/currencies";
import { clearAllPersistedCaches } from "@/lib/query-cache";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function SettingsPage() {
  const { me, invalidateWorkspace } = useWorkspace();
  const { theme, setTheme } = useTheme();
  const queryClient = useQueryClient();

  const [name, setName] = useState(me?.name ?? "");
  const [defaultCurrency, setDefaultCurrency] = useState(me?.defaultCurrency ?? "THB");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [pushSupported, setPushSupported] = useState(false);
  const [pushConfigured, setPushConfigured] = useState<boolean | null>(null);
  const [pushPublicKey, setPushPublicKey] = useState<string | null>(null);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNote, setPushNote] = useState<string | null>(null);

  useEffect(() => {
    if (!me) return;
    setName(me.name ?? "");
    setDefaultCurrency(me.defaultCurrency ?? "THB");
  }, [me]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    setPushSupported(supported);
    if (!supported) return;

    fetch("/api/push/public-key", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean; publicKey?: string | null } | null) => {
        setPushConfigured(Boolean(data?.configured));
        setPushPublicKey(data?.publicKey ?? null);
      })
      .catch(() => setPushConfigured(false));

    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => setPushSubscribed(Boolean(sub)))
      .catch(() => setPushSubscribed(false));
  }, []);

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
      const updated = (await res.json()) as {
        id: string;
        name: string | null;
        email: string;
        image: string | null;
        defaultCurrency: string;
      };
      queryClient.setQueryData(["me"], updated);
      await invalidateWorkspace();
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePush = async () => {
    if (!pushSupported || !pushPublicKey) return;
    setPushBusy(true);
    setPushNote(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();

      if (existing) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: existing.endpoint }),
        });
        await existing.unsubscribe();
        setPushSubscribed(false);
        setPushNote("Push notifications disabled.");
      } else {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setPushNote("Notification permission was denied in browser settings.");
          return;
        }
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(pushPublicKey),
        });
        const res = await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(sub.toJSON()),
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error ?? "Failed to enable push notifications");
        }
        setPushSubscribed(true);
        setPushNote("Push notifications enabled on this device.");
      }
    } catch (err) {
      setPushNote(err instanceof Error ? err.message : "Unable to update notification settings.");
    } finally {
      setPushBusy(false);
    }
  };

  const handleSignOut = async () => {
    queryClient.clear();
    clearAllPersistedCaches();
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
          <label className="mb-1.5 block text-xs font-medium text-ink-muted">
            ชื่อที่แสดง (ชื่อเล่น)
          </label>
          <input
            type="text"
            placeholder="เช่น บั๊มพ์, เอย"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-brand focus:outline-none"
            required
          />
          <p className="mt-1 text-[11px] text-ink-muted">
            ใช้ชื่อเล่นสั้นๆ จะอ่านง่ายกว่าชื่อจาก Google
          </p>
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

      {/* Web Push Notifications */}
      <section className="space-y-3 rounded-2xl border border-line bg-surface p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-brand" />
            <h2 className="text-sm font-semibold text-ink">Push Notifications (PWA)</h2>
          </div>

          {pushSupported && pushConfigured && (
            <button
              type="button"
              onClick={() => void handleTogglePush()}
              disabled={pushBusy}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
                pushSubscribed
                  ? "border border-line bg-surface-muted text-ink hover:bg-owe-soft hover:text-owe"
                  : "bg-brand text-white hover:bg-brand-hover"
              }`}
            >
              {pushBusy ? "Updating..." : pushSubscribed ? "Disable" : "Enable"}
            </button>
          )}
        </div>

        <p className="text-xs text-ink-muted leading-relaxed">
          {!pushSupported
            ? "Web Push is not supported in this browser. On iOS 16.4+, Add to Home Screen first."
            : pushConfigured === false
              ? "Server VAPID keys are not set yet. Add NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY to enable alerts."
              : "Get notified when your partner logs a new expense or settles up."}
        </p>

        {pushNote && (
          <p className="text-xs font-medium text-brand">{pushNote}</p>
        )}
      </section>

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
