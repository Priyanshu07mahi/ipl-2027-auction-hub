"use client";

import React, { useEffect, useState } from "react";
import { Calendar, Clock, Trophy } from "lucide-react";

const SEASON_OPENER_MS = Date.parse("2027-03-27T19:30:00+05:30");
const SEASON_END_MS = Date.parse("2027-05-30T23:59:59+05:30");

interface SeasonCountdownBannerProps {
  onViewSchedule?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  compact?: boolean;
}

function padTwo(val: number): string {
  return String(Math.max(0, val)).padStart(2, "0");
}

export function SeasonCountdownBanner({
  onViewSchedule,
  compact = false,
}: SeasonCountdownBannerProps) {
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    const initTimer = window.setTimeout(() => {
      setNowMs(Date.now());
    }, 0);
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, []);

  const isBeforeOpener = nowMs === null || nowMs < SEASON_OPENER_MS;
  const isDuringSeason =
    nowMs !== null && nowMs >= SEASON_OPENER_MS && nowMs <= SEASON_END_MS;
  const isAfterSeason = nowMs !== null && nowMs > SEASON_END_MS;

  const remainingMs =
    nowMs !== null && nowMs < SEASON_OPENER_MS
      ? Math.max(0, SEASON_OPENER_MS - nowMs)
      : 0;

  const totalSeconds = Math.floor(remainingMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const units =
    nowMs === null
      ? [
          { label: "Days", value: "--" },
          { label: "Hrs", value: "--" },
          { label: "Mins", value: "--" },
          { label: "Secs", value: "--" },
        ]
      : [
          { label: "Days", value: padTwo(days) },
          { label: "Hrs", value: padTwo(hours) },
          { label: "Mins", value: padTwo(minutes) },
          { label: "Secs", value: padTwo(seconds) },
        ];

  const statusPillText = isDuringSeason
    ? "IPL 2027 IS LIVE — MAR 27 TO MAY 30"
    : isAfterSeason
      ? "IPL 2027 SEASON COMPLETE"
      : "IPL 2027 SEASON OPENER";

  if (compact) {
    return (
      <section
        aria-label="IPL 2027 Season Countdown"
        className="relative mb-4 overflow-hidden rounded-xl border border-amber-500/35 bg-gradient-to-r from-[#070e20]/95 via-slate-900/90 to-[#0d1933]/95 px-3.5 py-2.5 shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-md sm:px-4"
      >
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/IPL-logo.png"
              alt="IPL 2027"
              className="h-7 w-auto shrink-0 object-contain"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-amber-300">
                  <Trophy className="h-2.5 w-2.5 text-amber-400" />
                  {statusPillText}
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-200">
                  MAR 27 – MAY 30, 2027
                </span>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-slate-300">
                {isBeforeOpener
                  ? "Season opener • Mar 27, 2027 at 7:30 PM IST"
                  : isDuringSeason
                    ? "IPL 2027 season window active"
                    : "IPL 2027 season concluded"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
            {isBeforeOpener ? (
              <div className="grid grid-cols-4 gap-1.5">
                {units.map((unit) => (
                  <div
                    key={unit.label}
                    className="flex min-w-[44px] items-baseline justify-center gap-0.5 rounded-lg border border-amber-400/25 bg-slate-950/85 px-2 py-1"
                  >
                    <span className="font-mono text-xs font-black tabular-nums text-amber-300 sm:text-sm">
                      {unit.value}
                    </span>
                    <span className="text-[9px] font-bold uppercase text-slate-400">
                      {unit.label[0]}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-extrabold uppercase text-emerald-300">
                <Clock className="h-3 w-3" />
                {statusPillText}
              </span>
            )}

            {onViewSchedule && (
              <button
                type="button"
                onClick={onViewSchedule}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-sky-400/45 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-200 transition hover:bg-sky-500/25"
              >
                <Calendar className="h-3 w-3" />
                <span>IPL Schedule</span>
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="IPL 2027 Season Countdown"
      className="relative mb-5 overflow-hidden rounded-2xl border border-amber-500/40 bg-[#060c1b] shadow-[0_14px_40px_rgba(0,0,0,0.6)]"
    >
      {/* Mobile & Tablet Top Stadium Artwork Header (< lg) */}
      <div className="relative h-28 w-full overflow-hidden sm:h-36 lg:hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/season-opener-banner.jpg"
          alt="IPL 2027 stadium trophy and cricket ball"
          className="h-full w-full object-cover object-[78%_center]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#060c1b]/95 via-[#060c1b]/55 to-transparent"
        />
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#060c1b] to-transparent"
        />

        <div className="absolute inset-0 flex flex-col justify-between p-3.5 sm:p-5">
          <div className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/IPL-logo.png"
              alt="IPL 2027"
              className="h-8 w-auto object-contain drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]"
            />
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-slate-950/75 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300 backdrop-blur-sm">
              <Trophy className="h-2.5 w-2.5 text-amber-400" />
              {statusPillText}
            </span>
          </div>

          <div>
            <div className="inline-flex items-center gap-1 rounded-md border border-sky-400/35 bg-slate-950/75 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-200 backdrop-blur-sm">
              <Calendar className="h-2.5 w-2.5 text-sky-300" />
              MAR 27 – MAY 30, 2027
            </div>
            <h2 className="mt-1 text-base font-black tracking-tight text-white drop-shadow sm:text-lg">
              {isDuringSeason
                ? "IPL 2027 Live Season Window"
                : isAfterSeason
                  ? "IPL 2027 Season Concluded"
                  : "First Ball • March 27, 7:30 PM IST"}
            </h2>
          </div>
        </div>
      </div>

      {/* Desktop Panoramic Stadium Background (lg+) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden lg:block"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/season-opener-banner.jpg"
          alt=""
          className="h-full w-full object-cover object-[85%_55%]"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#050a18] via-[#060c1b]/88 to-[#050a18]/25" />
      </div>

      {/* Content Area: Full-Width Symmetric Mobile Grid + Desktop Left-Aligned Showcase */}
      <div className="relative p-3.5 pt-1 sm:p-5 sm:pt-2 lg:grid lg:grid-cols-12 lg:items-center lg:gap-6 lg:p-6">
        <div className="space-y-3.5 lg:col-span-8">
          {/* Desktop Badges & Title (hidden on mobile because shown over top artwork strip) */}
          <div className="hidden lg:block">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/IPL-logo.png"
                alt="IPL 2027"
                className="h-9 w-auto object-contain drop-shadow"
              />
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/55 bg-amber-500/15 px-3 py-0.5 text-[11px] font-black uppercase tracking-wider text-amber-300">
                <Trophy className="h-3 w-3 text-amber-400" />
                {statusPillText}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-500/15 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-sky-200">
                <Calendar className="h-3 w-3 text-sky-300" />
                MAR 27 – MAY 30, 2027
              </span>
            </div>

            <p className="mt-2 text-sm font-medium text-slate-300">
              {isDuringSeason ? (
                <>
                  Matchday coverage is live for{" "}
                  <span className="font-bold text-white">
                    March 27 – May 30, 2027
                  </span>
                  .
                </>
              ) : isAfterSeason ? (
                <>
                  Season window{" "}
                  <span className="font-bold text-white">
                    March 27 – May 30, 2027
                  </span>{" "}
                  has concluded. Browse final squads, results, and points table.
                </>
              ) : (
                <>
                  Countdown to first ball on{" "}
                  <span className="font-bold text-white">
                    March 27, 2027 at 7:30 PM IST
                  </span>{" "}
                  <span className="text-slate-400">
                    (March 27 – May 30, 2027)
                  </span>
                </>
              )}
            </p>
          </div>

          {/* Mobile Subtitle */}
          {isAfterSeason && (
            <p className="text-xs text-slate-300 lg:hidden">
              Season window March 27 – May 30, 2027 has concluded. Browse final
              squads, results, and points table below.
            </p>
          )}

          {/* Countdown Grid + Action */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between lg:justify-start lg:gap-4">
            {isBeforeOpener ? (
              <div className="grid w-full grid-cols-4 gap-2 sm:w-auto sm:gap-2.5">
                {units.map((unit) => (
                  <div
                    key={unit.label}
                    className="flex flex-col items-center justify-center rounded-xl border border-amber-400/25 bg-slate-950/85 px-2 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md sm:min-w-[68px] sm:px-3"
                  >
                    <span className="font-mono text-xl font-black leading-none tabular-nums text-amber-300 sm:text-2xl">
                      {unit.value}
                    </span>
                    <span className="mt-1 text-[9px] font-extrabold uppercase tracking-wider text-slate-400">
                      {unit.label}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div
                className={`inline-flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-extrabold uppercase tracking-wider ${
                  isDuringSeason
                    ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-300"
                    : "border-slate-700 bg-slate-950/75 text-slate-300"
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                {isDuringSeason
                  ? "IPL 2027 IS LIVE — MAR 27 TO MAY 30"
                  : "IPL 2027 SEASON COMPLETE"}
              </div>
            )}

            {onViewSchedule && (
              <button
                type="button"
                onClick={onViewSchedule}
                className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-amber-400/60 bg-gradient-to-r from-amber-500/20 to-sky-500/20 px-4 py-2.5 text-xs font-extrabold text-white shadow-lg backdrop-blur-md transition hover:border-amber-300 hover:brightness-110 sm:w-auto lg:min-h-[56px] lg:px-5"
              >
                <Calendar className="h-4 w-4 text-amber-300" />
                <span>View Schedule</span>
              </button>
            )}
          </div>
        </div>

        {/* Desktop Right Spacer so Trophy & Cricket Ball stay unobstructed */}
        <div className="hidden lg:col-span-4 lg:block" aria-hidden="true" />
      </div>
    </section>
  );
}
