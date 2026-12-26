"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Gavel, Home, Radio, ShieldCheck, Trophy, Wallet } from "lucide-react";
import { isFirebaseConfigured } from "@/lib/firebase";
import { LiveCommentaryWalletDrawer } from "@/components/LiveCommentaryWallet";

interface NavbarProps {
  isConnected?: boolean;
}

export function Navbar({ isConnected }: NavbarProps) {
  const pathname = usePathname();
  const [walletOpen, setWalletOpen] = useState(false);
  const configured = isFirebaseConfigured();
  const liveReady = isConnected ?? configured;
  const onAdmin = pathname?.startsWith("/admin");
  const onMatches =
    pathname?.startsWith("/matches") || pathname?.startsWith("/series");
  const onAuction = pathname?.startsWith("/auction");
  const onHome = pathname === "/";

  return (
    <header className="sticky top-0 z-40 border-b border-amber-500/20 bg-[#050811]/85 shadow-[0_6px_30px_rgba(0,0,0,0.45)] backdrop-blur-xl">
      <div className="h-[2px] w-full bg-gradient-to-r from-sky-500/60 via-amber-400/80 to-rose-500/60" />
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-6">
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/IPL-logo.png"
            alt="KhelDesk"
            className="h-9 w-auto shrink-0 object-contain sm:h-11"
          />
          <div className="min-w-0 border-l border-slate-800 pl-2.5 sm:pl-3">
            <div className="flex items-center gap-2">
              <span className="truncate text-xs font-black tracking-wider text-white sm:text-sm">
                KHELDESK
              </span>
              <span className="hidden rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300 md:inline-block">
                Matches &amp; IPL 2027
              </span>
            </div>
            <p className="hidden text-[11px] text-slate-400 sm:block">
              Live Cricket Scores, Scorecards &amp; Season Hub
            </p>
          </div>
        </Link>

        <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
          {!onAdmin && (
            <div className="hidden items-center gap-1.5 lg:flex">
              <Link
                href="/"
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  onHome
                    ? "border-amber-400/60 bg-amber-500/15 text-amber-200"
                    : "border-slate-800 bg-slate-900/75 text-slate-300 hover:border-slate-700 hover:text-white"
                }`}
              >
                <Home className="h-3.5 w-3.5 text-amber-400" />
                <span>Home</span>
              </Link>
              <Link
                href="/matches"
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  onMatches
                    ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200"
                    : "border-slate-800 bg-slate-900/75 text-slate-300 hover:border-slate-700 hover:text-white"
                }`}
              >
                <Trophy className="h-3.5 w-3.5 text-emerald-400" />
                <span>Matches</span>
              </Link>
              <Link
                href="/teams/india-men"
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
                  pathname?.startsWith("/teams/india-men")
                    ? "border-sky-400/60 bg-sky-500/15 text-sky-100"
                    : "border-slate-800 bg-slate-900/75 text-slate-300 hover:border-slate-700 hover:text-white"
                }`}
              >
                <span>India Men</span>
              </Link>
              <Link
                href="/teams/india-women"
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
                  pathname?.startsWith("/teams/india-women")
                    ? "border-indigo-400/60 bg-indigo-500/15 text-indigo-100"
                    : "border-slate-800 bg-slate-900/75 text-slate-300 hover:border-slate-700 hover:text-white"
                }`}
              >
                <span>India Women</span>
              </Link>
              <Link
                href="/auction"
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  onAuction
                    ? "border-amber-400/60 bg-amber-500/15 text-amber-200"
                    : "border-slate-800 bg-slate-900/75 text-slate-300 hover:border-slate-700 hover:text-white"
                }`}
              >
                <Gavel className="h-3.5 w-3.5 text-amber-400" />
                <span>IPL 2027 Auction</span>
              </Link>
            </div>
          )}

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
            <span className="hidden sm:inline">
              {liveReady ? "Firestore Live" : "Setup Needed"}
            </span>
            <span className="sm:hidden">{liveReady ? "Live" : "Setup"}</span>
          </div>

          {!onAdmin && (
            <button
              type="button"
              onClick={() => setWalletOpen(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-3 py-1.5 text-xs font-bold text-indigo-100 transition hover:border-indigo-300 hover:bg-indigo-500/25"
            >
              <Wallet className="h-3.5 w-3.5 text-amber-300" />
              <span>Wallet</span>
            </button>
          )}

          <Link
            href={onAdmin ? "/" : "/admin"}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-slate-900/80 px-3 py-1.5 text-xs font-semibold text-slate-100 transition hover:border-amber-400/70 hover:bg-slate-800/90"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
            <span>{onAdmin ? "Public Hub" : "Admin"}</span>
          </Link>
        </div>
      </div>
      {!onAdmin && (
        <LiveCommentaryWalletDrawer
          open={walletOpen}
          onClose={() => setWalletOpen(false)}
        />
      )}
    </header>
  );
}
