"use client";

import React, { useEffect, useState } from "react";
import { Calendar, Clock, Trophy } from "lucide-react";

const SEASON_OPENER_MS = Date.parse("2027-03-27T19:30:00+05:30");
const SEASON_END_MS = Date.parse("2027-05-30T23:59:59+05:30");

interface SeasonCountdownBannerProps {
  onViewSchedule?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

function padTwo(val: number): string {
  return String(Math.max(0, val)).padStart(2, "0");
}

export function SeasonCountdownBanner({
  onViewSchedule,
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
          { label: "Hours", value: "--" },
          { label: "Mins", value: "--" },
          { label: "Secs", value: "--" },
        ]
      : [
          { label: "Days", value: padTwo(days) },
          { label: "Hours", value: padTwo(hours) },
          { label: "Mins", value: padTwo(minutes) },
          { label: "Secs", value: padTwo(seconds) },
        ];

  return (
    <section
      aria-label="IPL 2027 Season Countdown"
      className="relative mb-4 overflow-hidden rounded-2xl border border-amber-500/35 bg-gradient-to-r from-[#081226]/95 via-slate-900/90 to-[#0d1b38]/95 px-4 py-3.5 shadow-[0_10px_32px_rgba(0,0,0,0.45)] backdrop-blur-md sm:px-5 sm:py-4"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full bg-amber-500/10 blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-12 left-1/3 h-32 w-32 rounded-full bg-sky-500/10 blur-2xl"
      />

      <div className="relative flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Label, Title & Season Window */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300">
              <Trophy className="h-3 w-3 text-amber-400" />
              {isDuringSeason
                ? "IPL 2027 IS LIVE — MAR 27 TO MAY 30"
                : isAfterSeason
                  ? "IPL 2027 SEASON COMPLETE"
                  : "IPL 2027 SEASON OPENER"}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/35 bg-sky-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-200">
              <Calendar className="h-3 w-3 text-sky-300" />
              MAR 27 – MAY 30, 2027
            </span>
          </div>

          <p className="mt-1.5 text-xs font-medium text-slate-300 sm:text-sm">
            {isDuringSeason ? (
              <>
                Matchday coverage is active for{" "}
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

        {/* Right: Ticking Countdown Blocks + View Schedule Action */}
        <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-start lg:justify-end">
          {isBeforeOpener && (
            <div className="flex items-center gap-1.5 sm:gap-2">
              {units.map((unit) => (
                <div
                  key={unit.label}
                  className="flex min-w-[52px] flex-col items-center rounded-xl border border-slate-700/80 bg-slate-950/85 px-2.5 py-1.5 shadow-inner sm:min-w-[60px]"
                >
                  <span className="font-mono text-lg font-black leading-none tabular-nums text-amber-300 sm:text-xl">
                    {unit.value}
                  </span>
                  <span className="mt-1 text-[9px] font-bold uppercase tracking-wider text-slate-400">
                    {unit.label}
                  </span>
                </div>
              ))}
            </div>
          )}

          {!isBeforeOpener && (
            <div
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider ${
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
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-400/50 bg-sky-500/15 px-3.5 py-2 text-xs font-extrabold text-sky-200 transition hover:bg-sky-500/25 sm:min-h-0"
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>View Schedule</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
