"use client";

import React, { useEffect } from "react";
import { Gavel, Globe, X, XCircle } from "lucide-react";
import { formatRupeesFromLakh } from "@/lib/formatters";
import { LiveAuctionDoc, TeamDoc } from "@/types/ipl";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { TeamLogoBadge } from "@/components/TeamLogoBadge";

export interface HammerCelebrationEvent {
  key: string;
  liveState: LiveAuctionDoc;
}

interface HammerCelebrationOverlayProps {
  event: HammerCelebrationEvent | null;
  teams: TeamDoc[];
  onDismiss: () => void;
}

const CONFETTI_PARTICLES = [
  { tx: "-145px", ty: "-120px", rot: "-140deg", delay: "0ms" },
  { tx: "-95px", ty: "-155px", rot: "120deg", delay: "40ms" },
  { tx: "-40px", ty: "-170px", rot: "-95deg", delay: "80ms" },
  { tx: "45px", ty: "-165px", rot: "130deg", delay: "30ms" },
  { tx: "105px", ty: "-145px", rot: "-115deg", delay: "60ms" },
  { tx: "155px", ty: "-110px", rot: "160deg", delay: "90ms" },
  { tx: "-170px", ty: "-20px", rot: "90deg", delay: "50ms" },
  { tx: "175px", ty: "-25px", rot: "-125deg", delay: "70ms" },
  { tx: "-140px", ty: "95px", rot: "145deg", delay: "110ms" },
  { tx: "-75px", ty: "135px", rot: "-160deg", delay: "45ms" },
  { tx: "85px", ty: "130px", rot: "115deg", delay: "85ms" },
  { tx: "150px", ty: "90px", rot: "-90deg", delay: "65ms" },
];

