import type { Metadata, Viewport } from "next";
import { Noto_Sans_Thai } from "next/font/google";
import { Providers } from "@/components/providers";
import { PICK_TEXT } from "@/lib/i18n";
import { getLanguage } from "@/lib/language";
import "./globals.css";

const notoSansThai = Noto_Sans_Thai({
  subsets: ["thai", "latin"],
  variable: "--font-noto-sans-thai",
});

export async function generateMetadata(): Promise<Metadata> {
  const t = PICK_TEXT[await getLanguage()];
  const title = t("หารกัน", "Harn Kan");
  return {
    title,
    description: t(
      "หารค่าใช้จ่ายกับแฟนและเพื่อน ใช้ได้หลายสกุลเงิน",
      "Split expenses with your partner and friends in many currencies"
    ),
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title,
    },
    icons: {
      icon: "/icons/icon-192.png",
      apple: "/icons/apple-touch-icon.png",
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F2F3F2" },
    { media: "(prefers-color-scheme: dark)", color: "#0F1211" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const language = await getLanguage();

  return (
    <html lang={language} className={notoSansThai.variable} suppressHydrationWarning>
      <body className="font-sans antialiased bg-canvas text-ink">
        <Providers language={language}>{children}</Providers>
      </body>
    </html>
  );
}
