"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeftRight,
  Calendar,
  Filter,
  Gavel,
  Home,
  Layers,
  Menu,
  Newspaper,
  Radio,
  TrendingUp,
  Trophy,
  Users,
  X,
} from "lucide-react";

export type PortalNavTarget =
  | "home"
  | "matches"
  | "auction"
  | "live"
  | "top-buys"
  | "teams"
  | "feed"
  | "news"
  | "points"
  | "schedule"
  | "sets"
  | "players"
  | "roster_ops";

interface PortalNavMenuProps {
  mode?: "home" | "auction" | "matches";
  activeTarget: PortalNavTarget;
  isAuctionEnded?: boolean;
  liveMatchesCount?: number;
  counts?: {
    teams?: number;
    feed?: number;
    news?: number;
    matches?: number;
    sets?: number;
    players?: number;
    rosterOps?: number;
  };
  onNavigate?: (
    target: PortalNavTarget,
    e?: React.MouseEvent<HTMLButtonElement>
  ) => void;
}

export function PortalNavMenu({
  mode = "auction",
  activeTarget,
  isAuctionEnded = false,
  liveMatchesCount = 0,
  counts = {},
  onNavigate,
}: PortalNavMenuProps) {
  const router = useRouter();
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  function handleAction(
    target: PortalNavTarget,
    e: React.MouseEvent<HTMLButtonElement>
  ) {
    setMoreOpen(false);
    if (target === "matches") {
      router.push("/matches");
      return;
    }
    if (target === "home") {
      if (mode === "home") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        router.push("/");
      }
      return;
    }
    if (target === "auction") {
      if (mode === "auction") {
        onNavigate?.("auction", e);
      } else {
        router.push("/auction");
      }
      return;
    }
    if (mode !== "auction") {
      if (target === "top-buys" || target === "live") {
        router.push("/auction");
      } else {
        router.push(`/auction?tab=${target}`);
      }
      return;
    }

    onNavigate?.(target, e);
  }

  const auctionSectionPills: Array<{
    id: PortalNavTarget;
    label: string;
    badge?: number | string;
    icon: React.ComponentType<{ className?: string }>;
    isLive?: boolean;
  }> = [
    ...(!isAuctionEnded
      ? [
          {
            id: "live" as const,
            label: "Live Stage",
            badge: "LIVE",
            icon: Radio,
            isLive: true,
          },
        ]
      : []),
    { id: "top-buys", label: "Top Buys", icon: Trophy },
    { id: "teams", label: "Squads", badge: counts.teams, icon: Users },
    { id: "feed", label: "Activity", badge: counts.feed, icon: Activity },
    { id: "points", label: "Points Table", icon: TrendingUp },
    { id: "schedule", label: "IPL Schedule", badge: counts.matches, icon: Calendar },
    { id: "sets", label: "Sets", badge: counts.sets, icon: Layers },
    { id: "players", label: "Pool", badge: counts.players, icon: Filter },
    {
      id: "roster_ops",
      label: "Trades",
      badge: counts.rosterOps,
      icon: ArrowLeftRight,
    },
  ];

  const mobileMoreItems: Array<{
    id: PortalNavTarget;
    label: string;
    description: string;
    badge?: number | string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    ...(!isAuctionEnded && mode === "auction"
      ? [
          {
            id: "live" as const,
            label: "Live Auction Stage",
            description: "Current player under the hammer",
            badge: "LIVE",
            icon: Radio,
          },
        ]
      : []),
    {
      id: "top-buys",
      label: "Top Auction Buys",
      description: "Highest auction bids & role spotlight",
      icon: Trophy,
    },
    {
      id: "teams",
      label: "Teams & Squads",
      description: "Captains, traded players, support staff & PDF",
      badge: counts.teams,
      icon: Users,
    },
    {
      id: "feed",
      label: "Activity & Live Feed",
      description: "Latest sold and unsold auction outcomes",
      badge: counts.feed,
      icon: Activity,
    },
    {
      id: "points",
      label: "Points Table",
      description: "IPL 2027 standings & Net Run Rate",
      icon: TrendingUp,
    },
    {
      id: "schedule",
      label: "IPL Schedule & Scores",
      description: "IPL 2027 league & playoff fixtures",
      badge: counts.matches,
      icon: Calendar,
    },
    {
      id: "sets",
      label: "Set Tracker",
      description: "Sets 1–39+ auction progression",
      badge: counts.sets,
      icon: Layers,
    },
    {
      id: "players",
      label: "Player Pool",
      description: "Search all auctioned and upcoming players",
      badge: counts.players,
      icon: Filter,
    },
    {
      id: "roster_ops",
      label: "Trades & Injuries",
      description: "Official trades and replacement signings",
      badge: counts.rosterOps,
      icon: ArrowLeftRight,
    },
  ];

  const isAuctionTopActive =
    mode === "auction" &&
    activeTarget !== "home" &&
    activeTarget !== "news" &&
    activeTarget !== "matches";

  const isMoreActive = mobileMoreItems.some((item) => item.id === activeTarget);

  return (
    <>
      {/* Desktop Sticky Frosted-Glass Pill Bar (md+) */}
      <nav
        aria-label="Portal navigation"
        className="hidden md:sticky md:top-[66px] md:z-30 md:mb-5 md:block"
      >
        <div className="rounded-2xl border border-white/10 bg-[#0a1020]/85 px-3 py-2 shadow-[0_10px_32px_rgba(0,0,0,0.5)] backdrop-blur-md">
          {/* Primary Top-Level Route & Portal Items */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => handleAction("home", e)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold transition-all ${
                  activeTarget === "home"
                    ? "bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 shadow-[0_0_20px_rgba(245,158,11,0.35)]"
                    : "text-slate-300 hover:-translate-y-0.5 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Home className="h-3.5 w-3.5" />
                <span>Home</span>
              </button>

              <Link
                href="/matches"
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold transition-all ${
                  mode === "matches" || activeTarget === "matches"
                    ? "bg-gradient-to-r from-emerald-400 to-teal-400 text-slate-950 shadow-[0_0_20px_rgba(16,185,129,0.35)]"
                    : "text-slate-200 hover:-translate-y-0.5 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Trophy className="h-3.5 w-3.5" />
                <span>Live &amp; Upcoming Matches</span>
                {liveMatchesCount > 0 && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-black uppercase ${
                      mode === "matches"
                        ? "bg-slate-950/20 text-slate-950"
                        : "bg-rose-500/25 text-rose-300"
                    }`}
                  >
                    {liveMatchesCount} LIVE
                  </span>
                )}
              </Link>

              <button
                type="button"
                onClick={(e) => handleAction("auction", e)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold transition-all ${
                  isAuctionTopActive || activeTarget === "auction"
                    ? "bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 shadow-[0_0_20px_rgba(245,158,11,0.35)]"
                    : "text-slate-200 hover:-translate-y-0.5 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Gavel className="h-3.5 w-3.5" />
                <span>IPL 2027 Auction</span>
                {!isAuctionEnded && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-black ${
                      isAuctionTopActive
                        ? "bg-slate-950/20 text-slate-950"
                        : "bg-rose-500/20 text-rose-300"
                    }`}
                  >
                    LIVE
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={(e) => handleAction("news", e)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold transition-all ${
                  activeTarget === "news"
                    ? "bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 shadow-[0_0_20px_rgba(245,158,11,0.35)]"
                    : "text-slate-300 hover:-translate-y-0.5 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Newspaper className="h-3.5 w-3.5" />
                <span>News</span>
                {counts.news !== undefined && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
                      activeTarget === "news"
                        ? "bg-slate-950/20 text-slate-950"
                        : "bg-white/10 text-slate-300"
                    }`}
                  >
                    {counts.news}
                  </span>
                )}
              </button>
            </div>

            <Link
              href="/series/sl-in-ind-2026"
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/35 bg-sky-500/10 px-3 py-2 text-xs font-extrabold text-sky-200 transition hover:border-sky-400 hover:bg-sky-500/20"
            >
              <Calendar className="h-3.5 w-3.5 text-sky-400" />
              <span>SL in India 2026</span>
            </Link>
          </div>

          {/* Compact Auction Hub Section Jump Pills (on /) */}
          {mode === "auction" && (
            <div className="mt-2 flex flex-wrap items-center gap-1 border-t border-white/10 pt-2">
              {auctionSectionPills.map((item) => {
                const Icon = item.icon;
                const active = activeTarget === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={(e) => handleAction(item.id, e)}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                      active
                        ? "border border-amber-400/60 bg-amber-500/20 text-amber-200"
                        : "text-slate-400 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <Icon
                      className={`h-3 w-3 ${
                        item.isLive
                          ? "animate-pulse text-rose-400"
                          : active
                            ? "text-amber-300"
                            : "text-slate-400"
                      }`}
                    />
                    <span>{item.label}</span>
                    {item.badge !== undefined && (
                      <span className="rounded bg-white/10 px-1 py-0 text-[9px] font-extrabold tabular-nums text-slate-300">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </nav>

      {/* Mobile "More" Drawer Sheet (< md) */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm md:hidden"
          onClick={() => setMoreOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="More portal sections"
            onClick={(e) => e.stopPropagation()}
            className="fixed inset-x-0 bottom-16 mx-auto max-h-[75vh] max-w-lg overflow-y-auto rounded-t-2xl border border-white/15 bg-[#0a1020]/98 p-4 shadow-[0_-16px_44px_rgba(0,0,0,0.75)] backdrop-blur-xl"
          >
            <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2.5">
              <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                IPL 2027 &amp; Portal Sections
              </span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close navigation drawer"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <Link
                href="/series/sl-in-ind-2026"
                onClick={() => setMoreOpen(false)}
                className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border border-sky-500/35 bg-sky-500/10 px-3.5 py-2.5 text-left text-sky-100 transition hover:border-sky-400"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-500/20 text-sky-300">
                    <Calendar className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold">
                      SL in India 2026 Series
                    </div>
                    <div className="truncate text-[11px] text-sky-200/80">
                      ODIs, T20Is, venues, scores &amp; India squads
                    </div>
                  </div>
                </div>
                <span className="shrink-0 rounded-full border border-sky-400/40 bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-200">
                  Series
                </span>
              </Link>
              {mobileMoreItems.map((item) => {
                const Icon = item.icon;
                const active = activeTarget === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={(e) => handleAction(item.id, e)}
                    className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
                      active
                        ? "border-amber-400/70 bg-gradient-to-r from-amber-500/20 to-yellow-500/10 text-white"
                        : "border-white/10 bg-slate-900/75 text-slate-200 hover:border-white/20"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                          active
                            ? "bg-amber-400 text-slate-950"
                            : "bg-white/10 text-amber-300"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-extrabold">
                          {item.label}
                        </div>
                        <div className="truncate text-[10px] text-slate-400">
                          {item.description}
                        </div>
                      </div>
                    </div>

                    {item.badge !== undefined && (
                      <span className="shrink-0 rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-black tabular-nums text-amber-300">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Sticky Bottom Bar (< md) */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-white/10 bg-[#0a1020]/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-10px_30px_rgba(0,0,0,0.75)] backdrop-blur-xl md:hidden"
      >
        <div className="grid grid-cols-5 items-stretch">
          <button
            type="button"
            onClick={(e) => handleAction("home", e)}
            className={`flex min-h-[56px] flex-col items-center justify-center gap-1 px-0.5 py-1.5 transition ${
              activeTarget === "home"
                ? "text-amber-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <span
              className={`flex h-7 w-9 items-center justify-center rounded-full transition ${
                activeTarget === "home"
                  ? "bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 shadow-[0_0_14px_rgba(245,158,11,0.4)]"
                  : ""
              }`}
            >
              <Home className="h-4 w-4" />
            </span>
            <span className="text-[10px] font-bold leading-none">Home</span>
          </button>

          <Link
            href="/matches"
            className={`flex min-h-[56px] flex-col items-center justify-center gap-1 px-0.5 py-1.5 transition ${
              mode === "matches" || activeTarget === "matches"
                ? "text-emerald-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <span
              className={`flex h-7 w-9 items-center justify-center rounded-full transition ${
                mode === "matches" || activeTarget === "matches"
                  ? "bg-gradient-to-r from-emerald-400 to-teal-400 text-slate-950 shadow-[0_0_14px_rgba(16,185,129,0.4)]"
                  : ""
              }`}
            >
              <Trophy className="h-4 w-4" />
            </span>
            <span className="text-[10px] font-bold leading-none">Matches</span>
          </Link>

          <button
            type="button"
            onClick={(e) => handleAction("auction", e)}
            className={`flex min-h-[56px] flex-col items-center justify-center gap-1 px-0.5 py-1.5 transition ${
              isAuctionTopActive || activeTarget === "auction"
                ? "text-amber-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <span
              className={`flex h-7 w-9 items-center justify-center rounded-full transition ${
                isAuctionTopActive || activeTarget === "auction"
                  ? "bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 shadow-[0_0_14px_rgba(245,158,11,0.4)]"
                  : ""
              }`}
            >
              <Gavel className="h-4 w-4" />
            </span>
            <span className="text-[10px] font-bold leading-none">Auction</span>
          </button>

          <button
            type="button"
            onClick={(e) => handleAction("news", e)}
            className={`flex min-h-[56px] flex-col items-center justify-center gap-1 px-0.5 py-1.5 transition ${
              activeTarget === "news"
                ? "text-amber-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <span
              className={`flex h-7 w-9 items-center justify-center rounded-full transition ${
                activeTarget === "news"
                  ? "bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 shadow-[0_0_14px_rgba(245,158,11,0.4)]"
                  : ""
              }`}
            >
              <Newspaper className="h-4 w-4" />
            </span>
            <span className="text-[10px] font-bold leading-none">News</span>
          </button>

          <button
            type="button"
            onClick={() => setMoreOpen((prev) => !prev)}
            aria-expanded={moreOpen}
            className={`flex min-h-[56px] flex-col items-center justify-center gap-1 px-0.5 py-1.5 transition ${
              moreOpen || isMoreActive
                ? "text-amber-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <span
              className={`flex h-7 w-9 items-center justify-center rounded-full transition ${
                moreOpen || isMoreActive
                  ? "bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 shadow-[0_0_14px_rgba(245,158,11,0.4)]"
                  : ""
              }`}
            >
              {moreOpen ? (
                <X className="h-4 w-4" />
              ) : (
                <Menu className="h-4 w-4" />
              )}
            </span>
            <span className="text-[10px] font-bold leading-none">More</span>
          </button>
        </div>
      </nav>
    </>
  );
}
