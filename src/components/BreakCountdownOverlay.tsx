"use client";

import React, { useEffect, useRef, useState } from "react";
import { Coffee, Play, Timer } from "lucide-react";
import { auth, db } from "@/lib/firebase";
import { resumeAuctionFromBreak } from "@/lib/auctionEngine";
import { LiveAuctionDoc } from "@/types/ipl";

interface BreakCountdownOverlayProps {
  liveState: LiveAuctionDoc | null;
}

export function formatCountdownMmSs(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function BreakCountdownOverlay({
  liveState,
}: BreakCountdownOverlayProps) {
  const breakInfo = liveState?.breakInfo;
  const isBreakActive =
    liveState?.status === "BREAK" && Boolean(breakInfo?.active);

  const [nowMs, setNowMs] = useState<number | null>(null);
  const autoResumedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isBreakActive || !breakInfo) return;

    const tick = () => {
      const current = Date.now();
      setNowMs(current);

      if (current >= breakInfo.endsAt) {
        const breakKey = `${breakInfo.startedAt}-${breakInfo.endsAt}`;
        if (
          db &&
          auth?.currentUser &&
          autoResumedKeyRef.current !== breakKey
        ) {
          autoResumedKeyRef.current = breakKey;
          void resumeAuctionFromBreak(db);
        }
      }
    };

    const immediate = window.setTimeout(tick, 0);
    const interval = window.setInterval(tick, 500);

    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(interval);
    };
  }, [isBreakActive, breakInfo]);

  if (!isBreakActive || !breakInfo) {
    return null;
  }

  const effectiveNow = nowMs ?? breakInfo.startedAt;
  const totalDurationMs = Math.max(
    1000,
    breakInfo.endsAt - breakInfo.startedAt
  );
  const remainingMs = Math.max(0, breakInfo.endsAt - effectiveNow);
  const remainingPct = Math.min(
    100,
    Math.max(0, (remainingMs / totalDurationMs) * 100)
  );

  // Cleanly transition out once countdown hits 00:00
  if (remainingMs <= 0) {
    return null;
  }

  return (
    <section
      aria-live="polite"
      className="relative mb-4 overflow-hidden rounded-2xl border border-cyan-400/50 bg-gradient-to-br from-[#071529]/95 via-slate-900/95 to-[#081224]/95 p-5 shadow-[0_0_50px_rgba(34,211,238,0.18)] backdrop-blur-xl sm:p-6"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-20 -top-20 h-56 w-56 rounded-full bg-cyan-500/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-20 -right-20 h-56 w-56 rounded-full bg-amber-500/15 blur-3xl"
      />

      <div className="relative flex flex-col items-center justify-between gap-5 sm:flex-row">
        <div className="flex items-center gap-4 text-center sm:text-left">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-cyan-400/40 bg-cyan-500/15 text-cyan-300 shadow-lg">
            <Coffee className="h-7 w-7 animate-pulse" />
          </div>
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-amber-300">
              <Play className="h-2.5 w-2.5 animate-pulse" />
              BREAK CONTINUING — AUCTION RESUMES SHORTLY
            </div>
            <h2 className="mt-2 text-2xl font-black uppercase tracking-wide text-white sm:text-3xl">
              {breakInfo.label || "AUCTION BREAK"}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Scheduled {breakInfo.durationMinutes}-minute interval • Broadcast
              returns automatically when timer ends
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-center rounded-2xl border border-cyan-400/35 bg-slate-950/85 px-6 py-3.5 shadow-inner sm:min-w-[190px]">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-cyan-300">
            <Timer className="h-3.5 w-3.5" />
            Resumes In
          </div>
          <div className="mt-1 font-mono text-4xl font-black tabular-nums tracking-tight text-white sm:text-5xl">
            {formatCountdownMmSs(remainingMs)}
          </div>
        </div>
      </div>

      {/* Smooth Elapsed / Remaining Progress Bar */}
      <div className="relative mt-5">
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800/90">
          <div
            className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 to-amber-400 transition-all duration-500 ease-linear"
            style={{ width: `${remainingPct}%` }}
          />
        </div>
      </div>
    </section>
  );
}
