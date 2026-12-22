import type { Metadata } from "next";
import React, { Suspense } from "react";
import "./globals.css";
import { Navbar } from "@/components/Navbar";

export const metadata: Metadata = {
  title: "KhelDesk — Live Cricket Scores, Scorecards & Season Hub",
  description:
    "Live cricket scores, ball-by-ball scorecards, India fixtures, series hubs, and the IPL 2027 auction.",
  openGraph: {
    title: "KhelDesk",
    description: "Live Cricket Scores, Scorecards & Season Hub",
    siteName: "KhelDesk",
    type: "website",
  },
  icons: {
    icon: "/IPL-logo.png",
    shortcut: "/IPL-logo.png",
    apple: "/IPL-logo.png",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full dark antialiased">
      <body className="min-h-full flex flex-col overflow-x-clip bg-[#050811] text-slate-100 selection:bg-amber-500/30 selection:text-amber-200">
        <div
          aria-hidden="true"
          className="stadium-atmosphere pointer-events-none fixed inset-0 -z-10"
        />
        <div
          aria-hidden="true"
          className="pitch-crease-ring pointer-events-none fixed inset-x-0 top-0 -z-10 h-96"
        />
        <Suspense
          fallback={
            <header className="sticky top-0 z-40 h-[66px] border-b border-amber-500/20 bg-[#050811]/85 backdrop-blur-xl" />
          }
        >
          <Navbar />
        </Suspense>
        <main className="flex-1 overflow-x-clip">{children}</main>
      </body>
    </html>
  );
}
