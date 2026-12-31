"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { signOut } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { SegmentedControl } from "@/components/segmented-control";
import { useWorkspace } from "@/components/workspace-provider";
import { useLanguage } from "@/components/language-provider";
import { SUPPORTED_CURRENCIES } from "@/lib/currencies";
import { errorText, LocalizedError, type Language } from "@/lib/i18n";
import { clearAllPersistedCaches } from "@/lib/query-cache";
import { saveLanguage } from "./actions";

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

/** Sends the push subscription to the server, which stores it with the language of the device. */
async function savePushSubscription(subscription: PushSubscription): Promise<void> {
  const res = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(subscription.toJSON()),
  });
  if (!res.ok) {
    throw new LocalizedError("เปิดแจ้งเตือนไม่สำเร็จ", "Couldn't turn on notifications");
  }
}

export default function SettingsPage() {
  const { language, t } = useLanguage();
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
  const [languageFailed, setLanguageFailed] = useState(false);
  const [pushNote, setPushNote] = useState<string | null>(null);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!me) return;
    setName(me.name ?? "");
    setDefaultCurrency(me.defaultCurrency ?? "THB");
  }, [me]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const supported =
      "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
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
        throw new Error(body.error ?? t("บันทึกไม่สำเร็จ", "Couldn't save"));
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
      setError(errorText(err, language));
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
        setPushNote(t("ปิดแจ้งเตือนแล้ว", "Notifications are off"));
      } else {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setPushNote(
            t(
              "ยังไม่ได้อนุญาตแจ้งเตือน เปิดได้ในการตั้งค่าของเครื่อง",
              "Notifications aren't allowed. You can allow them in your device settings"
            )
          );
          return;
        }
        await savePushSubscription(
          await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(pushPublicKey),
          })
        );
        setPushSubscribed(true);
        setPushNote(t("เปิดแจ้งเตือนบนเครื่องนี้แล้ว", "Notifications are on for this device"));
      }
    } catch (err) {
      setPushNote(errorText(err, language));
    } finally {
      setPushBusy(false);
    }
  };

  const handleLanguageChange = async (next: Language) => {
    setLanguageFailed(false);
    setPushNote(null);
    try {
      await saveLanguage(next);
      if (!pushSubscribed) return;
      const reg = await navigator.serviceWorker.ready;
      const subscription = await reg.pushManager.getSubscription();
      if (subscription) await savePushSubscription(subscription);
    } catch {
      setLanguageFailed(true);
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
      <form onSubmit={handleSave} className="space-y-2">
        <h1 className="hk-heading">{t("โปรไฟล์", "Profile")}</h1>
        <div className="space-y-2 rounded-xl bg-surface p-3.5">
          <div className="flex items-center gap-3">
            <label htmlFor="display-name" className="w-32 shrink-0 text-[15px]">
              {t("ชื่อเล่น", "Nickname")}
            </label>
            <input
              id="display-name"
              type="text"
              placeholder={t("เช่น บั๊มพ์, เอย", "Bump, Oey...")}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              className="hk-field"
              required
            />
          </div>
          <div className="flex items-center gap-3">
            <label htmlFor="default-currency" className="w-32 shrink-0 text-[15px] leading-snug">
              {t("สกุลเงินรายการใหม่", "Currency for new expenses")}
            </label>
            <select
              id="default-currency"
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
        </div>
      </form>

      <section className="space-y-2">
        <div className="hk-list">
          <div className="justify-between">
            <div>
              <h2>{t("แจ้งเตือน", "Notifications")}</h2>
              <p className="text-[13px] leading-snug text-ink-muted" role="status">
                {pushNote ??
                  (!pushSupported
                    ? t(
                        "เบราว์เซอร์นี้ยังรับแจ้งเตือนไม่ได้ บน iPhone ให้เพิ่มแอปลงหน้าจอโฮมก่อน",
                        "This browser can't get notifications. On iPhone, add the app to the home screen first"
                      )
                    : pushConfigured === false
                      ? t("เซิร์ฟเวอร์ยังไม่ได้ตั้งค่าแจ้งเตือน", "The server has no notifications set up")
                      : t(
                          "แจ้งเมื่อมีคนเพิ่ม แก้ ลบรายการ หรือโอนเงิน",
                          "Get a message when someone adds, edits or deletes an expense, or records a transfer"
                        ))}
              </p>
            </div>
            {pushSupported && pushConfigured && (
              <button
                type="button"
                onClick={() => void handleTogglePush()}
                disabled={pushBusy}
                className={`hk-btn shrink-0 ${pushSubscribed ? "hk-btn-plain" : "hk-btn-primary"}`}
              >
                {pushBusy
                  ? t("รอสักครู่", "One moment")
                  : pushSubscribed
                    ? t("ปิดแจ้งเตือน", "Turn off")
                    : t("เปิดแจ้งเตือน", "Turn on")}
              </button>
            )}
          </div>
          <div className="justify-between">
            <h2>{t("ภาษา", "Language")}</h2>
            <div className="w-56">
              <SegmentedControl
                label={t("ภาษา", "Language")}
                options={[
                  { value: "th", label: "ไทย" },
                  { value: "en", label: "English" },
                ]}
                value={language}
                onChange={(next) => void handleLanguageChange(next)}
              />
            </div>
          </div>
          <div className="justify-between">
            <h2>{t("ธีม", "Theme")}</h2>
            <div className="w-56">
              <SegmentedControl
                label={t("ธีม", "Theme")}
                options={[
                  { value: "light", label: t("สว่าง", "Light") },
                  { value: "dark", label: t("มืด", "Dark") },
                  { value: "system", label: t("ตามเครื่อง", "Device") },
                ]}
                value={mounted ? theme : undefined}
                onChange={setTheme}
              />
            </div>
          </div>
        </div>
        {languageFailed && (
          <p className="hk-error" role="alert">
            {t("เปลี่ยนภาษาไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't finish changing the language. Try again")}
          </p>
        )}
      </section>

      <section className="space-y-2 [@media(display-mode:standalone)]:hidden">
        <h2 className="hk-heading">{t("เพิ่มลงหน้าจอโฮม", "Add to home screen")}</h2>
        <dl className="hk-list">
          <div>
            <dt className="w-20 shrink-0">iPhone</dt>
            <dd className="text-ink-muted">
              {t(
                "เปิดใน Safari กดแชร์ แล้วเลือก “เพิ่มไปยังหน้าจอโฮม”",
                "Open in Safari, tap Share, then “Add to Home Screen”"
              )}
            </dd>
          </div>
          <div>
            <dt className="w-20 shrink-0">Android</dt>
            <dd className="text-ink-muted">
              {t(
                "เปิดใน Chrome กด ⋮ แล้วเลือก “ติดตั้งแอป”",
                "Open in Chrome, tap ⋮, then “Install app”"
              )}
            </dd>
          </div>
        </dl>
      </section>

      <button
        type="button"
        onClick={() => void handleSignOut()}
        className="hk-btn w-full bg-surface text-owe"
      >
        {t("ออกจากระบบ", "Sign out")}
      </button>
    </div>
  );
}
