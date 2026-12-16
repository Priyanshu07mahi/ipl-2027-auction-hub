"use client";

import React from "react";
import {
  CheckCircle2,
  Clock,
  Coffee,
  Flame,
  Gavel,
  Globe,
  Radio,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
  XCircle,
} from "lucide-react";
import { formatRupeesFromLakh } from "@/lib/formatters";
import { getNextBidLakh } from "@/lib/auctionEngine";
import { LiveAuctionDoc, TeamDoc } from "@/types/ipl";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { TeamLogoBadge } from "@/components/TeamLogoBadge";

interface LiveAuctionStageProps {
  liveState: LiveAuctionDoc | null;
  teams: TeamDoc[];
  totalPoolCount?: number;
  optedInCount?: number;
}

const STAGE_BADGE: Record<
  LiveAuctionDoc["status"],
  { label: string; className: string }
> = {
  WAITING: {
    label: "WAITING FOR NEXT LOT",
    className: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  },
  LIVE: {
    label: "LIVE UNDER HAMMER",
    className:
      "border-rose-500/60 bg-rose-500/20 text-rose-200 shadow-[0_0_20px_rgba(244,63,94,0.25)]",
  },
  SOLD: {
    label: "HAMMER DOWN — SOLD",
    className: "border-emerald-500/50 bg-emerald-500/20 text-emerald-300",
  },
  UNSOLD: {
    label: "PASSED — UNSOLD",
    className: "border-slate-600 bg-slate-800/80 text-slate-300",
  },
  BREAK: {
    label: "AUCTION ON BREAK",
    className: "border-cyan-400/50 bg-cyan-500/15 text-cyan-200",
  },
  COMPLETED: {
    label: "AUCTION COMPLETED",
    className: "border-sky-500/40 bg-sky-500/15 text-sky-300",
  },
  ENDED: {
    label: "AUCTION ENDED",
    className: "border-indigo-500/40 bg-indigo-500/15 text-indigo-200",
  },
};

