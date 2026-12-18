"use client";

import React, { useEffect, useState } from "react";
import {
  Activity,
  ArrowLeftRight,
  Calendar,
  Filter,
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
  activeTarget: PortalNavTarget;
  isAuctionEnded: boolean;
  counts: {
    teams: number;
    feed: number;
    news: number;
    matches: number;
    sets: number;
    players: number;
    rosterOps: number;
  };
  onNavigate: (
    target: PortalNavTarget,
    e?: React.MouseEvent<HTMLButtonElement>
  ) => void;
}

export function PortalNavMenu({
  activeTarget,
  isAuctionEnded,
  counts,
  onNavigate,
}: PortalNavMenuProps) {
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  const desktopItems: Array<{
    id: PortalNavTarget;
    label: string;
    badge?: number | string;
    icon: React.ComponentType<{ className?: string }>;
    isLive?: boolean;
  }> = [
    { id: "home", label: "Home", icon: Home },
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
    { id: "news", label: "News", badge: counts.news, icon: Newspaper },
    { id: "points", label: "Points", icon: TrendingUp },
    { id: "schedule", label: "Schedule", badge: counts.matches, icon: Calendar },
  ];

  const mobileQuickItems: Array<{
    id: PortalNavTarget;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "home", label: "Home", icon: Home },
    { id: "top-buys", label: "Buys", icon: Trophy },
    { id: "teams", label: "Squads", icon: Users },
    { id: "news", label: "News", icon: Newspaper },
    { id: "schedule", label: "Schedule", icon: Calendar },
  ];

  const mobileMoreItems: Array<{
    id: PortalNavTarget;
    label: string;
    description: string;
    badge?: number | string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    ...(!isAuctionEnded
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

  const isMoreActive = mobileMoreItems.some((item) => item.id === activeTarget);

  function handleSelect(
    target: PortalNavTarget,
    e: React.MouseEvent<HTMLButtonElement>
  ) {
    setMoreOpen(false);
    onNavigate(target, e);
  }

  return (
    <>
      {/* Desktop Sticky Frosted-Glass Pill Bar (md+) */}
      <nav
        aria-label="Portal sections"
        className="hidden md:sticky md:top-[66px] md:z-30 md:mb-5 md:block"
      >
        <div className="rounded-2xl border border-white/10 bg-[#0a1020]/85 px-2.5 py-2 shadow-[0_10px_32px_rgba(0,0,0,0.5)] backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-1.5">
            {desktopItems.map((item) => {
              const Icon = item.icon;
              const active = activeTarget === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={(e) => handleSelect(item.id, e)}
                  className={`group relative inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold transition-all duration-200 ${
                    active
                      ? "bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 shadow-[0_0_20px_rgba(245,158,11,0.35)]"
                      : "text-slate-300 hover:-translate-y-0.5 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 transition-transform ${
                      active
                        ? "text-slate-950"
                        : item.isLive
                          ? "animate-pulse text-rose-400"
                          : "text-amber-300/90 group-hover:text-amber-300"
                    }`}
                  />
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
                        active
                          ? "bg-slate-950/20 text-slate-950"
                          : item.isLive
                            ? "bg-rose-500/20 text-rose-300"
                            : "bg-white/10 text-slate-300"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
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
            className="fixed inset-x-0 bottom-16 mx-auto max-w-lg rounded-t-2xl border border-white/15 bg-[#0a1020]/98 p-4 shadow-[0_-16px_44px_rgba(0,0,0,0.75)] backdrop-blur-xl"
          >
            <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2.5">
              <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                All Hub Sections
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
              {mobileMoreItems.map((item) => {
                const Icon = item.icon;
                const active = activeTarget === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={(e) => handleSelect(item.id, e)}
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
        <div className="grid grid-cols-6 items-stretch">
          {mobileQuickItems.map((item) => {
            const Icon = item.icon;
            const active = activeTarget === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={(e) => handleSelect(item.id, e)}
                className={`flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-1.5 transition ${
                  active
                    ? "text-amber-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <span
                  className={`flex h-7 w-10 items-center justify-center rounded-full transition ${
                    active
                      ? "bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 shadow-[0_0_14px_rgba(245,158,11,0.4)]"
                      : ""
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="text-[10px] font-bold leading-none">
                  {item.label}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen((prev) => !prev)}
            aria-expanded={moreOpen}
            className={`flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-1.5 transition ${
              moreOpen || isMoreActive
                ? "text-amber-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <span
              className={`flex h-7 w-10 items-center justify-center rounded-full transition ${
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
