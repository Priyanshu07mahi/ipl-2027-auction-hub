"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Radio, ShieldCheck } from "lucide-react";
import { isFirebaseConfigured } from "@/lib/firebase";

interface NavbarProps {
  isConnected?: boolean;
}

export function Navbar({ isConnected }: NavbarProps) {
  const pathname = usePathname();
  const configured = isFirebaseConfigured();
  const liveReady = isConnected ?? configured;
  const onAdmin = pathname?.startsWith("/admin");

  return (
    <header className="sticky top-0 z-40 border-b border-amber-500/20 bg-[#050811]/85 shadow-[0_6px_30px_rgba(0,0,0,0.45)] backdrop-blur-xl">
      <div className="h-[2px] w-full bg-gradient-to-r from-sky-500/60 via-amber-400/80 to-rose-500/60" />
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-6">
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/IPL-logo.png"
            alt="IPL 2027"
            className="h-9 w-auto shrink-0 object-contain sm:h-11"
          />
          <div className="min-w-0 border-l border-slate-800 pl-2.5 sm:pl-3">
            <div className="flex items-center gap-2">
              <span className="truncate text-xs font-black tracking-wider text-white sm:text-sm">
                IPL 2027 LIVE HUB
              </span>
              <span className="hidden rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300 md:inline-block">
                Season &amp; Auction
              </span>
            </div>
            <p className="hidden text-[11px] text-slate-400 sm:block">
              Real-time Franchise Purses &amp; Player Pool
            </p>
          </div>
        </Link>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <div
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold backdrop-blur-sm ${
              liveReady
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.12)]"
                : "border-amber-500/40 bg-amber-500/10 text-amber-300"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                liveReady ? "animate-pulse bg-emerald-400" : "bg-amber-400"
              }`}
            />
            <Radio className="hidden h-3 w-3 sm:inline" />
            <span className="hidden xs:inline sm:inline">
              {liveReady ? "Firestore Live" : "Setup Needed"}
            </span>
            <span className="sm:hidden">{liveReady ? "Live" : "Setup"}</span>
          </div>

          <Link
            href={onAdmin ? "/" : "/admin"}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-slate-900/80 px-3 py-1.5 text-xs font-semibold text-slate-100 transition hover:border-amber-400/70 hover:bg-slate-800/90"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
            <span>{onAdmin ? "Public Hub" : "Admin"}</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
