"use client";

import React, { useEffect } from "react";
import { Flame, Radio, Sparkles, X, Zap } from "lucide-react";

interface AcceleratedStartOverlayProps {
  startedAt: number | null;
  onDismiss: () => void;
}

export function AcceleratedStartOverlay({
  startedAt,
  onDismiss,
}: AcceleratedStartOverlayProps) {
  useEffect(() => {
    if (!startedAt) return;

    const timer = window.setTimeout(() => {
      onDismiss();
    }, 5000);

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
  }, [startedAt, onDismiss]);

  if (!startedAt) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Accelerated auction starts now"
      onClick={onDismiss}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-lg sm:p-4"
    >
      <div
        key={startedAt}
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-[92dvh] w-full max-w-[92vw] overflow-y-auto overflow-x-hidden rounded-3xl border border-orange-400/60 bg-gradient-to-br from-[#1f0c08] via-[#070b18] to-[#0a1d2e] p-5 text-center shadow-[0_0_80px_rgba(249,115,22,0.35),0_20px_60px_rgba(0,0,0,0.8)] sm:max-w-xl sm:p-9"
      >
        <div
          aria-hidden="true"
          className="animate-spotlight-spin pointer-events-none absolute -left-1/2 -top-1/2 h-[200%] w-[200%] opacity-25"
          style={{
            background:
              "conic-gradient(from 0deg, transparent 0deg 25deg, rgba(249,115,22,0.5) 35deg 55deg, transparent 65deg 140deg, rgba(56,189,248,0.45) 155deg 185deg, transparent 200deg 260deg, rgba(251,191,36,0.45) 275deg 300deg, transparent 315deg 360deg)",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-20 -top-20 h-56 w-56 rounded-full bg-orange-500/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-20 -right-20 h-56 w-56 rounded-full bg-cyan-500/25 blur-3xl"
        />

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss accelerated auction overlay"
          className="absolute right-4 top-4 z-10 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="relative">
          <div className="inline-flex items-center gap-2 rounded-full border border-orange-500/60 bg-orange-500/20 px-4 py-1 text-xs font-black uppercase tracking-[0.2em] text-orange-200 shadow-[0_0_24px_rgba(249,115,22,0.35)]">
            <Radio className="h-3.5 w-3.5 animate-pulse text-orange-400" />
            <span>ACCELERATED ROUND LIVE</span>
          </div>

          <div className="mx-auto mt-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-orange-400/50 bg-gradient-to-br from-orange-500/25 to-cyan-500/25 text-orange-300 shadow-lg">
            <Flame className="animate-hammer-drop h-8 w-8" />
          </div>

          <h2 className="animate-stamp-pop mt-5 bg-gradient-to-r from-white via-orange-200 to-amber-400 bg-clip-text text-3xl font-black uppercase tracking-tight text-transparent sm:text-5xl">
            ACCELERATED AUCTION STARTS NOW
          </h2>

          <p className="mt-3 inline-flex flex-wrap items-center justify-center gap-1.5 text-xs font-bold text-cyan-200 sm:text-sm">
            <Zap className="h-4 w-4 text-orange-400" />
            <span>
              Rapid-Fire Recall • Unsold Players &amp; Surprise Late Additions
            </span>
            <Sparkles className="h-4 w-4 text-amber-400" />
          </p>

          <p className="mt-4 text-[11px] text-slate-400">
            Click anywhere or press{" "}
            <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
              Esc
            </kbd>{" "}
            to continue watching
          </p>

          <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90">
            <div className="animate-auction-start-progress h-full rounded-full bg-gradient-to-r from-orange-400 via-amber-400 to-cyan-400" />
          </div>
        </div>
      </div>
    </div>
  );
}
