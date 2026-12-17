"use client";

import React from "react";
import { ArrowLeftRight, Clock, Sparkles } from "lucide-react";
import { formatRupeesFromLakh } from "@/lib/formatters";
import { isTradeBannerActive } from "@/lib/rosterEngine";
import { TradeBannerDoc, TradeBannerSide } from "@/types/ipl";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { TeamLogoBadge } from "@/components/TeamLogoBadge";

interface TradeSpotlightBannerProps {
  banner: TradeBannerDoc | null;
  nowMs: number | null;
}

function formatRemainingWindow(expiresAt: number, nowMs: number): string {
  const diff = Math.max(0, expiresAt - nowMs);
  const totalHours = Math.floor(diff / (60 * 60 * 1000));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days >= 1) {
    return `${days}d ${hours}h left`;
  }
  const mins = Math.max(1, Math.floor(diff / (60 * 1000)));
  if (hours >= 1) {
    return `${hours}h ${mins % 60}m left`;
  }
  return `${mins}m left`;
}

function TradePanel({
  side,
  opposingSide,
  cashFromAToBLakh,
  isSideA,
}: {
  side: TradeBannerSide;
  opposingSide: TradeBannerSide;
  cashFromAToBLakh: number;
  isSideA: boolean;
}) {
  const hasPlayers = side.players.length > 0;
  const primaryColor = side.primaryColor || "#4F46E5";
  const secondaryColor = side.secondaryColor || "#0EA5E9";

  const cashPaidByThisSide = isSideA
    ? cashFromAToBLakh > 0
      ? cashFromAToBLakh
      : 0
    : cashFromAToBLakh < 0
      ? Math.abs(cashFromAToBLakh)
      : 0;

  return (
    <div
      className="relative flex flex-col justify-between overflow-hidden rounded-xl border border-slate-700/70 p-4"
      style={{
        background: `linear-gradient(135deg, ${primaryColor}33 0%, rgba(15, 23, 42, 0.92) 55%, ${secondaryColor}26 100%)`,
      }}
    >
      {/* Team Header & Crest */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <TeamLogoBadge
            code={side.teamShortName}
            name={side.teamName}
            logoUrl={side.teamLogoUrl}
            primaryColor={side.primaryColor}
            secondaryColor={side.secondaryColor}
            size="md"
          />
          <div className="min-w-0">
            <div className="truncate text-xs font-black uppercase tracking-wider text-white sm:text-sm">
              {side.teamName}
            </div>
            <div className="text-[11px] font-semibold text-slate-300">
              {hasPlayers
                ? `Outgoing to ${opposingSide.teamShortName}`
                : `Acquiring from ${opposingSide.teamShortName}`}
            </div>
          </div>
        </div>
      </div>

      {/* Traded Player Portrait(s) or Cash Acquirer */}
      {hasPlayers ? (
        <div className="mt-4 space-y-2.5">
          {side.players.map((p) => (
            <div
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/70 p-3 backdrop-blur-sm"
            >
              <div className="flex min-w-0 items-center gap-3">
                <PlayerAvatar
                  name={p.name}
                  imageUrl={p.imageUrl}
                  role={p.role}
                  overseas={p.overseas}
                  size="lg"
                />
                <div className="min-w-0">
                  <div className="truncate text-sm font-black text-white sm:text-base">
                    {p.name}
                  </div>
                  <div className="mt-0.5 text-[11px] font-medium text-slate-300">
                    {p.role} • {p.country}
                  </div>
                  <div className="mt-1 inline-flex items-center gap-1 rounded border border-indigo-400/40 bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-indigo-200">
                    <span>{p.fromTeamShortName}</span>
                    <span>→</span>
                    <span>{p.toTeamShortName}</span>
                  </div>
                </div>
              </div>

              <div className="shrink-0 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-right">
                <div className="text-[9px] font-bold uppercase tracking-wider text-emerald-200/80">
                  Trade Fee
                </div>
                <div className="text-sm font-black tabular-nums text-emerald-300">
                  {p.priceLakh > 0
                    ? formatRupeesFromLakh(p.priceLakh)
                    : "Retained"}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-dashed border-emerald-400/40 bg-slate-950/65 p-4">
          <div>
            <div className="text-xs font-black uppercase tracking-wider text-emerald-300">
              All-Cash Acquisition
            </div>
            <div className="mt-0.5 text-xs text-slate-300">
              {side.teamShortName} acquires{" "}
              {opposingSide.players.map((p) => p.name).join(", ")} for cash
            </div>
          </div>
          {cashPaidByThisSide > 0 && (
            <div className="shrink-0 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-right">
              <div className="text-[9px] font-bold uppercase tracking-wider text-emerald-200/80">
                Cash Paid
              </div>
              <div className="text-sm font-black tabular-nums text-emerald-300">
                {formatRupeesFromLakh(cashPaidByThisSide)}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function TradeSpotlightBanner({
  banner,
  nowMs,
}: TradeSpotlightBannerProps) {
  if (!banner || nowMs === null || !isTradeBannerActive(banner, nowMs)) {
    return null;
  }

  return (
    <section
      aria-label="Official Trade Announcement"
      className="mb-5 overflow-hidden rounded-2xl border border-indigo-400/45 bg-gradient-to-br from-slate-900/95 via-[#0b132b]/95 to-slate-950/95 shadow-[0_12px_40px_rgba(0,0,0,0.55)] backdrop-blur-md"
    >
      {/* Top Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 bg-slate-950/75 px-4 py-2.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-indigo-400/50 bg-indigo-500/20 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-indigo-200">
            <Sparkles className="h-3 w-3 text-amber-300" />
            Official IPL 2027 Trade
          </span>
          <h2 className="text-xs font-extrabold uppercase tracking-wide text-white sm:text-sm">
            {banner.headline}
          </h2>
        </div>

        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
          <Clock className="h-3 w-3 text-amber-400" />
          {formatRemainingWindow(banner.expiresAt, nowMs)}
        </span>
      </div>

      {/* Dual Split-Panel Trade Layout */}
      <div className="p-4 sm:p-5">
        <div className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-[1fr_auto_1fr]">
          <TradePanel
            side={banner.sideA}
            opposingSide={banner.sideB}
            cashFromAToBLakh={banner.cashFromAToBLakh}
            isSideA
          />

          <div className="flex items-center justify-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full border border-amber-400/60 bg-slate-950 text-amber-300 shadow-[0_0_24px_rgba(245,158,11,0.3)]">
              <ArrowLeftRight className="h-5 w-5" />
            </div>
          </div>

          <TradePanel
            side={banner.sideB}
            opposingSide={banner.sideA}
            cashFromAToBLakh={banner.cashFromAToBLakh}
            isSideA={false}
          />
        </div>

        {/* Summary & Cash Adjustment Footer */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-950/75 px-3.5 py-2 text-xs">
          <p className="font-medium text-slate-200">{banner.summary}</p>
          {banner.cashFromAToBLakh !== 0 && (
            <span className="shrink-0 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums text-emerald-300">
              {banner.cashFromAToBLakh > 0
                ? `${banner.sideA.teamShortName} → ${banner.sideB.teamShortName}: ${formatRupeesFromLakh(banner.cashFromAToBLakh)}`
                : `${banner.sideB.teamShortName} → ${banner.sideA.teamShortName}: ${formatRupeesFromLakh(Math.abs(banner.cashFromAToBLakh))}`}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