export function LiveAuctionStage({
  liveState,
  teams,
  totalPoolCount = 0,
  optedInCount = 0,
}: LiveAuctionStageProps) {
  const status = liveState?.status ?? "WAITING";
  const stageBadge = STAGE_BADGE[status];
  const bidHistory = Array.isArray(liveState?.bidHistory)
    ? liveState.bidHistory
    : [];
  const reversedHistory = [...bidHistory].reverse();

  const leadingTeamObj = liveState?.leadingTeam
    ? teams.find((t) => t.code === liveState.leadingTeam) ?? null
    : null;

  const hasAnyBid = Boolean(liveState?.leadingTeam) || bidHistory.length > 0;
  const nextBidLakh =
    liveState && status === "LIVE"
      ? getNextBidLakh(
          liveState.currentBidLakh,
          liveState.basePriceLakh,
          hasAnyBid
        )
      : 0;

  return (
    <section className="space-y-4 overflow-x-hidden">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 8-Column Live Broadcast Stage Card */}
        <div className="relative overflow-hidden rounded-2xl border border-amber-500/25 bg-gradient-to-br from-slate-900/85 via-[#091126]/90 to-slate-950/95 p-4 shadow-[0_14px_45px_rgba(0,0,0,0.55)] backdrop-blur-md sm:p-6 lg:col-span-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-amber-500/10 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-20 h-64 w-64 rounded-full bg-sky-500/10 blur-3xl"
          />

          {/* Top Broadcast Status Bar */}
          <div className="relative flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider ${stageBadge.className}`}
              >
                {status === "LIVE" ? (
                  <Radio className="h-3.5 w-3.5 animate-pulse" />
                ) : status === "SOLD" ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : status === "UNSOLD" ? (
                  <XCircle className="h-3.5 w-3.5" />
                ) : status === "BREAK" ? (
                  <Coffee className="h-3.5 w-3.5" />
                ) : (
                  <Gavel className="h-3.5 w-3.5" />
                )}
                {stageBadge.label}
              </span>
              {liveState?.auctionPhase === "ACCELERATED" && (
                <span className="inline-flex items-center gap-1 rounded-full border border-orange-400/60 bg-orange-500/20 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-orange-200">
                  <Flame className="h-3 w-3 text-orange-400" />
                  ACCELERATED AUCTION
                </span>
              )}
              {liveState?.updatedAt ? (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                  <Clock className="h-3 w-3" />
                  Live Sync
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-400">
              <span>{teams.length}/10 Franchises</span>
              <span>•</span>
              <span>
                {optedInCount}/{totalPoolCount} Eligible
              </span>
            </div>
          </div>

          {/* Active Player Showcase or Standby */}
          {liveState?.playerId && liveState.playerName ? (
            <div className="relative mt-5 space-y-5">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-4">
                  <div className="rounded-full border-2 border-amber-400/40 p-1 shadow-[0_0_24px_rgba(245,158,11,0.2)]">
                    <PlayerAvatar
                      name={liveState.playerName}
                      imageUrl={liveState.imageUrl}
                      role={liveState.role}
                      overseas={liveState.overseas}
                      size="lg"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-300">
                        {liveState.role ?? "Player"}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10px] font-semibold text-slate-200">
                        {liveState.overseas && (
                          <Globe className="h-3 w-3 text-sky-400" />
                        )}
                        {liveState.country ?? "India"}
                      </span>
                    </div>
                    <h2 className="mt-1.5 truncate text-2xl font-black tracking-tight text-white sm:text-3xl">
                      {liveState.playerName}
                    </h2>
                    <p className="mt-0.5 text-xs font-medium text-slate-400">
                      Base Price:{" "}
                      <span className="font-bold text-slate-200">
                        {formatRupeesFromLakh(liveState.basePriceLakh)}
                      </span>
                    </p>
                  </div>
                </div>

                {/* Current Bid & Leading Team Box */}
                <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-stretch sm:gap-3">
                  <div className="min-w-0 rounded-2xl border border-emerald-500/35 bg-slate-950/80 px-3 py-3 text-left sm:min-w-[155px] sm:px-4 sm:text-right">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {status === "SOLD"
                        ? "Final Sold Price"
                        : hasAnyBid
                          ? "Current Bid"
                          : "Opening Bid"}
                    </div>
                    <div
                      key={`${liveState.currentBidLakh}-${liveState.leadingTeam ?? "none"}`}
                      className="mt-0.5 truncate text-xl font-black tabular-nums text-emerald-400 transition-all duration-300 sm:text-3xl"
                    >
                      {formatRupeesFromLakh(liveState.currentBidLakh)}
                    </div>
                    {status === "LIVE" && (
                      <div className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold text-sky-300">
                        <TrendingUp className="h-3 w-3 shrink-0" />
                        <span className="truncate">
                          Next: {formatRupeesFromLakh(nextBidLakh)}
                        </span>
                      </div>
                    )}
                  </div>

                  <div
                    className="flex min-w-0 flex-col justify-center rounded-2xl border border-slate-700/80 bg-slate-950/80 px-3 py-3 sm:min-w-[155px] sm:px-4"
                    style={
                      leadingTeamObj
                        ? {
                            borderColor: `${leadingTeamObj.primaryColor}99`,
                            background: `linear-gradient(135deg, ${leadingTeamObj.primaryColor}2E, rgba(2,6,23,0.9))`,
                          }
                        : undefined
                    }
                  >
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {status === "SOLD" ? "Sold To" : "Leading Franchise"}
                    </div>
                    {leadingTeamObj ? (
                      <div className="mt-1 flex items-center gap-2">
                        <TeamLogoBadge
                          code={leadingTeamObj.shortName}
                          name={leadingTeamObj.name}
                          logoUrl={leadingTeamObj.logoUrl}
                          primaryColor={leadingTeamObj.primaryColor}
                          secondaryColor={leadingTeamObj.secondaryColor}
                          size="sm"
                        />
                        <span className="truncate text-xs font-bold text-white">
                          {leadingTeamObj.name}
                        </span>
                      </div>
                    ) : (
                      <div className="mt-1 text-xs font-semibold text-slate-400">
                        {status === "UNSOLD"
                          ? "No Bids Placed"
                          : "Awaiting Opening Bid"}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Live Bid Ticker */}
              <div className="rounded-xl border border-slate-800/80 bg-slate-950/70 p-3">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                    Live Bid Ticker ({bidHistory.length})
                  </span>
                  <span className="text-[10px] font-medium normal-case text-slate-500">
                    Newest first
                  </span>
                </div>
                {reversedHistory.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    No paddle raises yet for this lot.
                  </p>
                ) : (
                  <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
                    {reversedHistory.map((bid, idx) => {
                      const team = teams.find((t) => t.code === bid.teamCode);
                      return (
                        <div
                          key={bid.id}
                          className={`flex shrink-0 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                            idx === 0
                              ? "border-amber-400/50 bg-amber-500/15 text-white"
                              : "border-slate-800 bg-slate-900/90 text-slate-300"
                          }`}
                        >
                          <span className="font-mono text-[10px] text-slate-400">
                            #{bidHistory.length - idx}
                          </span>
                          <TeamLogoBadge
                            code={bid.teamCode}
                            name={team?.name ?? bid.teamCode}
                            logoUrl={team?.logoUrl}
                            primaryColor={team?.primaryColor}
                            secondaryColor={team?.secondaryColor}
                            size="xs"
                          />
                          <span className="font-bold tabular-nums text-emerald-400">
                            {formatRupeesFromLakh(bid.amountLakh)}
                          </span>
                          {bid.isOverride && (
                            <span className="rounded bg-sky-500/20 px-1 text-[9px] font-bold uppercase text-sky-300">
                              OVR
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="relative mt-5 flex flex-col items-start justify-between gap-4 rounded-xl border border-dashed border-slate-800 bg-slate-950/55 p-5 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-lg font-black text-white sm:text-xl">
                  IPL 2027 Auction Stage Ready
                </h2>
                <p className="mt-1 max-w-xl text-xs leading-relaxed text-slate-400">
                  Waiting for the auctioneer to bring the next player under the
                  hammer. Bids, franchise purses, and squad updates appear here
                  automatically in real time.
                </p>
              </div>
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-bold text-amber-300">
                Standing By
              </div>
            </div>
          )}
        </div>

        {/* 4-Column Desktop Leaderboard / Mobile Horizontal Swipe Strip */}
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 backdrop-blur-md shadow-[0_8px_32px_rgba(0,0,0,0.4)] lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-200">
              <Wallet className="h-3.5 w-3.5 text-emerald-400" />
              Live Purse &amp; Slots
            </h3>
            <span className="text-[11px] text-slate-400 lg:hidden">
              Swipe →
            </span>
          </div>

          {teams.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">
              No franchises seeded yet.
            </p>
          ) : (
            <>
              {/* Mobile & Tablet Horizontal Swipe Strip (< 1024px) */}
              <div className="mt-3 flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-2 lg:hidden">
                {teams.map((team) => {
                  const isLeading = liveState?.leadingTeam === team.code;
                  return (
                    <div
                      key={team.code}
                      className={`w-[162px] shrink-0 snap-start rounded-xl border p-3 transition ${
                        isLeading
                          ? "border-amber-400 bg-amber-500/15 shadow-lg"
                          : "border-slate-800 bg-slate-950/75"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <TeamLogoBadge
                          code={team.shortName}
                          name={team.name}
                          logoUrl={team.logoUrl}
                          primaryColor={team.primaryColor}
                          secondaryColor={team.secondaryColor}
                          size="sm"
                        />
                        {isLeading && (
                          <span className="text-[9px] font-extrabold uppercase text-amber-300">
                            LEAD
                          </span>
                        )}
                      </div>
                      <div className="mt-2 text-sm font-black tabular-nums text-emerald-400">
                        {formatRupeesFromLakh(team.purseRemainingLakh)}
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-400">
                        <span className="inline-flex items-center gap-0.5">
                          <Users className="h-2.5 w-2.5 text-amber-400" />
                          {team.slotsRemaining}
                        </span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-0.5">
                          <Globe className="h-2.5 w-2.5 text-sky-400" />
                          {team.overseasSlotsRemaining} OS
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Vertical Leaderboard (>= 1024px) */}
              <div className="mt-3 hidden space-y-1.5 lg:block">
                {teams.map((team) => {
                  const isLeading = liveState?.leadingTeam === team.code;
                  return (
                    <div
                      key={team.code}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                        isLeading
                          ? "border-amber-400/70 bg-amber-500/15"
                          : "border-slate-800/80 bg-slate-950/60"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <TeamLogoBadge
                          code={team.shortName}
                          name={team.name}
                          logoUrl={team.logoUrl}
                          primaryColor={team.primaryColor}
                          secondaryColor={team.secondaryColor}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-slate-100">
                            {team.shortName}
                            {isLeading && (
                              <span className="ml-1.5 text-[10px] font-extrabold text-amber-300">
                                ★ LEAD
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {team.slotsRemaining} slots •{" "}
                            {team.overseasSlotsRemaining} OS
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0 font-extrabold tabular-nums text-emerald-400">
                        {formatRupeesFromLakh(team.purseRemainingLakh)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
