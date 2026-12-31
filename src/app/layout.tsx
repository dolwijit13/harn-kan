import type { Metadata, Viewport } from "next";
import { Noto_Sans_Thai } from "next/font/google";
import { Providers } from "@/components/providers";
import "./globals.css";

const notoSansThai = Noto_Sans_Thai({ subsets: ["thai", "latin"], variable: "--font-noto-sans-thai" });

export const metadata: Metadata = {
  title: "หารกัน",
  description: "หารค่าใช้จ่ายกับแฟนและเพื่อน ใช้ได้หลายสกุลเงิน",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "หารกัน",
  },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/apple-touch-icon.png",
  },
};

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

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="th" className={notoSansThai.variable} suppressHydrationWarning>
      <body className="font-sans antialiased bg-canvas text-ink">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