export function HammerCelebrationOverlay({
  event,
  teams,
  onDismiss,
}: HammerCelebrationOverlayProps) {
  useEffect(() => {
    if (!event) return;

    const timer = window.setTimeout(() => {
      onDismiss();
    }, 4500);

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onDismiss();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [event, onDismiss]);

  if (!event) return null;

  const { liveState } = event;
  const isSold = liveState.status === "SOLD";
  const winningTeam = liveState.leadingTeam
    ? teams.find((t) => t.code === liveState.leadingTeam) ?? null
    : null;

  const primaryGlow = isSold
    ? winningTeam?.primaryColor ?? "#10B981"
    : "#E11D48";
  const secondaryGlow = isSold
    ? winningTeam?.secondaryColor ?? "#F59E0B"
    : "#475569";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={
        isSold
          ? `${liveState.playerName ?? "Player"} sold`
          : `${liveState.playerName ?? "Player"} unsold`
      }
      onClick={onDismiss}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-md sm:p-4"
    >
      <div
        key={event.key}
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-[92dvh] w-full max-w-[92vw] overflow-y-auto overflow-x-hidden rounded-3xl border bg-[#060b18]/95 p-5 text-center shadow-2xl sm:max-w-lg sm:p-8"
        style={{
          borderColor: `${primaryGlow}AA`,
          boxShadow: `0 0 65px ${primaryGlow}40, 0 20px 50px rgba(0,0,0,0.75)`,
        }}
      >
        {/* Ambient Team/Status Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-16 -top-16 h-48 w-48 rounded-full opacity-35 blur-3xl"
          style={{ backgroundColor: primaryGlow }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 -right-16 h-48 w-48 rounded-full opacity-30 blur-3xl"
          style={{ backgroundColor: secondaryGlow }}
        />

        {/* Confetti / Spark Burst Particles for SOLD */}
        {isSold && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
          >
            {CONFETTI_PARTICLES.map((p, idx) => (
              <span
                key={idx}
                className="animate-spark-burst absolute block h-2.5 w-2.5 rounded-sm"
                style={
                  {
                    backgroundColor:
                      idx % 3 === 0
                        ? primaryGlow
                        : idx % 3 === 1
                          ? secondaryGlow
                          : "#FDE68A",
                    animationDelay: p.delay,
                    "--tx": p.tx,
                    "--ty": p.ty,
                    "--rot": p.rot,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss hammer overlay"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Animated Gavel / Unsold Icon */}
        <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-white/15 bg-slate-900/90 shadow-lg">
          {isSold ? (
            <Gavel
              className="animate-hammer-drop h-8 w-8"
              style={{ color: "#FBBF24" }}
            />
          ) : (
            <XCircle className="animate-hammer-drop h-8 w-8 text-rose-400" />
          )}
        </div>

        {/* SOLD! / UNSOLD Stamp */}
        <div className="mt-4 flex justify-center">
          <span
            className={`animate-stamp-pop inline-block rounded-xl border-2 px-5 py-1.5 text-2xl font-black uppercase tracking-[0.18em] shadow-lg sm:text-3xl ${
              isSold
                ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                : "border-rose-400 bg-rose-500/20 text-rose-300"
            }`}
          >
            {isSold ? "SOLD!" : "UNSOLD"}
          </span>
        </div>

        {/* Player Spotlight */}
        <div className="mt-5 flex flex-col items-center">
          <div
            className="rounded-full border-2 p-1"
            style={{ borderColor: primaryGlow }}
          >
            <PlayerAvatar
              name={liveState.playerName ?? "Player"}
              imageUrl={liveState.imageUrl}
              role={liveState.role}
              overseas={liveState.overseas}
              size="lg"
            />
          </div>

          <h2 className="mt-3 text-2xl font-black tracking-tight text-white sm:text-3xl">
            {liveState.playerName}
          </h2>
          <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-slate-400">
            <span>{liveState.role ?? "Player"}</span>
            <span>•</span>
            <span className="inline-flex items-center gap-1">
              {liveState.overseas && (
                <Globe className="h-3 w-3 text-sky-400" />
              )}
              {liveState.country ?? "India"}
            </span>
          </p>
        </div>

        {/* Result Banner */}
        {isSold ? (
          <div
            className="mt-5 rounded-2xl border p-4"
            style={{
              borderColor: `${primaryGlow}88`,
              background: `linear-gradient(135deg, ${primaryGlow}33, rgba(15,23,42,0.9))`,
            }}
          >
            <div className="text-[11px] font-extrabold uppercase tracking-[0.15em] text-amber-300">
              SOLD TO {winningTeam?.name ?? liveState.leadingTeam ?? "FRANCHISE"}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
              {winningTeam && (
                <TeamLogoBadge
                  code={winningTeam.shortName}
                  name={winningTeam.name}
                  logoUrl={winningTeam.logoUrl}
                  primaryColor={winningTeam.primaryColor}
                  secondaryColor={winningTeam.secondaryColor}
                  size="md"
                />
              )}
              <span className="text-3xl font-black tabular-nums text-emerald-400 sm:text-4xl">
                {formatRupeesFromLakh(liveState.currentBidLakh)}
              </span>
            </div>
          </div>
        ) : (
          <div className="mt-5 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4">
            <div className="text-xs font-extrabold uppercase tracking-wider text-rose-300">
              NO BIDS • MOVES TO ACCELERATED POOL
            </div>
            <div className="mt-1 text-sm font-bold text-slate-300">
              Base Price: {formatRupeesFromLakh(liveState.basePriceLakh)}
            </div>
          </div>
        )}

        <p className="mt-4 text-[11px] text-slate-500">
          Click anywhere or press <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">Esc</kbd> to dismiss
        </p>

        {/* 4.5s Auto-Dismiss Progress Bar */}
        <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="animate-hammer-progress h-full rounded-full"
            style={{
              background: isSold
                ? `linear-gradient(90deg, ${primaryGlow}, ${secondaryGlow})`
                : "#F43F5E",
            }}
          />
        </div>
      </div>
    </div>
  );
}
