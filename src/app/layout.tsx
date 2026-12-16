import type { Metadata } from "next";
import "./globals.css";
import { Navbar } from "@/components/Navbar";

export const metadata: Metadata = {
  title: "IPL 2027 Live Auction & Season Hub",
  description:
    "Real-time mobile-first IPL 2027 live auction tracker, franchise purses, squads, and player availability hub.",
  icons: {
    icon: "/IPL-logo.png",
    shortcut: "/IPL-logo.png",
    apple: "/IPL-logo.png",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full dark antialiased">
      <body className="min-h-full flex flex-col overflow-x-hidden bg-[#050811] text-slate-100 selection:bg-amber-500/30 selection:text-amber-200">
        <div
          aria-hidden="true"
          className="stadium-atmosphere pointer-events-none fixed inset-0 -z-10"
        />
        <div
          aria-hidden="true"
          className="pitch-crease-ring pointer-events-none fixed inset-x-0 top-0 -z-10 h-96"
        />
        <Navbar />
        <main className="flex-1 overflow-x-hidden">{children}</main>
      </body>
    </html>
  );
}
