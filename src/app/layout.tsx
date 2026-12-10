import type { Metadata, Viewport } from "next";
import { Lilita_One } from "next/font/google";
import "./globals.css";

const display = Lilita_One({
  variable: "--font-display",
  weight: "400",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "JEWEL NEBULA｜ビデオスロット風Webゲーム プロトタイプ",
  description:
    "支給素材を差し替えて展開できる、連鎖型ビデオスロット風Webゲームのプロトタイプです（架空のコインで動作します。図柄・背景は仮素材です）。",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#070420",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className={`${display.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
