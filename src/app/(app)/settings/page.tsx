"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { signOut } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { SegmentedControl } from "@/components/segmented-control";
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

  const [mounted, setMounted] = useState(false);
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

  useEffect(() => setMounted(true), []);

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
        throw new Error(body.error ?? "บันทึกไม่สำเร็จ");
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
      setError(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ");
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
        setPushNote("ปิดแจ้งเตือนแล้ว");
      } else {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setPushNote("ยังไม่ได้อนุญาตแจ้งเตือน เปิดได้ในการตั้งค่าของเครื่อง");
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
          throw new Error(body.error ?? "เปิดแจ้งเตือนไม่สำเร็จ");
        }
        setPushSubscribed(true);
        setPushNote("เปิดแจ้งเตือนบนเครื่องนี้แล้ว");
      }
    } catch (err) {
      setPushNote(err instanceof Error ? err.message : "เปลี่ยนการแจ้งเตือนไม่สำเร็จ");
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
    <div className="space-y-6">
      <form onSubmit={handleSave} className="space-y-2">
        <h1 className="hk-heading">โปรไฟล์</h1>
        <div className="space-y-4 rounded-xl bg-surface p-4">
          <div>
            <label htmlFor="display-name" className="hk-label">
              ชื่อเล่น
            </label>
            <input
              id="display-name"
              type="text"
              placeholder="เช่น บั๊มพ์, เอย"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              className="hk-field"
              required
            />
          </div>
          <div>
            <label htmlFor="default-currency" className="hk-label">
              สกุลเงินที่ใช้ตอนเพิ่มรายการ
            </label>
            <select
              id="default-currency"
              value={defaultCurrency}
              onChange={(e) => setDefaultCurrency(e.target.value)}
              className="hk-field"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} {c.name}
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
            {saving ? "กำลังบันทึก..." : saved ? "บันทึกแล้ว" : "บันทึก"}
          </button>
        </div>
      </form>

      <section className="space-y-2">
        <h2 className="hk-heading">แจ้งเตือน</h2>
        <div className="flex items-center justify-between gap-3 rounded-xl bg-surface p-4">
          <p className="text-[15px] leading-snug" role="status">
            {pushNote ??
              (!pushSupported
                ? "เบราว์เซอร์นี้ยังรับแจ้งเตือนไม่ได้ บน iPhone ให้เพิ่มแอปลงหน้าจอโฮมก่อน"
                : pushConfigured === false
                  ? "เซิร์ฟเวอร์ยังไม่ได้ตั้งค่าแจ้งเตือน"
                  : "แจ้งเมื่อมีคนเพิ่ม แก้ ลบรายการ หรือโอนเงิน")}
          </p>
          {pushSupported && pushConfigured && (
            <button
              type="button"
              onClick={() => void handleTogglePush()}
              disabled={pushBusy}
              className={`hk-btn shrink-0 ${pushSubscribed ? "hk-btn-plain" : "hk-btn-primary"}`}
            >
              {pushBusy ? "รอสักครู่" : pushSubscribed ? "ปิดแจ้งเตือน" : "เปิดแจ้งเตือน"}
            </button>
          )}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="hk-heading">ธีม</h2>
        <SegmentedControl
          label="ธีม"
          options={[
            { value: "light", label: "สว่าง" },
            { value: "dark", label: "มืด" },
            { value: "system", label: "ตามเครื่อง" },
          ]}
          value={mounted ? theme : undefined}
          onChange={setTheme}
        />
      </section>

      <section className="space-y-2">
        <h2 className="hk-heading">เพิ่มลงหน้าจอโฮม</h2>
        <dl className="hk-list">
          <div>
            <dt className="w-20 shrink-0">iPhone</dt>
            <dd className="text-ink-muted">เปิดใน Safari กดแชร์ แล้วเลือก “เพิ่มไปยังหน้าจอโฮม”</dd>
          </div>
          <div>
            <dt className="w-20 shrink-0">Android</dt>
            <dd className="text-ink-muted">เปิดใน Chrome กด ⋮ แล้วเลือก “ติดตั้งแอป”</dd>
          </div>
        </dl>
      </section>

      <button
        type="button"
        onClick={() => void handleSignOut()}
        className="hk-btn w-full bg-surface text-owe"
      >
        ออกจากระบบ
      </button>
    </div>
  );
}
