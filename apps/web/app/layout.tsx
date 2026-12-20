import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NOVA Wallet",
  description: "A security-first, non-custodial Web3 wallet."
};

// The workspace includes React 18 typings for the native app and React 19 for
// Next.js. Keep the root layout boundary type-neutral to avoid cross-workspace
// ReactNode declaration collisions.
export default function RootLayout({ children }: Readonly<{ children: any }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
