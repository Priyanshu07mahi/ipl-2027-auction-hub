"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  Award,
  BarChart3,
  Calendar,
  Clock,
  Flag,
  Info,
  MapPin,
  Radio,
  RotateCcw,
  Shield,
  Sparkles,
  Trophy,
  Users,
  Wallet,
  X,
} from "lucide-react";
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import {
  buildMatchComparisonGraphs,
  buildMatchPlayerAvatarLookup,
  buildProjectedScoreLadder,
  computeBatterStrikeRate,
  computeBowlerEconomy,
  computeInningsRunRate,
  computeNextSeriesState,
  computePlayingXIChanges,
  computeSecondInningsChaseMetrics,
  deriveFallOfWicketsFromInnings,
  deriveInningsExtrasTotal,
  derivePartnershipsFromInnings,
  derivePowerplaysFromInnings,
  enrichMatchesWithSeriesMediaAndDefaults,
  formatDismissalDisplay,
  formatFielderDismissalLabel,
  formatPowerplayOversRange,
  getFormatProjectionConfig,
  getMatchSeriesSlug,
  resolveCanonicalTour,
  getMaxInningsOvers,
  getPlayerInitials,
  isIndiaCricketMatch,
  isMatchWinnerBannerVisible,
  isSameCricketer,
  isSeriesWinnerBannerVisible,
  mergeCommentaryFeed,
  OFFICIAL_SEEDED_CRICKET_MATCHES,
  oversStringToTotalBalls,
  resolveEffectiveMatchStatus,
  isCelebrationExpired,
  sortFallOfWicketsEntries,
  validatePartnershipsIntegrity,
} from "@/lib/matchesEngine";
import {
  CricketFormat,
  CricketMatchDoc,
  MatchCelebrationEvent,
  MatchCelebrationKind,
  MatchDroppedCatchEvent,
  MatchDrsReviewEvent,
  MatchInningsSnapshot,
  MatchSquadMember,
  MatchThirdUmpireReview,
  ThirdUmpireReviewReason,
} from "@/types/matches";
import { TradeBannerDoc } from "@/types/ipl";
import { PortalNavMenu } from "@/components/PortalNavMenu";
import { SeasonCountdownBanner } from "@/components/SeasonCountdownBanner";
import { TradeSpotlightBanner } from "@/components/TradeSpotlightBanner";
import {
  CommentaryWalletFilter,
  LiveCommentaryWalletDrawer,
} from "@/components/LiveCommentaryWallet";

type DetailTab = "live" | "summary" | "scorecard" | "squads" | "graphs";

function ordinalInningsLabel(num: number): string {
  if (num === 1) return "1st Inn";
  if (num === 2) return "2nd Inn";
  if (num === 3) return "3rd Inn";
  return `${num}th Inn`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function PersonAvatar({
  name,
  avatarUrl,
  accent = "emerald",
}: {
  name: string;
  avatarUrl?: string;
  accent?: "emerald" | "sky" | "slate";
}) {
  const [imgErr, setImgErr] = useState(false);
  if (avatarUrl?.trim() && !imgErr) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl.trim()}
        alt={name}
        onError={() => setImgErr(true)}
        className="h-9 w-9 shrink-0 rounded-full border border-slate-700 bg-slate-900 object-cover"
      />
    );
  }
  const tone =
    accent === "sky"
      ? "border-sky-500/40 bg-sky-500/15 text-sky-200"
      : accent === "slate"
        ? "border-slate-700 bg-slate-800 text-slate-300"
        : "border-emerald-500/40 bg-emerald-500/15 text-emerald-200";
  return (
    <div
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-[11px] font-black ${tone}`}
    >
      {getInitials(name)}
    </div>
  );
}

function MatchGraphsSection({ match }: { match: CricketMatchDoc }) {
  const [graphMode, setGraphMode] = useState<
    "manhattan" | "worm" | "wickets" | "runrate" | "phases"
  >("manhattan");
  const [activeOver, setActiveOver] = useState<number | null>(null);
  const [customRangeEnabled, setCustomRangeEnabled] = useState(false);
  const [customStartOver, setCustomStartOver] = useState(11);
  const [customEndOver, setCustomEndOver] = useState(14);

  const graphs = useMemo(
    () =>
      buildMatchComparisonGraphs(
        match,
        customRangeEnabled
          ? {
              customPhaseRanges: [
                {
                  id: "custom-focus",
                  label: `Focus (${Math.min(customStartOver, customEndOver)}–${Math.max(customStartOver, customEndOver)})`,
                  start: Math.min(customStartOver, customEndOver),
                  end: Math.max(customStartOver, customEndOver),
                },
              ],
            }
          : undefined
      ),
    [match, customRangeEnabled, customStartOver, customEndOver]
  );
  const selectedOver =
    activeOver && activeOver >= 1 && activeOver <= graphs.maxOver
      ? activeOver
      : graphs.maxOver > 0
        ? graphs.maxOver
        : null;

  const selectedManhattan =
    selectedOver !== null
      ? graphs.manhattan[selectedOver - 1] ?? null
      : null;
  const selectedWorm =
    selectedOver !== null ? graphs.worm[selectedOver - 1] ?? null : null;
  const selectedWicket =
    selectedOver !== null
      ? graphs.wicketsBar[selectedOver - 1] ?? null
      : null;
  const selectedRr =
    selectedOver !== null ? graphs.runRate[selectedOver - 1] ?? null : null;

  if (graphs.maxOver === 0) {
    return (
      <section className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/65 p-8 text-center text-xs text-slate-400">
        No innings overs, ball logs, FOW entries, or over checkpoints recorded
        yet. Auto-generated Manhattan, Worm, Wickets, Run Rate, and Phase
        comparison charts will appear here as soon as play begins.
      </section>
    );
  }

  const svgWidth = 720;
  const svgHeight = 250;
  const padLeft = 42;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 30;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;

  const xForOver = (ov: number) => {
    if (graphs.maxOver <= 1) return padLeft + plotW / 2;
    return padLeft + ((ov - 1) / (graphs.maxOver - 1)) * plotW;
  };
  const yForValue = (val: number, maxVal: number) => {
    const safeMax = Math.max(1, maxVal);
    return padTop + plotH - (Math.max(0, val) / safeMax) * plotH;
  };

  const buildPolylinePoints = (
    coords: Array<{ ov: number; val: number | null }>,
    maxVal: number
  ) =>
    coords
      .filter((c): c is { ov: number; val: number } => c.val !== null)
      .map((c) => `${xForOver(c.ov).toFixed(1)},${yForValue(c.val, maxVal).toFixed(1)}`)
      .join(" ");

  const xTickStep =
    graphs.maxOver <= 12 ? 1 : graphs.maxOver <= 25 ? 2 : 5;
  const xTicks: number[] = [];
  for (let ov = 1; ov <= graphs.maxOver; ov += 1) {
    if (ov === 1 || ov === graphs.maxOver || ov % xTickStep === 0) {
      xTicks.push(ov);
    }
  }

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-slate-800/85 bg-slate-900/75 p-4 backdrop-blur-md sm:p-5">
        {/* Header & Switcher */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-white">
              <BarChart3 className="h-4 w-4 text-amber-400" />
              <span>Match Comparison Auto-Graphs</span>
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Auto-derived from innings logs, over checkpoints, and fall of
              wickets.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "manhattan", label: "Manhattan" },
                { id: "worm", label: "Worm" },
                { id: "wickets", label: "Wickets Bar" },
                { id: "runrate", label: "Run Rate" },
                { id: "phases", label: "Phase Bars" },
              ] as const
            ).map((tab) => {
              const active = graphMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setGraphMode(tab.id)}
                  className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-extrabold transition ${
                    active
                      ? "border-amber-400 bg-amber-500/20 text-amber-200"
                      : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Team Crest Legend & Estimation Indicator */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-y border-slate-800/80 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-2 font-bold text-sky-200">
              <MatchTeamLogo
                code={graphs.teamACode}
                logoUrl={match.teamALogoUrl}
                tone="sky"
                sizeClass="h-6 w-6 text-[9px]"
              />
              <span className="h-2.5 w-2.5 rounded-sm bg-sky-400" />
              <span>
                {graphs.teamACode}
                {!graphs.hasTeamA ? " (Yet to bat)" : ""}
              </span>
            </span>

            <span className="inline-flex items-center gap-2 font-bold text-amber-200">
              <MatchTeamLogo
                code={graphs.teamBCode}
                logoUrl={match.teamBLogoUrl}
                tone="amber"
                sizeClass="h-6 w-6 text-[9px]"
              />
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" />
              <span>
                {graphs.teamBCode}
                {!graphs.hasTeamB ? " (Yet to bat)" : ""}
              </span>
            </span>

            {(graphMode === "manhattan" ||
              graphMode === "worm" ||
              graphMode === "wickets") && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-300">
                <span className="h-2.5 w-2.5 rounded-full border border-white bg-rose-500" />
                Wicket
              </span>
            )}
            {graphMode === "runrate" && graphs.targetRuns && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-300">
                <span className="inline-block w-4 border-t-2 border-dashed border-rose-400" />
                Req RR (Target {graphs.targetRuns})
              </span>
            )}
          </div>

          {(graphs.hasEstimatedTeamA || graphs.hasEstimatedTeamB) && (
            <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-[10px] font-bold text-slate-300">
              Partial / checkpoint-interpolated overs marked dashed
            </span>
          )}
        </div>

        {/* Interactive Over Inspector */}
        {graphMode !== "phases" && selectedOver !== null && (
          <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/75 px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs font-black text-white">
                Over {selectedOver} Breakdown
              </span>
              <div className="flex flex-wrap items-center gap-3 text-[11px]">
                {selectedManhattan?.teamARuns !== null && selectedManhattan && (
                  <span className="font-bold text-sky-300">
                    {graphs.teamACode}: {selectedManhattan.teamARuns}r
                    {selectedManhattan.teamAWickets > 0
                      ? ` • ${selectedManhattan.teamAWickets}w`
                      : ""}
                    {selectedWorm?.teamACumRuns !== null && selectedWorm
                      ? ` (${selectedWorm.teamACumRuns}/${selectedWicket?.teamACumWickets ?? 0})`
                      : ""}
                    {selectedRr?.teamACrr !== null && selectedRr
                      ? ` • CRR ${selectedRr.teamACrr.toFixed(2)}`
                      : ""}
                    {selectedManhattan.teamAEstimated ? " ~est" : ""}
                  </span>
                )}
                {selectedManhattan?.teamBRuns !== null && selectedManhattan && (
                  <span className="font-bold text-amber-300">
                    {graphs.teamBCode}: {selectedManhattan.teamBRuns}r
                    {selectedManhattan.teamBWickets > 0
                      ? ` • ${selectedManhattan.teamBWickets}w`
                      : ""}
                    {selectedWorm?.teamBCumRuns !== null && selectedWorm
                      ? ` (${selectedWorm.teamBCumRuns}/${selectedWicket?.teamBCumWickets ?? 0})`
                      : ""}
                    {selectedRr?.teamBCrr !== null && selectedRr
                      ? ` • CRR ${selectedRr.teamBCrr.toFixed(2)}`
                      : ""}
                    {selectedManhattan.teamBEstimated ? " ~est" : ""}
                  </span>
                )}
                {typeof selectedRr?.requiredRr === "number" && (
                  <span className="font-bold text-rose-300">
                    Req RR: {selectedRr.requiredRr.toFixed(2)}
                  </span>
                )}
              </div>
            </div>
            {((selectedManhattan?.teamAFow.length ?? 0) > 0 ||
              (selectedManhattan?.teamBFow.length ?? 0) > 0) && (
              <div className="mt-1.5 flex flex-wrap gap-2 border-t border-slate-800/80 pt-1.5 text-[11px]">
                {selectedManhattan?.teamAFow.map((f, idx) => (
                  <span
                    key={`fa-${idx}`}
                    className="rounded border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-sky-200"
                  >
                    {graphs.teamACode} Wkt: {f.player} ({f.score}, {f.over} ov)
                  </span>
                ))}
                {selectedManhattan?.teamBFow.map((f, idx) => (
                  <span
                    key={`fb-${idx}`}
                    className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-amber-200"
                  >
                    {graphs.teamBCode} Wkt: {f.player} ({f.score}, {f.over} ov)
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* GRAPH 1: MANHATTAN */}
        {graphMode === "manhattan" && (
          <div className="mt-4 overflow-x-auto pb-2">
            <div
              className="flex items-end gap-1.5 rounded-xl border border-slate-800/80 bg-slate-950/75 px-3 pb-3 pt-7"
              style={{ minWidth: `${Math.max(520, graphs.maxOver * 24)}px` }}
            >
              {graphs.manhattan.map((pt) => {
                const isSel = selectedOver === pt.over;
                const aHeight =
                  pt.teamARuns !== null
                    ? Math.max(
                        pt.teamARuns > 0 ? 8 : 2,
                        Math.round((pt.teamARuns / graphs.maxPerOverRuns) * 140)
                      )
                    : 0;
                const bHeight =
                  pt.teamBRuns !== null
                    ? Math.max(
                        pt.teamBRuns > 0 ? 8 : 2,
                        Math.round((pt.teamBRuns / graphs.maxPerOverRuns) * 140)
                      )
                    : 0;
                return (
                  <button
                    key={`man-${pt.over}`}
                    type="button"
                    onMouseEnter={() => setActiveOver(pt.over)}
                    onClick={() => setActiveOver(pt.over)}
                    className={`group flex flex-1 cursor-pointer flex-col items-center rounded-lg px-0.5 py-1 transition ${
                      isSel ? "bg-slate-800/75 ring-1 ring-amber-400/40" : "hover:bg-slate-900/80"
                    }`}
                  >
                    <div className="flex h-[156px] items-end justify-center gap-0.5">
                      {pt.teamARuns !== null && (
                        <div className="flex flex-col items-center">
                          {pt.teamAWickets > 0 && (
                            <div className="mb-1 flex flex-col gap-0.5">
                              {Array.from({
                                length: Math.min(3, pt.teamAWickets),
                              }).map((_, wi) => (
                                <span
                                  key={`aw-${wi}`}
                                  className="h-2 w-2 rounded-full border border-white bg-rose-500"
                                />
                              ))}
                            </div>
                          )}
                          <div
                            className={`w-2.5 rounded-t transition-all sm:w-3 ${
                              pt.teamAEstimated
                                ? "border border-dashed border-sky-300 bg-sky-400/45"
                                : "bg-sky-400"
                            }`}
                            style={{ height: `${aHeight}px` }}
                          />
                        </div>
                      )}
                      {pt.teamBRuns !== null && (
                        <div className="flex flex-col items-center">
                          {pt.teamBWickets > 0 && (
                            <div className="mb-1 flex flex-col gap-0.5">
                              {Array.from({
                                length: Math.min(3, pt.teamBWickets),
                              }).map((_, wi) => (
                                <span
                                  key={`bw-${wi}`}
                                  className="h-2 w-2 rounded-full border border-white bg-rose-500"
                                />
                              ))}
                            </div>
                          )}
                          <div
                            className={`w-2.5 rounded-t transition-all sm:w-3 ${
                              pt.teamBEstimated
                                ? "border border-dashed border-amber-300 bg-amber-400/45"
                                : "bg-amber-400"
                            }`}
                            style={{ height: `${bHeight}px` }}
                          />
                        </div>
                      )}
                    </div>
                    <span className="mt-1.5 font-mono text-[10px] font-bold text-slate-400 group-hover:text-white">
                      {pt.over}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* GRAPH 2: WORM */}
        {graphMode === "worm" && (
          <div className="mt-4 overflow-x-auto">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="h-auto w-full min-w-[480px] rounded-xl border border-slate-800/80 bg-slate-950/75"
              role="img"
              aria-label="Worm cumulative runs comparison chart"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                const val = Math.round(graphs.maxCumRuns * frac);
                const y = yForValue(val, graphs.maxCumRuns);
                return (
                  <g key={`wg-${frac}`}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={svgWidth - padRight}
                      y2={y}
                      stroke="#1e293b"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={padLeft - 6}
                      y={y + 3}
                      textAnchor="end"
                      fill="#94a3b8"
                      fontSize="10"
                      fontFamily="monospace"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {xTicks.map((ov) => {
                const x = xForOver(ov);
                return (
                  <text
                    key={`wx-${ov}`}
                    x={x}
                    y={svgHeight - 8}
                    textAnchor="middle"
                    fill="#94a3b8"
                    fontSize="10"
                    fontFamily="monospace"
                  >
                    {ov}
                  </text>
                );
              })}

              {selectedOver !== null && (
                <line
                  x1={xForOver(selectedOver)}
                  y1={padTop}
                  x2={xForOver(selectedOver)}
                  y2={svgHeight - padBottom}
                  stroke="#fbbf24"
                  strokeOpacity="0.45"
                  strokeDasharray="4 3"
                />
              )}

              {graphs.hasTeamA && (
                <polyline
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="2.75"
                  strokeDasharray={graphs.hasEstimatedTeamA ? "6 3" : undefined}
                  points={buildPolylinePoints(
                    graphs.worm.map((p) => ({ ov: p.over, val: p.teamACumRuns })),
                    graphs.maxCumRuns
                  )}
                />
              )}
              {graphs.hasTeamB && (
                <polyline
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth="2.75"
                  strokeDasharray={graphs.hasEstimatedTeamB ? "6 3" : undefined}
                  points={buildPolylinePoints(
                    graphs.worm.map((p) => ({ ov: p.over, val: p.teamBCumRuns })),
                    graphs.maxCumRuns
                  )}
                />
              )}

              {graphs.worm.map((pt) => {
                const x = xForOver(pt.over);
                return (
                  <g
                    key={`wn-${pt.over}`}
                    onMouseEnter={() => setActiveOver(pt.over)}
                    onClick={() => setActiveOver(pt.over)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={x - 8}
                      y={padTop}
                      width={16}
                      height={plotH}
                      fill="transparent"
                    />
                    {pt.teamACumRuns !== null && pt.teamAWickets > 0 && (
                      <circle
                        cx={x}
                        cy={yForValue(pt.teamACumRuns, graphs.maxCumRuns)}
                        r={4.5}
                        fill="#f43f5e"
                        stroke="#ffffff"
                        strokeWidth="1.5"
                      />
                    )}
                    {pt.teamBCumRuns !== null && pt.teamBWickets > 0 && (
                      <circle
                        cx={x}
                        cy={yForValue(pt.teamBCumRuns, graphs.maxCumRuns)}
                        r={4.5}
                        fill="#f43f5e"
                        stroke="#ffffff"
                        strokeWidth="1.5"
                      />
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        )}

        {/* GRAPH 3: WICKETS BAR */}
        {graphMode === "wickets" && (
          <div className="mt-4 space-y-3">
            <div className="overflow-x-auto pb-2">
              <div
                className="flex items-end gap-1.5 rounded-xl border border-slate-800/80 bg-slate-950/75 px-3 pb-3 pt-6"
                style={{ minWidth: `${Math.max(520, graphs.maxOver * 24)}px` }}
              >
                {graphs.wicketsBar.map((pt) => {
                  const isSel = selectedOver === pt.over;
                  const aH =
                    pt.teamAWickets > 0
                      ? Math.max(
                          22,
                          Math.round(
                            (pt.teamAWickets / graphs.maxOverWickets) * 116
                          )
                        )
                      : 0;
                  const bH =
                    pt.teamBWickets > 0
                      ? Math.max(
                          22,
                          Math.round(
                            (pt.teamBWickets / graphs.maxOverWickets) * 116
                          )
                        )
                      : 0;
                  return (
                    <button
                      key={`wb-${pt.over}`}
                      type="button"
                      onMouseEnter={() => setActiveOver(pt.over)}
                      onClick={() => setActiveOver(pt.over)}
                      className={`group flex flex-1 cursor-pointer flex-col items-center rounded-lg px-0.5 py-1 transition ${
                        isSel
                          ? "bg-slate-800/75 ring-1 ring-rose-400/45"
                          : "hover:bg-slate-900/80"
                      }`}
                    >
                      <div className="flex h-[132px] items-end justify-center gap-0.5">
                        {graphs.hasTeamA && pt.teamACumWickets !== null && (
                          <div className="flex flex-col items-center">
                            {pt.teamAMaiden && (
                              <span
                                title={`${graphs.teamACode} maiden over`}
                                className="mb-1 rounded bg-emerald-500/20 px-1 text-[8px] font-black text-emerald-300"
                              >
                                M
                              </span>
                            )}
                            {aH > 0 ? (
                              <div
                                className="flex w-3 items-start justify-center rounded-t bg-sky-400 pt-0.5 text-[9px] font-black text-slate-950"
                                style={{ height: `${aH}px` }}
                              >
                                {pt.teamAWickets}
                              </div>
                            ) : (
                              <div className="h-[2px] w-3 bg-slate-800" />
                            )}
                          </div>
                        )}
                        {graphs.hasTeamB && pt.teamBCumWickets !== null && (
                          <div className="flex flex-col items-center">
                            {pt.teamBMaiden && (
                              <span
                                title={`${graphs.teamBCode} maiden over`}
                                className="mb-1 rounded bg-emerald-500/20 px-1 text-[8px] font-black text-emerald-300"
                              >
                                M
                              </span>
                            )}
                            {bH > 0 ? (
                              <div
                                className="flex w-3 items-start justify-center rounded-t bg-amber-400 pt-0.5 text-[9px] font-black text-slate-950"
                                style={{ height: `${bH}px` }}
                              >
                                {pt.teamBWickets}
                              </div>
                            ) : (
                              <div className="h-[2px] w-3 bg-slate-800" />
                            )}
                          </div>
                        )}
                      </div>
                      <span className="mt-1.5 font-mono text-[10px] font-bold text-slate-400 group-hover:text-white">
                        {pt.over}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* GRAPH 4: RUN RATE */}
        {graphMode === "runrate" && (
          <div className="mt-4 overflow-x-auto">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="h-auto w-full min-w-[480px] rounded-xl border border-slate-800/80 bg-slate-950/75"
              role="img"
              aria-label="Run rate comparison chart"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                const val = Number((graphs.maxCrr * frac).toFixed(1));
                const y = yForValue(val, graphs.maxCrr);
                return (
                  <g key={`rg-${frac}`}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={svgWidth - padRight}
                      y2={y}
                      stroke="#1e293b"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={padLeft - 6}
                      y={y + 3}
                      textAnchor="end"
                      fill="#94a3b8"
                      fontSize="10"
                      fontFamily="monospace"
                    >
                      {val.toFixed(1)}
                    </text>
                  </g>
                );
              })}

              {xTicks.map((ov) => (
                <text
                  key={`rx-${ov}`}
                  x={xForOver(ov)}
                  y={svgHeight - 8}
                  textAnchor="middle"
                  fill="#94a3b8"
                  fontSize="10"
                  fontFamily="monospace"
                >
                  {ov}
                </text>
              ))}

              {selectedOver !== null && (
                <line
                  x1={xForOver(selectedOver)}
                  y1={padTop}
                  x2={xForOver(selectedOver)}
                  y2={svgHeight - padBottom}
                  stroke="#fbbf24"
                  strokeOpacity="0.45"
                  strokeDasharray="4 3"
                />
              )}

              {graphs.hasTeamA && (
                <polyline
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="2.5"
                  points={buildPolylinePoints(
                    graphs.runRate.map((p) => ({ ov: p.over, val: p.teamACrr })),
                    graphs.maxCrr
                  )}
                />
              )}
              {graphs.hasTeamB && (
                <polyline
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth="2.5"
                  points={buildPolylinePoints(
                    graphs.runRate.map((p) => ({ ov: p.over, val: p.teamBCrr })),
                    graphs.maxCrr
                  )}
                />
              )}
              {graphs.chasingSide && graphs.targetRuns && (
                <polyline
                  fill="none"
                  stroke="#fb7185"
                  strokeWidth="2"
                  strokeDasharray="5 4"
                  points={buildPolylinePoints(
                    graphs.runRate.map((p) => ({
                      ov: p.over,
                      val: p.requiredRr ?? null,
                    })),
                    graphs.maxCrr
                  )}
                />
              )}

              {graphs.runRate.map((pt) => {
                const x = xForOver(pt.over);
                return (
                  <rect
                    key={`rr-hit-${pt.over}`}
                    x={x - 8}
                    y={padTop}
                    width={16}
                    height={plotH}
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={() => setActiveOver(pt.over)}
                    onClick={() => setActiveOver(pt.over)}
                  />
                );
              })}
            </svg>
          </div>
        )}

        {/* GRAPH 5: PHASE BARS */}
        {graphMode === "phases" && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 font-bold text-slate-200">
                  <input
                    type="checkbox"
                    checked={customRangeEnabled}
                    onChange={(e) => setCustomRangeEnabled(e.target.checked)}
                    className="h-3.5 w-3.5 accent-amber-400"
                  />
                  Custom Over Bucket
                </label>
                {customRangeEnabled && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, graphs.maxOver || 50)}
                      value={customStartOver}
                      onChange={(e) =>
                        setCustomStartOver(
                          Math.max(1, Number.parseInt(e.target.value, 10) || 1)
                        )
                      }
                      aria-label="Custom phase start over"
                      className="w-14 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-center font-mono text-xs text-white"
                    />
                    <span className="text-slate-500">–</span>
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, graphs.maxOver || 50)}
                      value={customEndOver}
                      onChange={(e) =>
                        setCustomEndOver(
                          Math.max(1, Number.parseInt(e.target.value, 10) || 1)
                        )
                      }
                      aria-label="Custom phase end over"
                      className="w-14 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-center font-mono text-xs text-white"
                    />
                  </div>
                )}
              </div>
              {process.env.NODE_ENV !== "production" &&
                (!graphs.phaseReconciliation.teamA.matched ||
                  !graphs.phaseReconciliation.teamB.matched) && (
                  <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                    Reconcile delta: {graphs.teamACode}{" "}
                    {graphs.phaseReconciliation.teamA.delta >= 0 ? "+" : ""}
                    {graphs.phaseReconciliation.teamA.delta} / {graphs.teamBCode}{" "}
                    {graphs.phaseReconciliation.teamB.delta >= 0 ? "+" : ""}
                    {graphs.phaseReconciliation.teamB.delta}
                  </span>
                )}
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {graphs.phases.map((ph, pIdx) => {
                const maxPhaseRuns = Math.max(
                  ph.teamARuns ?? 0,
                  ph.teamBRuns ?? 0,
                  1
                );
                const aPct =
                  ph.teamARuns !== null
                    ? Math.max(8, Math.round((ph.teamARuns / maxPhaseRuns) * 100))
                    : 0;
                const bPct =
                  ph.teamBRuns !== null
                    ? Math.max(8, Math.round((ph.teamBRuns / maxPhaseRuns) * 100))
                    : 0;
                return (
                  <div
                    key={`${ph.phase}-${ph.startOver}-${ph.endOver}-${pIdx}`}
                    className={`space-y-3 rounded-xl border p-4 ${
                      ph.phase === "custom"
                        ? "border-amber-500/45 bg-amber-950/20"
                        : "border-slate-800 bg-slate-950/75"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider text-white">
                        {ph.label}
                      </span>
                      <span className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-400">
                        {ph.oversLabel}
                      </span>
                    </div>

                    <div className="space-y-2.5 text-xs">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between font-bold">
                          <span className="text-sky-300">{graphs.teamACode}</span>
                          <span className="font-mono text-white">
                            {ph.teamARuns !== null
                              ? `${ph.teamARuns}/${ph.teamAWickets ?? 0}${ph.teamAEstimated ? " ~est" : ""}`
                              : "—"}
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-900">
                          <div
                            className="h-full rounded-full bg-sky-400"
                            style={{ width: `${aPct}%` }}
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between font-bold">
                          <span className="text-amber-300">
                            {graphs.teamBCode}
                          </span>
                          <span className="font-mono text-white">
                            {ph.teamBRuns !== null
                              ? `${ph.teamBRuns}/${ph.teamBWickets ?? 0}${ph.teamBEstimated ? " ~est" : ""}`
                              : "—"}
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-900">
                          <div
                            className="h-full rounded-full bg-amber-400"
                            style={{ width: `${bPct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function MatchPlayerAvatar({
  name,
  avatarUrl,
  tone = "sky",
  sizeClass = "h-7 w-7 text-[10px]",
}: {
  name?: string;
  avatarUrl?: string;
  tone?: "emerald" | "sky" | "amber" | "rose" | "slate";
  sizeClass?: string;
}) {
  const [errSrc, setErrSrc] = useState<string | null>(null);
  const trimmed = avatarUrl?.trim();
  const initials = getPlayerInitials(name);
  const toneClass =
    tone === "emerald"
      ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-100"
      : tone === "amber"
        ? "border-amber-400/50 bg-amber-500/20 text-amber-100"
        : tone === "rose"
          ? "border-rose-400/50 bg-rose-500/20 text-rose-100"
          : tone === "slate"
            ? "border-slate-600 bg-slate-800 text-slate-200"
            : "border-sky-400/50 bg-sky-500/20 text-sky-100";

  if (trimmed && errSrc !== trimmed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={trimmed}
        alt={name || "Player"}
        onError={() => setErrSrc(trimmed)}
        className={`${sizeClass} shrink-0 rounded-full border border-slate-600/80 bg-slate-900 object-cover object-top`}
      />
    );
  }
  return (
    <span
      className={`inline-flex ${sizeClass} shrink-0 items-center justify-center rounded-full border font-black ${toneClass}`}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

function MatchTeamLogo({
  code,
  logoUrl,
  tone = "sky",
  sizeClass = "h-8 w-8 text-[11px]",
}: {
  code: string;
  logoUrl?: string;
  tone?: "sky" | "amber";
  sizeClass?: string;
}) {
  const [errSrc, setErrSrc] = useState<string | null>(null);
  const trimmed = logoUrl?.trim();
  if (trimmed && errSrc !== trimmed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={trimmed}
        alt={code}
        onError={() => setErrSrc(trimmed)}
        className={`${sizeClass} shrink-0 rounded-lg border border-slate-700 bg-slate-950 object-contain p-0.5`}
      />
    );
  }
  return (
    <span
      className={`flex ${sizeClass} shrink-0 items-center justify-center rounded-lg border font-black ${
        tone === "sky"
          ? "border-sky-400/50 bg-sky-500/20 text-sky-100"
          : "border-amber-400/50 bg-amber-500/20 text-amber-100"
      }`}
    >
      {code}
    </span>
  );
}

function ProjectedScoreStrip({
  innings,
  format,
  isMatchCompleted,
  isInningsFinished,
  isChase,
}: {
  innings?: MatchInningsSnapshot;
  format: CricketFormat;
  isMatchCompleted: boolean;
  isInningsFinished?: boolean;
  isChase?: boolean;
}) {
  if (
    !innings ||
    isMatchCompleted ||
    isInningsFinished ||
    isChase ||
    innings.inningsNumber === 2 ||
    innings.wickets >= 10
  ) {
    return null;
  }
  const cfg = getFormatProjectionConfig(format);
  if (cfg.maxOvers <= 0) return null;

  const ladder = buildProjectedScoreLadder({
    runs: innings.runs,
    oversStr: innings.overs,
    maxOvers: cfg.maxOvers,
    stretchRates: cfg.stretchRates,
  });

  if (ladder.isComplete || ladder.completedBalls <= 0) {
    return null;
  }

  const allRows = [...ladder.primaryRows, ...ladder.stretchRows];

  return (
    <div className="rounded-xl border border-emerald-500/25 bg-slate-950/75 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
          Projected Score Projections • {innings.battingTeamCode} ({format})
        </span>
        <span className="font-mono text-[11px] font-bold text-slate-400">
          CRR {ladder.crrFormatted} • {ladder.remainingOvers.toFixed(1)} ov remaining
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[380px] text-center text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
              <th className="px-2 py-1.5 text-left font-semibold">Run Rate</th>
              {allRows.map((row) => (
                <th
                  key={`h-${row.key}`}
                  className={`px-2 py-1.5 font-extrabold ${
                    row.isCrr ? "text-emerald-300" : "text-slate-300"
                  }`}
                >
                  {row.isCrr ? `CRR (${row.rateLabel})` : `${row.label} RPO`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="px-2 py-2 text-left text-[11px] font-bold text-slate-400">
                Projected
              </td>
              {allRows.map((row) => (
                <td
                  key={`v-${row.key}`}
                  className={`px-2 py-2 font-mono text-sm font-black ${
                    row.isCrr ? "text-emerald-300" : "text-white"
                  }`}
                >
                  {row.projectedScore}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ActiveDrsBroadcastBanner({
  activeDrs,
  teamACode,
  teamBCode,
  drsNowMs,
}: {
  activeDrs?: MatchDrsReviewEvent | null;
  teamACode: string;
  teamBCode: string;
  drsNowMs: number | null;
}) {
  if (!activeDrs) return null;
  const state = activeDrs.status ?? activeDrs.outcome;
  if (state === "IDLE") return null;

  const teamCode = activeDrs.teamSide === "A" ? teamACode : teamBCode;
  const origLabel = activeDrs.originalDecision.replace("_", " ");
  const finalLabel = (activeDrs.finalDecision ?? activeDrs.originalDecision).replace(
    "_",
    " "
  );

  if (state === "IN_REVIEW") {
    const totalMs = Math.max(1000, activeDrs.durationSec * 1000);
    const elapsedMs = Math.max(
      0,
      (drsNowMs ?? activeDrs.startedAtMs) - activeDrs.startedAtMs
    );
    const remainingMs = Math.max(0, totalMs - elapsedMs);
    const remainingSec = Math.ceil(remainingMs / 1000);
    const progressPct = Math.max(
      0,
      Math.min(100, Math.round((remainingMs / totalMs) * 100))
    );

    return (
      <div className="mt-3 overflow-hidden rounded-xl border border-amber-400/60 bg-gradient-to-r from-rose-950/85 via-slate-950 to-amber-950/80 p-3.5 shadow-[0_0_24px_rgba(245,158,11,0.2)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
              <span className="h-2 w-2 animate-ping rounded-full bg-white" />
              DRS LIVE
            </span>
            <span className="text-xs font-black text-amber-200">
              {teamCode} Review — {activeDrs.reviewType.replace("_", " ")}
            </span>
            {activeDrs.over && (
              <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-300">
                Ov {activeDrs.over}
              </span>
            )}
          </div>

          <span className="rounded-lg border border-amber-400/50 bg-amber-500/20 px-2.5 py-1 font-mono text-xs font-black text-amber-200">
            {remainingSec > 0 ? `${remainingSec}s` : "Decision Pending..."}
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-200">
          <span>
            Original Decision:{" "}
            <strong className="text-white">{origLabel}</strong>
          </span>
          {activeDrs.batterName && (
            <span>
              Batter: <strong className="text-sky-200">{activeDrs.batterName}</strong>
            </span>
          )}
          {activeDrs.bowlerName && (
            <span>
              Bowler:{" "}
              <strong className="text-emerald-200">{activeDrs.bowlerName}</strong>
            </span>
          )}
        </div>
        {activeDrs.note && (
          <p className="mt-1 text-[11px] font-medium text-amber-100/90">
            {activeDrs.note}
          </p>
        )}
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-900">
          <div
            className="h-full rounded-full bg-gradient-to-r from-rose-500 to-amber-400 transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
    );
  }

  const badgeText =
    state === "OVERTURNED"
      ? "Decision Changes / Overturned"
      : state === "UMPIRES_CALL"
        ? "Umpire's Call"
        : "Decision Holds / Retained";
  const toneClass =
    state === "OVERTURNED"
      ? "border-emerald-500/50 bg-emerald-950/40 text-emerald-200"
      : state === "UMPIRES_CALL"
        ? "border-sky-500/50 bg-sky-950/40 text-sky-200"
        : "border-amber-500/50 bg-amber-950/35 text-amber-200";
  const pillClass =
    state === "OVERTURNED"
      ? "bg-emerald-500 text-slate-950"
      : state === "UMPIRES_CALL"
        ? "bg-sky-400 text-slate-950"
        : "bg-amber-400 text-slate-950";

  return (
    <div className={`mt-3 rounded-xl border p-3.5 ${toneClass}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${pillClass}`}
          >
            {badgeText}
          </span>
          <span className="text-xs font-black text-white">
            {teamCode} Review ({activeDrs.reviewType.replace("_", " ")})
          </span>
        </div>
        <span className="text-[11px] font-bold">
          {activeDrs.reviewRetained
            ? `${teamCode} retains review`
            : `${teamCode} loses review`}
        </span>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-200">
        <span>
          Original: <strong>{origLabel}</strong> → Final:{" "}
          <strong className="text-white">{finalLabel}</strong>
        </span>
        {activeDrs.over && <span>Over {activeDrs.over}</span>}
      </div>
      {activeDrs.note && (
        <p className="mt-1 text-[11px] text-slate-300">{activeDrs.note}</p>
      )}
    </div>
  );
}

function thirdUmpireReasonTitle(reason?: ThirdUmpireReviewReason): string {
  switch (reason) {
    case "run_out":
      return "Run Out Check";
    case "stumped":
      return "Stumping Check";
    case "caught_fair_catch":
      return "Fair Catch Check";
    case "lbw":
      return "LBW Review";
    case "boundary_check":
      return "Boundary Check";
    default:
      return "Third Umpire Review";
  }
}

function ThirdUmpireBroadcastBanner({
  review,
}: {
  review?: MatchThirdUmpireReview | null;
}) {
  if (!review || review.status === "idle") return null;

  if (review.status === "pending") {
    return (
      <div className="mt-3 overflow-hidden rounded-xl border border-rose-400/60 bg-gradient-to-r from-rose-950/90 via-slate-950 to-amber-950/80 p-3.5 shadow-[0_0_24px_rgba(244,63,94,0.22)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
              <span className="h-2 w-2 animate-ping rounded-full bg-white" />
              THIRD UMPIRE — DECISION PENDING
            </span>
            <span className="text-xs font-black text-amber-200">
              {thirdUmpireReasonTitle(review.reason)}
            </span>
          </div>
          {review.over && (
            <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-300">
              Ov {review.over}
            </span>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-200">
          {review.batterName && (
            <span>
              Batter: <strong className="text-white">{review.batterName}</strong>
            </span>
          )}
          {review.bowlerName && (
            <span>
              Bowler:{" "}
              <strong className="text-sky-200">{review.bowlerName}</strong>
            </span>
          )}
          {review.fielderName && (
            <span>
              Fielder:{" "}
              <strong className="text-amber-200">{review.fielderName}</strong>
            </span>
          )}
        </div>
      </div>
    );
  }

  const isOut = review.verdict === "OUT";
  return (
    <div
      className={`mt-3 rounded-xl border p-3.5 ${
        isOut
          ? "border-rose-500/60 bg-rose-950/45 text-rose-100"
          : "border-emerald-500/60 bg-emerald-950/40 text-emerald-100"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full px-3 py-0.5 text-[11px] font-black uppercase tracking-wider ${
              isOut
                ? "bg-rose-600 text-white"
                : "bg-emerald-500 text-slate-950"
            }`}
          >
            THIRD UMPIRE VERDICT: {isOut ? "OUT" : "NOT OUT"}
          </span>
          <span className="text-xs font-bold text-white">
            {thirdUmpireReasonTitle(review.reason)}
          </span>
        </div>
        {review.over && (
          <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-300">
            Ov {review.over}
          </span>
        )}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        {review.dismissalSummary && (
          <span className="font-bold text-white">
            {review.dismissalSummary}
          </span>
        )}
        {!isOut && typeof review.runsAwarded === "number" && (
          <span className="font-semibold text-emerald-200">
            ({review.runsAwarded} run{review.runsAwarded === 1 ? "" : "s"} scored)
          </span>
        )}
      </div>
    </div>
  );
}

function celebrationKindBadge(kind: MatchCelebrationKind): string {
  switch (kind) {
    case "FIFTY":
      return "50 • HALF-CENTURY";
    case "CENTURY":
      return "100 • CENTURY";
    case "ONE_FIFTY":
      return "150 • MILESTONE";
    case "DOUBLE_CENTURY":
      return "200 • DOUBLE TON";
    case "WICKET":
      return "WICKET!";
    case "THREE_FOR":
      return "3-WICKET HAUL";
    case "FIVE_FOR":
      return "5-WICKET HAUL";
    case "SIX_HAT_TRICK":
      return "HAT-TRICK SIXES";
    case "FOUR_SIXES":
      return "FOUR SIXES";
    case "FIVE_SIXES":
      return "FIVE SIXES";
    case "SIX_SIXES_OVER":
      return "SIX SIXES IN AN OVER";
    case "SIX_FOURS_OVER":
      return "SIX FOURS IN AN OVER";
    case "ON_HAT_TRICK":
      return "ON HAT-TRICK";
    case "HAT_TRICK":
      return "HAT-TRICK";
    case "DOUBLE_HAT_TRICK":
      return "DOUBLE HAT-TRICK";
    case "MILESTONE_NOTE":
      return "MILESTONE";
  }
}

function celebrationShortChip(kind: MatchCelebrationKind): string {
  switch (kind) {
    case "FIFTY":
      return "50";
    case "CENTURY":
      return "100";
    case "ONE_FIFTY":
      return "150";
    case "DOUBLE_CENTURY":
      return "200";
    case "WICKET":
      return "W";
    case "THREE_FOR":
      return "3W";
    case "FIVE_FOR":
      return "5W";
    case "SIX_HAT_TRICK":
      return "6×3";
    case "FOUR_SIXES":
      return "6×4";
    case "FIVE_SIXES":
      return "6×5";
    case "SIX_SIXES_OVER":
      return "6×6";
    case "SIX_FOURS_OVER":
      return "4×6";
    case "ON_HAT_TRICK":
      return "HT?";
    case "HAT_TRICK":
      return "HT";
    case "DOUBLE_HAT_TRICK":
      return "2HT";
    case "MILESTONE_NOTE":
      return "★";
  }
}

function ActiveCelebrationBanner({
  event,
  teamACode,
  teamBCode,
  currentLegalBalls,
  isCheckpointMode,
  isReplay,
  onDismiss,
}: {
  event: MatchCelebrationEvent | null;
  teamACode: string;
  teamBCode: string;
  currentLegalBalls?: number;
  isCheckpointMode?: boolean;
  isReplay?: boolean;
  onDismiss: () => void;
}) {
  if (!event) return null;

  const isWicketOrBowling =
    event.kind === "WICKET" ||
    event.kind === "THREE_FOR" ||
    event.kind === "FIVE_FOR" ||
    event.kind === "ON_HAT_TRICK" ||
    event.kind === "HAT_TRICK" ||
    event.kind === "DOUBLE_HAT_TRICK";
  const isCustom = event.kind === "MILESTONE_NOTE";
  const teamCode = event.teamSide === "A" ? teamACode : teamBCode;

  const wrapperClass = isWicketOrBowling
    ? "border-fuchsia-400/55 bg-gradient-to-r from-fuchsia-950/85 via-slate-950 to-rose-950/80 shadow-[0_0_24px_rgba(217,70,239,0.2)]"
    : isCustom
      ? "border-cyan-400/55 bg-gradient-to-r from-cyan-950/85 via-slate-950 to-emerald-950/80 shadow-[0_0_24px_rgba(34,211,238,0.18)]"
      : "border-indigo-400/60 bg-gradient-to-r from-indigo-950/90 via-slate-950 to-amber-950/75 shadow-[0_0_26px_rgba(129,140,248,0.24)]";

  const pillClass = isWicketOrBowling
    ? "bg-fuchsia-500 text-white"
    : isCustom
      ? "bg-cyan-400 text-slate-950"
      : "bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950";

  let ttlLabel = "";
  if (isReplay) {
    ttlLabel = "Replayed Moment";
  } else if (
    !isCheckpointMode &&
    typeof event.triggeredAtLegalBalls === "number" &&
    typeof currentLegalBalls === "number" &&
    currentLegalBalls >= event.triggeredAtLegalBalls
  ) {
    const limit = event.dismissAfterBalls === 1 ? 1 : 2;
    const left = Math.max(0, limit - (currentLegalBalls - event.triggeredAtLegalBalls));
    ttlLabel =
      left > 0
        ? `Clears in ${left} ball${left === 1 ? "" : "s"}`
        : "Expiring";
  } else {
    ttlLabel = "Moment Alert";
  }

  return (
    <div className={`mt-3 overflow-hidden rounded-xl border p-3.5 ${wrapperClass}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${pillClass}`}
          >
            <Sparkles className="h-3 w-3" />
            {celebrationKindBadge(event.kind)}
          </span>
          <span className="rounded border border-slate-700 bg-slate-900/90 px-2 py-0.5 text-[10px] font-black text-slate-200">
            {teamCode}
          </span>
          {event.over && (
            <span className="rounded border border-slate-700/80 bg-slate-900/80 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-300">
              Ov {event.over}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-300/85">
            {ttlLabel}
          </span>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss celebration banner"
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg border border-slate-700 bg-slate-900/90 text-slate-300 transition hover:border-slate-500 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-base font-black text-white sm:text-lg">
          {event.playerName}
        </div>
        <div className="font-mono text-sm font-black text-amber-200 sm:text-base">
          {event.statLine}
        </div>
      </div>
      {event.subtext && (
        <p className="mt-0.5 text-xs font-medium text-slate-300">
          {event.subtext}
        </p>
      )}
    </div>
  );
}

function DroppedCatchesAndSubsPanel({
  droppedCatches,
  activeSubs,
  inningsIndex,
}: {
  droppedCatches?: MatchDroppedCatchEvent[];
  activeSubs?: string[];
  inningsIndex?: number;
}) {
  const filteredDrops = (droppedCatches ?? []).filter((d) =>
    typeof inningsIndex === "number" ? d.inningsIndex === inningsIndex : true
  );
  const subs = (activeSubs ?? []).map((s) => s.trim()).filter(Boolean);

  if (filteredDrops.length === 0 && subs.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2.5 rounded-2xl border border-slate-800/85 bg-slate-900/75 p-4 backdrop-blur-md">
      {subs.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">
            Active Substitutes on Field:
          </span>
          {subs.map((name) => (
            <span
              key={`sub-pub-${name}`}
              className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-200"
            >
              {formatFielderDismissalLabel(name, true)}
            </span>
          ))}
        </div>
      )}

      {filteredDrops.length > 0 && (
        <div>
          <h3 className="mb-2 text-[11px] font-black uppercase tracking-wider text-rose-300">
            Dropped Catches ({filteredDrops.length})
          </h3>
          <div className="space-y-1.5">
            {filteredDrops.map((dc) => (
              <div
                key={dc.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="mr-2 font-mono font-black text-rose-300">
                    {dc.over} ov
                  </span>
                  <span className="font-bold text-white">
                    {formatFielderDismissalLabel(dc.fielderName, dc.isSubstitute)}
                  </span>{" "}
                  <span className="text-slate-300">
                    dropped {dc.batterName || "the batter"}
                    {dc.bowlerName ? ` off ${dc.bowlerName}` : ""}
                  </span>
                </div>
                {typeof dc.runsOnChance === "number" && dc.runsOnChance > 0 && (
                  <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                    +{dc.runsOnChance} run{dc.runsOnChance === 1 ? "" : "s"}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function resolveTeamSquadSplit(
  members: MatchSquadMember[],
  poolMembers?: MatchSquadMember[],
  playingXIIds?: string[],
  captainIdOrName?: string,
  keeperIdOrName?: string
) {
  const basePool = poolMembers && poolMembers.length > 0 ? poolMembers : members;
  const xiSet = new Set((playingXIIds ?? []).map((v) => v.trim()).filter(Boolean));
  const cap = captainIdOrName?.trim() ?? "";
  const wk = keeperIdOrName?.trim() ?? "";

  const decorate = (p: MatchSquadMember, inXI: boolean): MatchSquadMember => ({
    ...p,
    isPlayingXI: inXI,
    isCaptain: cap ? p.id === cap || p.name === cap : p.isCaptain,
    isWicketkeeper: wk ? p.id === wk || p.name === wk : p.isWicketkeeper,
  });

  const playingXI: MatchSquadMember[] =
    xiSet.size > 0
      ? basePool
          .filter((p) => xiSet.has(p.id) || xiSet.has(p.name))
          .map((p) => decorate(p, true))
      : basePool.filter((p) => p.isPlayingXI).map((p) => decorate(p, true));

  const xiKeys = new Set(playingXI.flatMap((p) => [p.id, p.name]));
  const bench: MatchSquadMember[] =
    playingXI.length > 0
      ? basePool
          .filter((p) => !xiKeys.has(p.id) && !xiKeys.has(p.name))
          .map((p) => decorate(p, false))
      : basePool.map((p) => decorate(p, false));

  return { basePool, playingXI, bench };
}

export function MatchDetailClient() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const matchId = params?.id ?? "";
  const configured = isFirebaseConfigured();

  const [match, setMatch] = useState<CricketMatchDoc | null>(null);
  const [seriesMatches, setSeriesMatches] = useState<CricketMatchDoc[]>(
    OFFICIAL_SEEDED_CRICKET_MATCHES
  );
  const [loading, setLoading] = useState(() => Boolean(configured && matchId));
  const [tradeBanner, setTradeBanner] = useState<TradeBannerDoc | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [drsNowMs, setDrsNowMs] = useState<number | null>(null);
  const [celNowMs, setCelNowMs] = useState<number | null>(null);
  const [suppressedOnLoadCelIds, setSuppressedOnLoadCelIds] = useState<
    Set<string>
  >(() => new Set());
  const [dismissedCelIds, setDismissedCelIds] = useState<Set<string>>(
    () => new Set()
  );
  const [replayedCelebration, setReplayedCelebration] =
    useState<MatchCelebrationEvent | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>("scorecard");
  const [selectedInningsIdx, setSelectedInningsIdx] = useState<number>(0);
  const [walletOpen, setWalletOpen] = useState(false);
  const [commentaryFilter, setCommentaryFilter] =
    useState<CommentaryWalletFilter>("all");

  useEffect(() => {
    if (!matchId || typeof window === "undefined") return;
    try {
      const raw = window.sessionStorage.getItem(`ipl2027_seen_cels_${matchId}`);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      const initial = Array.isArray(parsed)
        ? new Set(parsed.filter((v): v is string => typeof v === "string"))
        : new Set<string>();
      const t = window.setTimeout(() => {
        setSuppressedOnLoadCelIds(initial);
      }, 0);
      return () => window.clearTimeout(t);
    } catch {
      return undefined;
    }
  }, [matchId]);

  const activeCelebrationId = match?.activeCelebration?.id ?? null;
  useEffect(() => {
    if (!activeCelebrationId) return;
    const initTimer = window.setTimeout(() => setCelNowMs(Date.now()), 0);
    const timer = window.setInterval(() => setCelNowMs(Date.now()), 1000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(timer);
    };
  }, [activeCelebrationId]);

  useEffect(() => {
    const initTimer = window.setTimeout(() => setNowMs(Date.now()), 0);
    const interval = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, []);

  const activeDrsState = match?.activeDrs?.status ?? match?.activeDrs?.outcome;
  useEffect(() => {
    if (activeDrsState !== "IN_REVIEW") {
      return;
    }
    const initTimer = window.setTimeout(() => setDrsNowMs(Date.now()), 0);
    const timer = window.setInterval(() => setDrsNowMs(Date.now()), 250);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(timer);
    };
  }, [activeDrsState]);

  useEffect(() => {
    if (!configured || !db || !matchId) {
      const seeded =
        OFFICIAL_SEEDED_CRICKET_MATCHES.find((m) => m.id === matchId) ?? null;
      const t = window.setTimeout(() => {
        setMatch(seeded);
        setSeriesMatches(OFFICIAL_SEEDED_CRICKET_MATCHES);
        setLoading(false);
      }, 0);
      return () => window.clearTimeout(t);
    }

    const unsubMatch = onSnapshot(
      doc(db, "cricket_matches", matchId),
      (snap) => {
        if (snap.exists()) {
          setMatch({ ...(snap.data() as CricketMatchDoc), id: snap.id });
        } else {
          const seeded =
            OFFICIAL_SEEDED_CRICKET_MATCHES.find((m) => m.id === matchId) ??
            null;
          setMatch(seeded);
        }
        setLoading(false);
      },
      () => {
        const seeded =
          OFFICIAL_SEEDED_CRICKET_MATCHES.find((m) => m.id === matchId) ?? null;
        setMatch(seeded);
        setLoading(false);
      }
    );

    const unsubAll = onSnapshot(
      query(collection(db, "cricket_matches"), orderBy("startTimeMs", "asc")),
      (snap) => {
        if (snap.docs.length > 0) {
          const enriched = enrichMatchesWithSeriesMediaAndDefaults(
            snap.docs.map((d) => ({
              ...(d.data() as CricketMatchDoc),
              id: d.id,
            }))
          );
          setSeriesMatches(enriched);
          const matched = enriched.find((m) => m.id === matchId);
          if (matched) setMatch(matched);
        } else {
          setSeriesMatches(
            enrichMatchesWithSeriesMediaAndDefaults(
              OFFICIAL_SEEDED_CRICKET_MATCHES
            )
          );
        }
      },
      () => {
        setSeriesMatches(OFFICIAL_SEEDED_CRICKET_MATCHES);
      }
    );

    const unsubBanner = onSnapshot(
      doc(db, "trade_banner", "active"),
      (snap) => {
        setTradeBanner(snap.exists() ? (snap.data() as TradeBannerDoc) : null);
      },
      () => setTradeBanner(null)
    );

    return () => {
      unsubMatch();
      unsubAll();
      unsubBanner();
    };
  }, [configured, matchId]);

  const previousMatchInSeries = useMemo(() => {
    if (!match) return null;
    const currSlug = getMatchSeriesSlug(match);
    const sameFormatPrev = seriesMatches
      .filter(
        (m) =>
          m.id !== match.id &&
          getMatchSeriesSlug(m) === currSlug &&
          m.format === match.format &&
          (m.startTimeMs || 0) < (match.startTimeMs || 0)
      )
      .sort((a, b) => (b.startTimeMs || 0) - (a.startTimeMs || 0));
    if (sameFormatPrev.length > 0) return sameFormatPrev[0];

    const sameSeriesPrev = seriesMatches
      .filter(
        (m) =>
          m.id !== match.id &&
          getMatchSeriesSlug(m) === currSlug &&
          (m.startTimeMs || 0) < (match.startTimeMs || 0)
      )
      .sort((a, b) => (b.startTimeMs || 0) - (a.startTimeMs || 0));
    return sameSeriesPrev[0] ?? null;
  }, [match, seriesMatches]);

  const xiChanges = useMemo(() => {
    if (!match) return null;
    return computePlayingXIChanges(match, previousMatchInSeries);
  }, [match, previousMatchInSeries]);

  const effectiveStatus = match
    ? resolveEffectiveMatchStatus(match, nowMs)
    : "UPCOMING";
  const isLive = effectiveStatus === "LIVE";
  const isCompleted = effectiveStatus === "COMPLETED";
  const isIndia = match ? isIndiaCricketMatch(match) : false;

  const activeCelebrationDisplay = useMemo(() => {
    if (replayedCelebration) {
      return { event: replayedCelebration, isReplay: true };
    }
    const activeCel = match?.activeCelebration;
    if (!activeCel || !match) return null;
    if (activeDrsState === "IN_REVIEW") return null;
    if (
      suppressedOnLoadCelIds.has(activeCel.id) ||
      dismissedCelIds.has(activeCel.id)
    ) {
      return null;
    }
    const isCpMode =
      (match.scoringMode ?? match.liveStrip?.scoringMode) === "checkpoints";
    const latestInn =
      match.innings[Math.max(0, match.innings.length - 1)] ?? match.innings[0];
    const currentLegalBalls =
      !isCpMode && latestInn
        ? oversStringToTotalBalls(latestInn.overs)
        : undefined;
    if (
      isCelebrationExpired(
        activeCel,
        currentLegalBalls,
        celNowMs ?? activeCel.triggeredAtMs
      )
    ) {
      return null;
    }
    return {
      event: activeCel,
      isReplay: false,
      currentLegalBalls,
      isCheckpointMode: isCpMode,
    };
  }, [
    replayedCelebration,
    match,
    activeDrsState,
    suppressedOnLoadCelIds,
    dismissedCelIds,
    celNowMs,
  ]);

  useEffect(() => {
    if (
      !matchId ||
      !activeCelebrationDisplay ||
      activeCelebrationDisplay.isReplay ||
      typeof window === "undefined"
    ) {
      return;
    }
    try {
      const storageKey = `ipl2027_seen_cels_${matchId}`;
      const raw = window.sessionStorage.getItem(storageKey);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      const arr = Array.isArray(parsed)
        ? parsed.filter((v): v is string => typeof v === "string")
        : [];
      if (!arr.includes(activeCelebrationDisplay.event.id)) {
        const next = [activeCelebrationDisplay.event.id, ...arr].slice(0, 60);
        window.sessionStorage.setItem(storageKey, JSON.stringify(next));
      }
    } catch {
      // Ignore storage quota / privacy errors
    }
  }, [matchId, activeCelebrationDisplay]);

  function handleDismissCelebration() {
    if (replayedCelebration) {
      setReplayedCelebration(null);
      return;
    }
    const activeId = match?.activeCelebration?.id;
    if (activeId) {
      setDismissedCelIds((prev) => {
        const next = new Set(prev);
        next.add(activeId);
        return next;
      });
    }
  }

  const playerAvatars = buildMatchPlayerAvatarLookup(match);

  const leadershipRoleByName = new Map<
    string,
    { isCaptain?: boolean; isWicketkeeper?: boolean }
  >();
  if (match) {
    const splitA = resolveTeamSquadSplit(
      match.teamASquad,
      match.teamASquadPool,
      match.playingXIA,
      match.playingXICaptainA,
      match.playingXIKeeperA
    );
    const splitB = resolveTeamSquadSplit(
      match.teamBSquad,
      match.teamBSquadPool,
      match.playingXIB,
      match.playingXICaptainB,
      match.playingXIKeeperB
    );
    for (const p of [...splitA.basePool, ...splitA.playingXI, ...splitB.basePool, ...splitB.playingXI]) {
      const existing = leadershipRoleByName.get(p.name.toLowerCase());
      leadershipRoleByName.set(p.name.toLowerCase(), {
        isCaptain: Boolean(existing?.isCaptain || p.isCaptain),
        isWicketkeeper: Boolean(existing?.isWicketkeeper || p.isWicketkeeper),
      });
    }
  }

  const renderSquadPlayerRow = (
    player: MatchSquadMember,
    idx: number,
    alignRight: boolean,
    accent: "emerald" | "sky",
    xiChange?: "in" | "out"
  ) => {
    const tags = [
      player.isCaptain ? "C" : "",
      player.isViceCaptain ? "VC" : "",
      player.isWicketkeeper ? "WK" : "",
    ]
      .filter(Boolean)
      .join(", ");

    const rowStyle =
      xiChange === "in"
        ? "border-emerald-500/45 bg-emerald-500/12"
        : xiChange === "out"
          ? "border-rose-500/45 bg-rose-500/12"
          : player.isSubstitute || player.roleBadge
            ? "border-amber-500/35 bg-amber-500/10"
            : "border-slate-800/80 bg-slate-900/75";

    return (
      <div
        key={player.id || `${idx}-${player.name}`}
        className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-xs transition ${rowStyle} ${
          alignRight ? "sm:flex-row-reverse sm:text-right" : ""
        }`}
      >
        <div
          className={`flex min-w-0 items-center gap-2.5 ${
            alignRight ? "sm:flex-row-reverse" : ""
          }`}
        >
          <PersonAvatar
            name={player.name}
            avatarUrl={player.avatarUrl}
            accent={accent}
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 font-bold text-white">
              <span className="truncate">{player.name}</span>
              {tags ? (
                <span className="text-amber-300">({tags})</span>
              ) : null}
              {xiChange === "in" && (
                <span
                  title="Brought into Playing XI"
                  className="inline-flex items-center gap-0.5 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-black text-emerald-300"
                >
                  ▲ IN
                </span>
              )}
              {xiChange === "out" && (
                <span
                  title="Left out from previous Playing XI"
                  className="inline-flex items-center gap-0.5 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-black text-rose-300"
                >
                  ▼ OUT
                </span>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
              <span>{player.role}</span>
              {player.roleBadge && (
                <span className="rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0 text-[9px] font-black uppercase text-amber-200">
                  {player.roleBadge}
                </span>
              )}
              {player.isSubstitute && (
                <span className="rounded border border-rose-400/40 bg-rose-500/15 px-1.5 py-0 text-[9px] font-black uppercase text-rose-200">
                  Sub
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-7xl overflow-x-clip px-3 py-4 pb-24 sm:px-6 sm:py-7 md:pb-8">
      <PortalNavMenu mode="matches" activeTarget="matches" />

      <SeasonCountdownBanner
        compact
        onViewSchedule={() => router.push("/auction?tab=schedule")}
      />

      <TradeSpotlightBanner banner={tradeBanner} nowMs={nowMs} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/matches"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/75 px-3 py-1.5 text-xs font-bold text-slate-200 transition hover:border-slate-700 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>All Matches</span>
          </Link>
          {match && (
            <Link
              href={`/series/${resolveCanonicalTour(match).tourKey}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/35 bg-sky-500/10 px-3 py-1.5 text-xs font-bold text-sky-200 transition hover:bg-sky-500/20"
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>View Series Schedule</span>
            </Link>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {match && (
            <button
              type="button"
              onClick={() => setWalletOpen(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-400/45 bg-indigo-500/15 px-3 py-1.5 text-xs font-extrabold text-indigo-100 transition hover:border-indigo-300 hover:bg-indigo-500/25"
            >
              <Wallet className="h-3.5 w-3.5 text-amber-300" />
              <span>
                Commentary Wallet (
                {
                  mergeCommentaryFeed(
                    match.commentaryFeed ?? [],
                    match.externalCommentary ?? [],
                    Math.max(0, (match.innings?.length ?? 1) - 1)
                  ).length
                }
                )
              </span>
            </button>
          )}
          <Link
            href="/admin/matches"
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/20"
          >
            <Shield className="h-3.5 w-3.5 text-amber-400" />
            <span>Edit Match in Admin</span>
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-10 text-center text-sm text-slate-400">
          Loading match scorecard...
        </div>
      ) : !match ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/70 p-10 text-center">
          <p className="text-sm font-bold text-white">Match not found</p>
          <Link
            href="/matches"
            className="mt-3 inline-block text-xs font-semibold text-amber-400 underline"
          >
            Return to Live &amp; Upcoming Matches
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Match Hero Header */}
          <section className="rounded-2xl border border-slate-800/90 bg-slate-900/75 p-4 shadow-[0_12px_36px_rgba(0,0,0,0.45)] backdrop-blur-md sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-amber-300">
                  {match.seriesName} • {match.matchTitle}
                </span>
                <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] font-black uppercase text-slate-300">
                  {match.format}
                </span>
                {isIndia && (
                  <span className="inline-flex items-center gap-1 rounded border border-sky-400/50 bg-sky-500/20 px-2 py-0.5 text-[10px] font-black uppercase text-sky-200">
                    <Flag className="h-2.5 w-2.5 text-amber-300" />
                    INDIA
                  </span>
                )}
              </div>

              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase ${
                  isLive
                    ? "border-rose-400/60 bg-rose-500/20 text-rose-200"
                    : isCompleted
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                      : "border-amber-500/40 bg-amber-500/15 text-amber-200"
                }`}
              >
                {isLive && (
                  <span className="h-2 w-2 animate-pulse rounded-full bg-rose-400" />
                )}
                {effectiveStatus}
              </span>
            </div>

            <h1 className="mt-2 flex flex-wrap items-center gap-2.5 text-xl font-black text-white sm:text-2xl">
              <span className="inline-flex items-center gap-2">
                <MatchTeamLogo
                  code={match.teamACode}
                  logoUrl={match.teamALogoUrl}
                  tone="sky"
                />
                <span>{match.teamAName}</span>
              </span>
              <span className="text-sm font-bold text-slate-400">vs</span>
              <span className="inline-flex items-center gap-2">
                <MatchTeamLogo
                  code={match.teamBCode}
                  logoUrl={match.teamBLogoUrl}
                  tone="amber"
                />
                <span>{match.teamBName}</span>
              </span>
            </h1>

            <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-slate-500" />
                {match.venue}
              </span>
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 text-slate-500" />
                {match.startTimeDisplayIst}
              </span>
              {match.updatedAt > 0 && (
                <span className="inline-flex items-center gap-1 text-slate-400">
                  <Clock className="h-3.5 w-3.5 text-amber-400" />
                  Last updated {new Date(match.updatedAt).toLocaleString()}
                </span>
              )}
            </div>

            {/* Innings Score Strips */}
            {(() => {
              const visibleInnings =
                match.format === "Test"
                  ? match.innings
                  : match.innings.slice(0, 2);
              const maxInningsOvers = getMaxInningsOvers(
                match.format,
                match.oversPerInnings
              );
              const maxBalls = maxInningsOvers > 0 ? maxInningsOvers * 6 : 0;
              const inn1 = visibleInnings[0];
              const inn2 = visibleInnings[1];
              const chaseTarget =
                match.liveStrip?.targetRuns && match.liveStrip.targetRuns > 0
                  ? match.liveStrip.targetRuns
                  : inn1 && inn2
                    ? inn1.runs + 1
                    : 0;
              const inn2Balls = inn2 ? oversStringToTotalBalls(inn2.overs) : 0;
              const isInningsBreak =
                !isCompleted &&
                Boolean(
                  match.liveStrip?.inningsBreakActive ||
                    (inn2 &&
                      inn2.runs === 0 &&
                      inn2Balls === 0 &&
                      inn2.wickets === 0 &&
                      chaseTarget > 0)
                );
              const runsNeeded =
                chaseTarget > 0 && inn2
                  ? Math.max(0, chaseTarget - inn2.runs)
                  : 0;
              const ballsRemaining =
                maxBalls > 0 && inn2
                  ? Math.max(0, maxBalls - inn2Balls)
                  : 0;
              const liveRrr =
                chaseTarget > 0 && ballsRemaining > 0 && runsNeeded > 0
                  ? ((runsNeeded * 6) / ballsRemaining).toFixed(2)
                  : match.liveStrip?.requiredRunRate || "0.00";
              const victoryText =
                match.resultSummary || match.liveStrip?.completedMatchSummary;

              return (
                <>
                  {visibleInnings.length > 0 && (
                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {visibleInnings.map((inn) => {
                        const rr = computeInningsRunRate(inn.runs, inn.overs);
                        return (
                          <div
                            key={inn.id}
                            className="rounded-xl border border-slate-800 bg-slate-950/80 p-3.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                                {inn.battingTeamName || inn.battingTeamCode}{" "}
                                <span className="text-slate-500">
                                  (Inn {inn.inningsNumber})
                                </span>
                              </span>
                              <span className="font-mono text-lg font-black tabular-nums text-emerald-300">
                                {inn.runs}/{inn.wickets}{" "}
                                <span className="text-xs font-semibold text-slate-400">
                                  ({inn.overs} ov)
                                </span>
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                              <span>CRR: {rr}</span>
                              {inn.note && (
                                <span className="font-semibold text-amber-300">
                                  {inn.note}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {isInningsBreak && (
                    <div className="mt-3 rounded-xl border border-amber-400/50 bg-gradient-to-r from-amber-950/60 via-slate-900/90 to-indigo-950/50 px-4 py-3 text-xs shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="rounded bg-amber-400 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-950">
                          INNINGS BREAK — CHASE BEGINS
                        </span>
                        {chaseTarget > 0 && (
                          <span className="font-mono font-black text-amber-200">
                            Target: {chaseTarget}
                            {maxInningsOvers > 0
                              ? ` (${maxInningsOvers} ov)`
                              : ""}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 font-bold text-amber-100">
                        {match.liveStrip?.inningsBreakNote ||
                          `${inn2?.battingTeamName || inn2?.battingTeamCode || "Chasing team"} need ${chaseTarget} runs to win${maxInningsOvers > 0 ? ` in ${maxInningsOvers} overs (RRR ${liveRrr})` : ""}.`}
                      </p>
                    </div>
                  )}

                  {!isCompleted &&
                    !isInningsBreak &&
                    inn2 &&
                    (() => {
                      const chase = computeSecondInningsChaseMetrics({
                        innings: visibleInnings,
                        inningsIndex: 1,
                        format: match.format,
                        oversPerInnings: match.oversPerInnings,
                        isMatchCompleted: isCompleted,
                        targetOverride: match.liveStrip?.targetRuns,
                      });
                      if (
                        !chase ||
                        (inn2.runs === 0 &&
                          chase.legalBallsBowled === 0 &&
                          inn2.wickets === 0)
                      ) {
                        return null;
                      }
                      const approaching =
                        chase.runsNeeded > 0 && chase.runsNeeded <= 24;
                      return (
                        <div
                          className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-extrabold ${
                            approaching
                              ? "border-emerald-400/70 bg-emerald-950/45 text-emerald-100 shadow-[0_0_20px_rgba(16,185,129,0.2)]"
                              : "border-sky-500/40 bg-sky-950/30 text-sky-100"
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded bg-amber-400/20 px-2 py-0.5 font-mono text-[10px] font-black uppercase text-amber-200">
                              Target {chase.target}
                            </span>
                            <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-black uppercase text-emerald-200">
                              CRR {chase.crrFormatted}
                            </span>
                            {chase.rrrFormatted !== null && (
                              <span className="rounded bg-rose-500/20 px-2 py-0.5 font-mono text-[10px] font-black uppercase text-rose-200">
                                RRR {chase.rrrFormatted}
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-black text-white">
                            {chase.equationText}
                          </span>
                        </div>
                      );
                    })()}

                  {victoryText &&
                    isMatchWinnerBannerVisible(match, nowMs) && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-400/60 bg-gradient-to-r from-emerald-950/75 via-slate-900/90 to-emerald-950/50 px-4 py-3 text-xs shadow-[0_0_24px_rgba(16,185,129,0.18)]">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-400 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-950">
                          <Trophy className="h-3 w-3" />
                          VICTORY
                        </span>
                        <span className="text-sm font-black text-emerald-100">
                          {victoryText}
                        </span>
                      </div>
                      {match.liveStrip?.winnerTeamCode && (
                        <span className="rounded-full border border-emerald-400/50 bg-emerald-500/20 px-2.5 py-0.5 font-mono text-[10px] font-black uppercase text-emerald-200">
                          WINNER: {match.liveStrip.winnerTeamCode}
                        </span>
                      )}
                    </div>
                  )}

                  {match.liveNote && !victoryText && (
                    <div className="mt-3 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-bold text-rose-200">
                      {match.liveNote}
                    </div>
                  )}
                </>
              );
            })()}
            <ActiveDrsBroadcastBanner
              activeDrs={match.activeDrs}
              teamACode={match.teamACode}
              teamBCode={match.teamBCode}
              drsNowMs={drsNowMs}
            />
            {activeTab !== "live" && (
              <ThirdUmpireBroadcastBanner review={match.thirdUmpireReview} />
            )}
            {activeTab !== "live" && activeCelebrationDisplay && (
              <ActiveCelebrationBanner
                event={activeCelebrationDisplay.event}
                teamACode={match.teamACode}
                teamBCode={match.teamBCode}
                currentLegalBalls={activeCelebrationDisplay.currentLegalBalls}
                isCheckpointMode={activeCelebrationDisplay.isCheckpointMode}
                isReplay={activeCelebrationDisplay.isReplay}
                onDismiss={handleDismissCelebration}
              />
            )}
            {(match.toss?.summary || match.tossSummary) && (
              <p className="mt-2 text-xs text-slate-300">
                <strong>Toss:</strong> {match.toss?.summary || match.tossSummary}
              </p>
            )}
            {(() => {
              const seriesState = computeNextSeriesState(match, seriesMatches);
              const isFinale = seriesState.isFinale;
              const motmName =
                match.manOfTheMatch?.name?.trim() ||
                match.playerOfTheMatch?.trim() ||
                "";
              const potsName = isFinale
                ? match.manOfTheSeries?.name?.trim() ||
                  match.playerOfTheSeries?.trim() ||
                  ""
                : "";
              const showAwardCards = Boolean(motmName || (isFinale && potsName));
              const showBothCards = Boolean(isFinale && potsName);

              return (
                <>
                  {showAwardCards &&
                    (showBothCards ? (
                      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {motmName && (
                          <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-gradient-to-br from-amber-950/35 to-slate-950/80 p-3 text-xs">
                            <MatchPlayerAvatar
                              name={motmName}
                              avatarUrl={
                                match.manOfTheMatch?.avatarUrl ||
                                playerAvatars.resolve(motmName)
                              }
                              tone="amber"
                              sizeClass="h-12 w-12 text-xs"
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 rounded bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-amber-300">
                                  <Award className="h-3 w-3" />
                                  Man of the Match
                                </span>
                                {match.manOfTheMatch?.teamCode && (
                                  <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[9px] font-bold text-slate-300">
                                    {match.manOfTheMatch.teamCode}
                                  </span>
                                )}
                              </div>
                              <div className="truncate text-sm font-black text-white">
                                {motmName}
                              </div>
                              {match.manOfTheMatch?.matchContribution && (
                                <p className="text-[11px] font-semibold text-amber-100">
                                  {match.manOfTheMatch.matchContribution}
                                </p>
                              )}
                            </div>
                          </div>
                        )}

                        {potsName && (
                          <div className="flex items-start gap-3 rounded-xl border border-indigo-400/45 bg-gradient-to-br from-indigo-950/45 to-slate-950/80 p-3 text-xs">
                            <MatchPlayerAvatar
                              name={potsName}
                              avatarUrl={
                                match.manOfTheSeries?.avatarUrl ||
                                playerAvatars.resolve(potsName)
                              }
                              tone="sky"
                              sizeClass="h-12 w-12 text-xs"
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 rounded bg-indigo-400/20 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-indigo-200">
                                  <Trophy className="h-3 w-3 text-amber-300" />
                                  Man of the Series
                                </span>
                                {match.manOfTheSeries?.teamCode && (
                                  <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[9px] font-bold text-slate-300">
                                    {match.manOfTheSeries.teamCode}
                                  </span>
                                )}
                              </div>
                              <div className="truncate text-sm font-black text-white">
                                {potsName}
                              </div>
                              {match.manOfTheSeries?.seriesContribution && (
                                <p className="text-[11px] font-semibold text-indigo-100">
                                  {match.manOfTheSeries.seriesContribution}
                                </p>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      motmName && (
                        <div className="mt-3 flex items-start gap-3 rounded-xl border border-amber-500/40 bg-gradient-to-br from-amber-950/35 to-slate-950/80 p-3 text-xs">
                          <MatchPlayerAvatar
                            name={motmName}
                            avatarUrl={
                              match.manOfTheMatch?.avatarUrl ||
                              playerAvatars.resolve(motmName)
                            }
                            tone="amber"
                            sizeClass="h-11 w-11 text-xs"
                          />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 rounded bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-amber-300">
                                <Award className="h-3 w-3" />
                                Man of the Match
                              </span>
                              {match.manOfTheMatch?.teamCode && (
                                <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[9px] font-bold text-slate-300">
                                  {match.manOfTheMatch.teamCode}
                                </span>
                              )}
                            </div>
                            <div className="truncate text-sm font-black text-white">
                              {motmName}
                            </div>
                            {match.manOfTheMatch?.matchContribution && (
                              <p className="text-[11px] font-semibold text-amber-100">
                                {match.manOfTheMatch.matchContribution}
                              </p>
                            )}
                          </div>
                        </div>
                      )
                    ))}

                  {isSeriesWinnerBannerVisible(match, nowMs, seriesMatches) && (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/25 px-3.5 py-2 text-xs">
                      <span className="font-extrabold text-emerald-200">
                        Series Complete — Ready for Next Series
                      </span>
                      <Link
                        href="/admin/matches"
                        className="rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-emerald-100 hover:bg-emerald-500/25"
                      >
                        Admin Desk →
                      </Link>
                    </div>
                  )}
                </>
              );
            })()}

            {/* Tabs: Live, Summary / Info, Scorecard, Squads, Graphs */}
            <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-800 pt-4">
              {(
                [
                  { id: "live", label: "Live", icon: Radio },
                  { id: "summary", label: "Summary / Info", icon: Info },
                  { id: "scorecard", label: "Scorecard", icon: Trophy },
                  { id: "squads", label: "Squads", icon: Users },
                  { id: "graphs", label: "Graphs", icon: BarChart3 },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition sm:min-h-0 ${
                      active
                        ? "border-amber-400 bg-amber-500/20 text-amber-200"
                        : "border-slate-800 bg-slate-950/75 text-slate-400 hover:border-slate-700 hover:text-white"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* TAB: LIVE */}
          {activeTab === "live" && (() => {
            const strip = match.liveStrip;
            const activeMode =
              match.scoringMode ?? strip?.scoringMode ?? "ball_by_ball";
            const visibleLiveInnings =
              match.format === "Test"
                ? match.innings
                : match.innings.slice(0, 2);
            const activeInnIdx = visibleLiveInnings.length - 1;
            const activeInn =
              activeInnIdx >= 0 ? visibleLiveInnings[activeInnIdx] : undefined;
            const activeChaseMetrics = computeSecondInningsChaseMetrics({
              innings: visibleLiveInnings,
              inningsIndex: activeInnIdx,
              format: match.format,
              oversPerInnings: match.oversPerInnings,
              isMatchCompleted: isCompleted,
              targetOverride: strip?.targetRuns,
            });
            const isActiveChase = Boolean(activeChaseMetrics);
            const strikerStats = activeInn?.batting.find(
              (b) =>
                b.name.toLowerCase() ===
                (strip?.strikerName ?? "").trim().toLowerCase()
            );
            const nonStrikerStats = activeInn?.batting.find(
              (b) =>
                b.name.toLowerCase() ===
                (strip?.nonStrikerName ?? "").trim().toLowerCase()
            );
            const bowlerStats = (activeInn?.bowling ?? []).find(
              (bw) =>
                bw.name.toLowerCase() ===
                (strip?.bowlerName ?? "").trim().toLowerCase()
            );
            const hasStrip = Boolean(
              strip?.strikerName ||
                strip?.nonStrikerName ||
                strip?.bowlerName ||
                (strip?.recentBalls && strip.recentBalls.length > 0) ||
                strip?.targetRuns ||
                strip?.requiredRunRate ||
                strip?.projectedScore
            );
            const drs = match.drsReviews;
            const drsTotal = drs?.totalPerTeam ?? 2;
            const checkpoints = [...(match.checkpoints ?? [])].sort(
              (a, b) => a.inningsIndex - b.inningsIndex || a.over - b.over
            );
            const commentary = mergeCommentaryFeed(
              match.commentaryFeed ?? [],
              match.externalCommentary ?? [],
              Math.max(0, (match.innings?.length ?? 1) - 1)
            );
            const filteredCommentary =
              commentaryFilter === "over_summary"
                ? commentary.filter(
                    (c) => c.kind === "over_summary" || c.kind === "over"
                  )
                : commentaryFilter === "wicket"
                  ? commentary.filter((c) => c.kind === "wicket")
                  : commentaryFilter === "drs"
                    ? commentary.filter((c) => c.kind === "drs")
                    : commentaryFilter === "feed"
                      ? commentary.filter((c) => c.isExternal)
                      : commentary;
            const recentMoments: MatchCelebrationEvent[] = [];
            const seenMomentIds = new Set<string>();
            for (const ev of [
              ...(match.activeCelebration ? [match.activeCelebration] : []),
              ...(match.celebrationHistory ?? []),
            ]) {
              if (ev && !seenMomentIds.has(ev.id)) {
                seenMomentIds.add(ev.id);
                recentMoments.push(ev);
              }
            }

            return (
              <section className="space-y-4">
                <ActiveDrsBroadcastBanner
                  activeDrs={match.activeDrs}
                  teamACode={match.teamACode}
                  teamBCode={match.teamBCode}
                  drsNowMs={drsNowMs}
                />
                <ThirdUmpireBroadcastBanner review={match.thirdUmpireReview} />
                {(match.concussionSubstitutes?.length ?? 0) > 0 && (
                  <div className="space-y-1.5 rounded-2xl border border-amber-500/40 bg-amber-950/25 p-3">
                    <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                      Concussion Substitute (ICC Clause 1.2.7)
                    </div>
                    {match.concussionSubstitutes!.map((cs) => (
                      <div
                        key={cs.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/25 bg-slate-950/70 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-rose-300 line-through">
                            {cs.replacedPlayerName}
                          </span>
                          <span className="mx-1.5 text-slate-400">→</span>
                          <span className="font-bold text-emerald-300">
                            {cs.replacementPlayerName}
                          </span>
                          <span className="ml-2 text-[10px] text-slate-400">
                            ({cs.roleCategory})
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                          <span
                            className={`rounded border px-1.5 py-0.5 ${
                              cs.allowBowling
                                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                                : "border-amber-500/40 bg-amber-500/15 text-amber-200"
                            }`}
                          >
                            {cs.allowBowling
                              ? "Bowling Allowed"
                              : "Batting & Fielding Only"}
                          </span>
                          {cs.refereeApproved && (
                            <span className="rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-sky-200">
                              Referee Approved
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {activeCelebrationDisplay && (
                  <ActiveCelebrationBanner
                    event={activeCelebrationDisplay.event}
                    teamACode={match.teamACode}
                    teamBCode={match.teamBCode}
                    currentLegalBalls={activeCelebrationDisplay.currentLegalBalls}
                    isCheckpointMode={activeCelebrationDisplay.isCheckpointMode}
                    isReplay={activeCelebrationDisplay.isReplay}
                    onDismiss={handleDismissCelebration}
                  />
                )}

                {/* Striker / Non-Striker / Bowler & Target Strip */}
                <div className="rounded-2xl border border-slate-800/85 bg-slate-900/75 p-4 backdrop-blur-md sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-white">
                        <Activity className="h-4 w-4 text-rose-400" />
                        <span>Live Match Center</span>
                      </h2>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide ${
                          activeMode === "checkpoints"
                            ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                            : "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                        }`}
                      >
                        {activeMode === "checkpoints"
                          ? "Over Checkpoints (10/15/20/30 Ov)"
                          : "Ball-by-Ball Live"}
                      </span>
                    </div>
                    {drs && (
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                        <span className="rounded-lg border border-sky-500/35 bg-sky-500/10 px-2.5 py-1 text-sky-200">
                          {match.teamACode} DRS: {drs.teamA}/{drsTotal}
                        </span>
                        <span className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-amber-200">
                          {match.teamBCode} DRS: {drs.teamB}/{drsTotal}
                        </span>
                      </div>
                    )}
                  </div>

                  {!hasStrip ? (
                    <div className="mt-3 space-y-3">
                      <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/60 p-5 text-center text-xs text-slate-400">
                        Live batter/bowler strip has not been updated yet for this match.
                      </div>
                      <ProjectedScoreStrip
                        innings={activeInn}
                        format={match.format}
                        isMatchCompleted={isCompleted}
                        isChase={isActiveChase}
                      />
                    </div>
                  ) : (
                    <div className="mt-3 space-y-3">
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3">
                          <MatchPlayerAvatar
                            name={strip?.strikerName}
                            avatarUrl={playerAvatars.resolve(strip?.strikerName)}
                            tone="emerald"
                            sizeClass="h-9 w-9 text-[11px]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                              Striker *
                            </div>
                            <div className="mt-0.5 flex items-baseline justify-between gap-2">
                              <span className="truncate text-sm font-black text-white">
                                {strip?.strikerName || "—"}
                              </span>
                              {strikerStats && (
                                <span className="shrink-0 font-mono text-xs font-extrabold text-emerald-200">
                                  {strikerStats.runs}({strikerStats.balls})
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-950/75 p-3">
                          <MatchPlayerAvatar
                            name={strip?.nonStrikerName}
                            avatarUrl={playerAvatars.resolve(strip?.nonStrikerName)}
                            tone="slate"
                            sizeClass="h-9 w-9 text-[11px]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                              Non-Striker
                            </div>
                            <div className="mt-0.5 flex items-baseline justify-between gap-2">
                              <span className="truncate text-sm font-bold text-slate-200">
                                {strip?.nonStrikerName || "—"}
                              </span>
                              {nonStrikerStats && (
                                <span className="shrink-0 font-mono text-xs font-bold text-slate-300">
                                  {nonStrikerStats.runs}({nonStrikerStats.balls})
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2.5 rounded-xl border border-sky-500/30 bg-sky-950/20 p-3">
                          <MatchPlayerAvatar
                            name={strip?.bowlerName}
                            avatarUrl={playerAvatars.resolve(strip?.bowlerName)}
                            tone="sky"
                            sizeClass="h-9 w-9 text-[11px]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
                              Bowling
                            </div>
                            <div className="mt-0.5 flex items-baseline justify-between gap-2">
                              <span className="truncate text-sm font-black text-white">
                                {strip?.bowlerName || "—"}
                              </span>
                              {bowlerStats && (
                                <div className="flex shrink-0 items-center gap-1.5 font-mono text-xs font-extrabold text-sky-200">
                                  <span>
                                    {bowlerStats.wickets}-{bowlerStats.runs} (
                                    {bowlerStats.overs})
                                  </span>
                                  {bowlerStats.maidens > 0 && (
                                    <span className="text-[11px] font-bold text-slate-300">
                                      {bowlerStats.maidens}M
                                    </span>
                                  )}
                                  {(bowlerStats.wicketMaidens ?? 0) > 0 && (
                                    <span
                                      title={`${bowlerStats.wicketMaidens} wicket maiden${bowlerStats.wicketMaidens === 1 ? "" : "s"}`}
                                      className="inline-flex items-center rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-black uppercase text-amber-300 ring-1 ring-amber-400/35"
                                    >
                                      {(bowlerStats.wicketMaidens ?? 0) > 1
                                        ? `${bowlerStats.wicketMaidens}WM`
                                        : "WM"}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      {activeChaseMetrics ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/40 bg-sky-950/25 px-3 py-2 text-xs font-bold">
                          <div className="flex flex-wrap gap-2">
                            <span className="rounded-lg border border-amber-500/35 bg-amber-500/15 px-2.5 py-1 font-mono text-amber-200">
                              Target: {activeChaseMetrics.target}
                            </span>
                            <span className="rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 font-mono text-emerald-200">
                              CRR: {activeChaseMetrics.crrFormatted}
                            </span>
                            {activeChaseMetrics.rrrFormatted !== null && (
                              <span className="rounded-lg border border-rose-500/35 bg-rose-500/15 px-2.5 py-1 font-mono text-rose-200">
                                RRR: {activeChaseMetrics.rrrFormatted}
                              </span>
                            )}
                          </div>
                          <span className="font-extrabold text-white">
                            {activeChaseMetrics.equationText}
                          </span>
                        </div>
                      ) : (
                        (strip?.targetRuns ||
                          strip?.requiredRunRate ||
                          strip?.projectedScore) && (
                          <div className="flex flex-wrap gap-2 text-xs font-bold">
                            {typeof strip?.targetRuns === "number" &&
                              strip.targetRuns > 0 && (
                                <span className="rounded-lg border border-amber-500/35 bg-amber-500/15 px-3 py-1 text-amber-200">
                                  Target: {strip.targetRuns}
                                </span>
                              )}
                            {strip?.requiredRunRate && (
                              <span className="rounded-lg border border-rose-500/35 bg-rose-500/15 px-3 py-1 text-rose-200">
                                RRR: {strip.requiredRunRate}
                              </span>
                            )}
                            {strip?.projectedScore && !isActiveChase && (
                              <span className="rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-3 py-1 text-emerald-200">
                                Projected: {strip.projectedScore}
                              </span>
                            )}
                          </div>
                        )
                      )}

                      {strip?.recentBalls && strip.recentBalls.length > 0 && (
                        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
                          <div className="mb-2 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                            Recent Balls
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {strip.recentBalls.slice(-12).map((ball, i) => {
                              const upper = ball.trim().toUpperCase();
                              const isWicket =
                                upper === "W" || upper.endsWith("+W");
                              const isSix = upper === "6";
                              const isFour = upper === "4";
                              const isExtra =
                                upper.includes("WD") ||
                                upper.includes("NB") ||
                                upper.endsWith("B");
                              const chipClass = isWicket
                                ? "border-rose-400 bg-rose-600 text-white"
                                : isSix
                                  ? "border-amber-400 bg-amber-500 text-slate-950"
                                  : isFour
                                    ? "border-emerald-400 bg-emerald-600 text-white"
                                    : isExtra
                                      ? "border-sky-500/50 bg-sky-500/20 text-sky-200"
                                      : "border-slate-700 bg-slate-900 text-slate-200";
                              return (
                                <span
                                  key={`${i}-${ball}`}
                                  className={`inline-flex h-8 min-w-[2rem] items-center justify-center rounded-full border px-2 font-mono text-xs font-black ${chipClass}`}
                                >
                                  {ball}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <ProjectedScoreStrip
                        innings={activeInn}
                        format={match.format}
                        isMatchCompleted={isCompleted}
                        isChase={isActiveChase}
                      />
                    </div>
                  )}
                </div>

                {recentMoments.length > 0 && (
                  <div className="rounded-2xl border border-indigo-500/25 bg-slate-900/75 p-4 backdrop-blur-md">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-indigo-300">
                        <Sparkles className="h-3.5 w-3.5" />
                        Recent Milestones &amp; Wickets
                      </span>
                      <span className="text-[10px] text-slate-400">
                        Tap any moment to replay banner
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {recentMoments.slice(0, 8).map((ev) => {
                        const isWkt =
                          ev.kind === "WICKET" ||
                          ev.kind === "THREE_FOR" ||
                          ev.kind === "FIVE_FOR";
                        return (
                          <button
                            key={`moment-${ev.id}`}
                            type="button"
                            onClick={() => setReplayedCelebration(ev)}
                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                              isWkt
                                ? "border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-200 hover:bg-fuchsia-500/20"
                                : "border-indigo-400/40 bg-indigo-500/10 text-indigo-100 hover:bg-indigo-500/20"
                            }`}
                          >
                            <span
                              className={`rounded px-1.5 py-0 text-[9px] font-black ${
                                isWkt
                                  ? "bg-fuchsia-500 text-white"
                                  : "bg-amber-400 text-slate-950"
                              }`}
                            >
                              {celebrationShortChip(ev.kind)}
                            </span>
                            <span>{ev.playerName}</span>
                            <span className="font-mono text-[10px] text-slate-300">
                              {ev.statLine}
                            </span>
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold text-amber-300">
                              <RotateCcw className="h-2.5 w-2.5" />
                              Replay
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Over Checkpoints */}
                {checkpoints.length > 0 && (
                  <div className="rounded-2xl border border-slate-800/85 bg-slate-900/75 p-4 backdrop-blur-md sm:p-5">
                    <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
                      Over Checkpoints
                    </h3>
                    <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {checkpoints.map((cp, idx) => {
                        const inn = match.innings[cp.inningsIndex];
                        const teamLabel =
                          inn?.battingTeamCode || `Inn ${cp.inningsIndex + 1}`;
                        return (
                          <div
                            key={`${cp.inningsIndex}-${cp.over}-${idx}`}
                            className="rounded-xl border border-slate-800 bg-slate-950/75 p-3 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-extrabold text-amber-300">
                                {teamLabel} • {cp.over} Ov
                              </span>
                              <span className="font-mono text-sm font-black text-white">
                                {cp.teamScore}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                              <span>Wickets: {cp.wickets}</span>
                              {cp.runRate && <span>RR: {cp.runRate}</span>}
                            </div>
                            {cp.note && (
                              <p className="mt-1 text-[11px] font-medium text-slate-300">
                                {cp.note}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* DRS History Log */}
                {(match.drsHistory?.length ?? 0) > 0 && (
                  <div className="rounded-2xl border border-slate-800/85 bg-slate-900/75 p-4 backdrop-blur-md sm:p-5">
                    <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
                      DRS History ({match.drsHistory!.length})
                    </h3>
                    <div className="mt-3 space-y-2">
                      {match.drsHistory!.map((ev) => {
                        const tCode =
                          ev.teamSide === "A"
                            ? match.teamACode
                            : match.teamBCode;
                        const evState = ev.status ?? ev.outcome;
                        const badgeClass =
                          evState === "OVERTURNED"
                            ? "border-emerald-500/45 bg-emerald-500/20 text-emerald-200"
                            : evState === "UMPIRES_CALL"
                              ? "border-sky-500/45 bg-sky-500/20 text-sky-200"
                              : "border-amber-500/45 bg-amber-500/20 text-amber-200";
                        return (
                          <div
                            key={ev.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 text-xs"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`rounded border px-2 py-0.5 text-[10px] font-black uppercase ${badgeClass}`}
                              >
                                {evState === "OVERTURNED"
                                  ? "Overturned"
                                  : evState === "UMPIRES_CALL"
                                    ? "Umpire's Call"
                                    : "Held / Retained"}
                              </span>
                              <span className="font-bold text-white">
                                {tCode} • {ev.reviewType.replace("_", " ")}
                              </span>
                              {ev.over && (
                                <span className="font-mono text-[11px] text-slate-400">
                                  ({ev.over} ov)
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-300">
                              {ev.originalDecision.replace("_", " ")} →{" "}
                              <strong className="text-white">
                                {(
                                  ev.finalDecision ?? ev.originalDecision
                                ).replace("_", " ")}
                              </strong>{" "}
                              •{" "}
                              {ev.reviewRetained
                                ? "Review Retained"
                                : "Review Lost"}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <DroppedCatchesAndSubsPanel
                  droppedCatches={match.droppedCatches}
                  activeSubs={
                    match.activeSubstituteFielders ??
                    match.liveStrip?.activeSubstituteFielders
                  }
                />

                {/* Commentary Feed (Merged Internal + Synced External Feed) */}
                <div className="rounded-2xl border border-slate-800/85 bg-slate-900/75 p-4 backdrop-blur-md sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-black uppercase tracking-wider text-sky-300">
                      Commentary Feed ({commentary.length})
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: "all", label: "All" },
                          { id: "over_summary", label: "Overs" },
                          { id: "wicket", label: "Wickets" },
                          { id: "drs", label: "DRS" },
                          { id: "feed", label: "Feed" },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setCommentaryFilter(tab.id)}
                          className={`cursor-pointer rounded-lg border px-2 py-1 text-[10px] font-extrabold transition ${
                            commentaryFilter === tab.id
                              ? "border-amber-400 bg-amber-500/20 text-amber-200"
                              : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-white"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setWalletOpen(true)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-indigo-400/45 bg-indigo-500/15 px-2.5 py-1 text-[10px] font-extrabold text-indigo-100 hover:bg-indigo-500/25"
                      >
                        <Wallet className="h-3 w-3 text-amber-300" />
                        Open Wallet
                      </button>
                    </div>
                  </div>
                  {filteredCommentary.length === 0 ? (
                    <div className="mt-3 rounded-xl border border-dashed border-slate-800 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
                      {commentaryFilter === "feed"
                        ? "No external commentary synced yet. Synced feed updates from /admin/matches appear here automatically."
                        : "No commentary entries match this filter yet."}
                    </div>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {filteredCommentary.map((item) => {
                        if (item.kind === "over_summary") {
                          return (
                            <div
                              key={`${item.id}-${item.over}`}
                              className="rounded-xl border border-amber-500/45 bg-gradient-to-r from-amber-950/45 via-slate-900/95 to-indigo-950/40 px-3.5 py-2.5 text-xs shadow-sm"
                            >
                              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="rounded bg-amber-400 px-2 py-0.5 text-[10px] font-black uppercase text-slate-950">
                                    End of Over{" "}
                                    {item.overSummary?.overNumber ?? item.over}
                                  </span>
                                  {item.overSummary?.isWicketMaiden ? (
                                    <span className="rounded border border-fuchsia-400/60 bg-fuchsia-500/20 px-2 py-0.5 text-[9px] font-black uppercase text-fuchsia-200">
                                      WICKET MAIDEN
                                    </span>
                                  ) : item.overSummary?.isMaiden ? (
                                    <span className="rounded border border-emerald-400/60 bg-emerald-500/20 px-2 py-0.5 text-[9px] font-black uppercase text-emerald-200">
                                      MAIDEN
                                    </span>
                                  ) : null}
                                  {item.overSummary?.bowlerName && (
                                    <span className="text-[11px] font-bold text-sky-200">
                                      {item.overSummary.bowlerName}
                                    </span>
                                  )}
                                </div>
                                <span className="text-[10px] font-semibold text-slate-400">
                                  Inn {item.inningsIndex + 1}
                                </span>
                              </div>
                              <p className="font-semibold leading-relaxed text-amber-100">
                                {item.text}
                              </p>
                            </div>
                          );
                        }

                        const kindBadge =
                          item.kind === "wicket"
                            ? "border-rose-500/45 bg-rose-500/20 text-rose-200"
                            : item.kind === "milestone"
                              ? "border-amber-500/45 bg-amber-500/20 text-amber-200"
                              : item.kind === "drs"
                                ? "border-sky-500/45 bg-sky-500/20 text-sky-200"
                                : "border-slate-700 bg-slate-900 text-slate-300";
                        const isHighlightEvent =
                          item.kind === "wicket" ||
                          item.kind === "drs" ||
                          item.kind === "milestone";
                        const mentionedPlayer = isHighlightEvent
                          ? playerAvatars.findMentioned(item.text)
                          : null;
                        return (
                          <div
                            key={`${item.id}-${item.over}`}
                            className={`flex items-start gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
                              item.isExternal
                                ? "border-indigo-500/30 bg-indigo-950/15"
                                : "border-slate-800 bg-slate-950/75"
                            }`}
                          >
                            <div className="shrink-0 space-y-1 text-center">
                              <div className="font-mono text-[11px] font-black text-amber-300">
                                {item.over || "—"}
                              </div>
                              <span
                                className={`inline-block rounded border px-1.5 py-0.5 text-[9px] font-black uppercase ${kindBadge}`}
                              >
                                {item.kind}
                              </span>
                            </div>
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {mentionedPlayer && (
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full border py-0.5 pl-0.5 pr-2 text-[9px] font-extrabold ${kindBadge}`}
                                  >
                                    <MatchPlayerAvatar
                                      name={mentionedPlayer.name}
                                      avatarUrl={mentionedPlayer.avatarUrl}
                                      tone={
                                        item.kind === "wicket"
                                          ? "rose"
                                          : item.kind === "milestone"
                                            ? "amber"
                                            : "sky"
                                      }
                                      sizeClass="h-4 w-4 text-[7px]"
                                    />
                                    <span>{mentionedPlayer.name}</span>
                                  </span>
                                )}
                                <span
                                  className={`rounded-full px-2 py-0 text-[9px] font-extrabold ${
                                    item.isExternal
                                      ? "border border-indigo-400/40 bg-indigo-500/15 text-indigo-200"
                                      : "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                  }`}
                                >
                                  {item.sourceLabel}
                                </span>
                                <span className="text-[10px] text-slate-500">
                                  Inn {item.inningsIndex + 1}
                                </span>
                              </div>
                              <p className="leading-relaxed text-slate-200">
                                {item.text}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            );
          })()}

          {/* TAB: SUMMARY / INFO */}
          {activeTab === "summary" && (
            <section className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 backdrop-blur-md sm:p-6">
              <h2 className="text-base font-bold text-white">
                Match Info &amp; Snapshot Status
              </h2>
              <dl className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <dt className="text-slate-400">Series</dt>
                  <dd className="mt-0.5 font-bold text-white">
                    {match.seriesName}
                  </dd>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <dt className="text-slate-400">Match &amp; Format</dt>
                  <dd className="mt-0.5 font-bold text-white">
                    {match.matchTitle} ({match.format})
                  </dd>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <dt className="text-slate-400">Venue</dt>
                  <dd className="mt-0.5 font-bold text-white">{match.venue}</dd>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <dt className="text-slate-400">Date &amp; Time (IST)</dt>
                  <dd className="mt-0.5 font-bold text-white">
                    {match.startTimeDisplayIst}
                  </dd>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <dt className="text-slate-400">Toss</dt>
                  <dd className="mt-0.5 font-bold text-white">
                    {match.toss?.summary ||
                      match.tossSummary ||
                      "To be updated at toss"}
                  </dd>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <dt className="text-slate-400">Squad Status</dt>
                  <dd className="mt-0.5 font-bold text-white">
                    {match.squadDeclared
                      ? "Declared (see Squads tab)"
                      : "Squad TBA — awaiting admin selection"}
                  </dd>
                </div>
                {match.drsReviews && (
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 sm:col-span-2">
                    <dt className="text-slate-400">DRS Reviews Remaining</dt>
                    <dd className="mt-1 flex flex-wrap gap-3 font-bold text-white">
                      <span>
                        {match.teamACode}: {match.drsReviews.teamA}/
                        {match.drsReviews.totalPerTeam ?? 2}
                      </span>
                      <span>
                        {match.teamBCode}: {match.drsReviews.teamB}/
                        {match.drsReviews.totalPerTeam ?? 2}
                      </span>
                    </dd>
                  </div>
                )}
                {match.matchOfficials?.umpires && (
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                    <dt className="text-slate-400">On-field Umpires</dt>
                    <dd className="mt-0.5 font-bold text-white">
                      {match.matchOfficials.umpires}
                    </dd>
                  </div>
                )}
                {match.matchOfficials?.tvUmpire && (
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                    <dt className="text-slate-400">TV Umpire</dt>
                    <dd className="mt-0.5 font-bold text-white">
                      {match.matchOfficials.tvUmpire}
                    </dd>
                  </div>
                )}
                {match.matchOfficials?.referee && (
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                    <dt className="text-slate-400">Match Referee</dt>
                    <dd className="mt-0.5 font-bold text-white">
                      {match.matchOfficials.referee}
                    </dd>
                  </div>
                )}
                {match.matchOfficials?.weather && (
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                    <dt className="text-slate-400">Weather</dt>
                    <dd className="mt-0.5 font-bold text-white">
                      {match.matchOfficials.weather}
                    </dd>
                  </div>
                )}
                {match.matchOfficials?.pitchReport && (
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 sm:col-span-2">
                    <dt className="text-slate-400">Pitch Report</dt>
                    <dd className="mt-1 whitespace-pre-line font-semibold text-slate-200">
                      {match.matchOfficials.pitchReport}
                    </dd>
                  </div>
                )}
                {match.playerOfTheMatch && (
                  <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 sm:col-span-2">
                    <dt className="text-amber-300/90">Player of the Match</dt>
                    <dd className="mt-0.5 font-extrabold text-amber-200">
                      {match.playerOfTheMatch}
                    </dd>
                  </div>
                )}
                {match.ballByBallNotes && (
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 sm:col-span-2">
                    <dt className="text-slate-400">Match / Key Overs Notes</dt>
                    <dd className="mt-1 whitespace-pre-line font-semibold text-slate-200">
                      {match.ballByBallNotes}
                    </dd>
                  </div>
                )}
              </dl>
            </section>
          )}

          {/* TAB: SCORECARD */}
          {activeTab === "scorecard" && (
            <section className="space-y-4">
              {match.innings.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/60 p-8 text-center text-xs text-slate-400">
                  No score snapshot published yet. Between-overs / end-of-innings
                  tables will appear here once updated from{" "}
                  <Link
                    href="/admin/matches"
                    className="font-semibold text-amber-400 underline"
                  >
                    Matches Admin Desk
                  </Link>
                  .
                </div>
              ) : (
                (() => {
                  const visibleScorecardInnings =
                    match.format === "Test"
                      ? match.innings
                      : match.innings.slice(0, 2);
                  const safeIdx = Math.min(
                    selectedInningsIdx,
                    Math.max(0, visibleScorecardInnings.length - 1)
                  );
                  const inn = visibleScorecardInnings[safeIdx];
                  const rr = computeInningsRunRate(inn.runs, inn.overs);
                  const ex = inn.extras;
                  const extrasByes = ex?.byes ?? 0;
                  const extrasLb = ex?.legByes ?? 0;
                  const extrasW = ex?.wides ?? 0;
                  const extrasNb = ex?.noBalls ?? 0;
                  const extrasP = ex?.penalty ?? 0;
                  const extrasTotal =
                    ex?.total ?? deriveInningsExtrasTotal(ex);
                  const rawFowList =
                    Array.isArray(inn.fallOfWicketsList) &&
                    inn.fallOfWicketsList.length > 0
                      ? inn.fallOfWicketsList
                      : deriveFallOfWicketsFromInnings(inn);
                  const displayFowList = sortFallOfWicketsEntries(rawFowList);
                  const hasFowList = displayFowList.length > 0;
                  const hasFowStrings =
                    Array.isArray(inn.fallOfWickets) &&
                    inn.fallOfWickets.length > 0;
                  const displayPowerplays = (
                    Array.isArray(inn.powerplays) && inn.powerplays.length > 0
                      ? inn.powerplays
                      : derivePowerplaysFromInnings(inn, match.checkpoints)
                  ).map((pp) => ({
                    ...pp,
                    overs: formatPowerplayOversRange(pp.overs),
                  }));
                  const hasPowerplays = displayPowerplays.length > 0;
                  const storedPartnerships = Array.isArray(inn.partnerships)
                    ? inn.partnerships
                    : [];
                  const storedIntegrity =
                    storedPartnerships.length > 0
                      ? validatePartnershipsIntegrity(storedPartnerships, inn)
                      : { hasAnomaly: true, warnings: [] };
                  const displayPartnerships =
                    storedPartnerships.length > 0 && !storedIntegrity.hasAnomaly
                      ? storedPartnerships
                      : derivePartnershipsFromInnings(inn, inn.extras, {
                          preservePerStandExtras: storedPartnerships,
                          activeStrikerName: match.liveStrip?.strikerName,
                          activeNonStrikerName: match.liveStrip?.nonStrikerName,
                        });
                  const hasPartnerships = displayPartnerships.length > 0;

                  return (
                    <div className="space-y-4">
                      {/* Match Result Line + Innings Switcher Pills */}
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-3.5 sm:p-4">
                        {(match.resultSummary || match.liveNote) && (
                          <p
                            className={`mb-2.5 text-xs font-extrabold ${
                              isLive ? "text-rose-300" : "text-emerald-300"
                            }`}
                          >
                            {match.resultSummary || match.liveNote}
                          </p>
                        )}
                        <div className="flex flex-wrap gap-2">
                          {visibleScorecardInnings.map((item, idx) => {
                            const active = idx === safeIdx;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => setSelectedInningsIdx(idx)}
                                className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-extrabold transition ${
                                  active
                                    ? "border-emerald-500 bg-emerald-600 text-white shadow-[0_0_16px_rgba(16,185,129,0.28)]"
                                    : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500 hover:text-white"
                                }`}
                              >
                                <span>
                                  {item.battingTeamCode} (
                                  {ordinalInningsLabel(item.inningsNumber)})
                                </span>
                                <span
                                  className={`font-mono text-[11px] ${
                                    active
                                      ? "text-emerald-100"
                                      : "text-slate-400"
                                  }`}
                                >
                                  {item.runs}-{item.wickets}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Over Checkpoints Strip (15 / 20 / 30 Ov milestones) */}
                      {match.checkpoints && match.checkpoints.length > 0 && (
                        <div className="rounded-2xl border border-amber-500/30 bg-amber-950/20 p-3.5">
                          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-300">
                            <Clock className="h-3.5 w-3.5" />
                            <span>Over Checkpoints</span>
                          </div>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                            {match.checkpoints.map((cp, idx) => (
                              <div
                                key={`${cp.inningsIndex}-${cp.over}-${idx}`}
                                className="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 text-xs"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-extrabold text-amber-200">
                                    Inn {cp.inningsIndex + 1} • {cp.over} Ov
                                  </span>
                                  <span className="font-mono font-black text-emerald-300">
                                    {cp.teamScore}
                                    {cp.runRate ? ` (RR ${cp.runRate})` : ""}
                                  </span>
                                </div>
                                {cp.note && (
                                  <p className="mt-1 text-[11px] text-slate-300">
                                    {cp.note}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Innings Card */}
                      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80 shadow-[0_10px_32px_rgba(0,0,0,0.45)]">
                        {/* Solid Emerald Innings Header Bar */}
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-700 px-4 py-3 text-white">
                          <h2 className="text-sm font-black sm:text-base">
                            {inn.battingTeamName || inn.battingTeamCode}
                          </h2>
                          <div className="font-mono text-sm font-black sm:text-base">
                            {inn.runs}-{inn.wickets}{" "}
                            <span className="font-semibold text-emerald-100">
                              ({inn.overs} Ov)
                            </span>
                          </div>
                        </div>

                        <div className="space-y-6 p-4">
                          <ProjectedScoreStrip
                            innings={inn}
                            format={match.format}
                            isMatchCompleted={isCompleted}
                            isInningsFinished={safeIdx < visibleScorecardInnings.length - 1}
                            isChase={safeIdx === 1}
                          />

                          {/* Batting Table */}
                          <div>
                            {inn.batting.length === 0 ? (
                              <p className="text-xs text-slate-500">
                                Batting snapshot not added for this innings yet.
                              </p>
                            ) : (
                              <div className="overflow-x-auto">
                                <table className="w-full min-w-[640px] text-left text-xs">
                                  <thead>
                                    <tr className="border-b border-slate-800 bg-slate-950/70 text-[10px] uppercase tracking-wider text-slate-400">
                                      <th className="px-2 py-2.5 font-semibold">
                                        Batter
                                      </th>
                                      <th className="px-2 py-2.5 text-right font-semibold">
                                        R
                                      </th>
                                      <th className="px-2 py-2.5 text-right font-semibold">
                                        B
                                      </th>
                                      <th className="px-2 py-2.5 text-right font-semibold">
                                        4s
                                      </th>
                                      <th className="px-2 py-2.5 text-right font-semibold">
                                        6s
                                      </th>
                                      <th className="px-2 py-2.5 text-right font-semibold">
                                        SR
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-800/70">
                                    {inn.batting.map((b) => {
                                      const roleMeta =
                                        leadershipRoleByName.get(
                                          b.name.trim().toLowerCase()
                                        );
                                      const tagParts = [
                                        roleMeta?.isCaptain ? "c" : "",
                                        roleMeta?.isWicketkeeper ? "wk" : "",
                                      ]
                                        .filter(Boolean)
                                        .join(" & ");
                                      const dismissalDisplay =
                                        formatDismissalDisplay(b);
                                      return (
                                        <tr
                                          key={b.id}
                                          className="hover:bg-slate-800/35"
                                        >
                                          <td className="px-2 py-2.5">
                                            <div className="flex items-center gap-2">
                                              <MatchPlayerAvatar
                                                name={b.name}
                                                avatarUrl={playerAvatars.resolve(
                                                  b.name,
                                                  b.playerId
                                                )}
                                                tone="sky"
                                                sizeClass="h-6 w-6 text-[9px]"
                                              />
                                              <div className="min-w-0">
                                                <div className="whitespace-nowrap font-bold text-sky-300">
                                                  {b.name}
                                                  {tagParts ? (
                                                    <span className="ml-1 text-[11px] font-semibold text-amber-300">
                                                      ({tagParts})
                                                    </span>
                                                  ) : null}
                                                </div>
                                                <div className="mt-0.5 text-[11px] text-slate-400">
                                                  {dismissalDisplay}
                                                </div>
                                              </div>
                                            </div>
                                          </td>
                                          <td className="px-2 py-2.5 text-right font-black tabular-nums text-white">
                                            {b.runs}
                                          </td>
                                          <td className="px-2 py-2.5 text-right tabular-nums text-slate-300">
                                            {b.balls}
                                          </td>
                                          <td className="px-2 py-2.5 text-right tabular-nums text-slate-300">
                                            {b.fours}
                                          </td>
                                          <td className="px-2 py-2.5 text-right tabular-nums text-slate-300">
                                            {b.sixes}
                                          </td>
                                          <td className="px-2 py-2.5 text-right tabular-nums text-slate-300">
                                            {computeBatterStrikeRate(
                                              b.runs,
                                              b.balls
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )}

                            {/* Summary Rows: Extras, Total, Did not Bat */}
                            <div className="mt-2 divide-y divide-slate-800/80 rounded-xl border border-slate-800/80 bg-slate-950/70 px-3 text-xs">
                              {ex && (
                                <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                                  <span className="font-bold text-slate-300">
                                    Extras
                                  </span>
                                  <span className="font-mono text-slate-200">
                                    <strong className="text-white">
                                      {extrasTotal}
                                    </strong>{" "}
                                    <span className="text-slate-400">
                                      (b {extrasByes}, lb {extrasLb}, w{" "}
                                      {extrasW}, nb {extrasNb}, p {extrasP})
                                    </span>
                                  </span>
                                </div>
                              )}
                              <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                                <span className="font-bold text-slate-200">
                                  Total
                                </span>
                                <span className="font-mono text-slate-200">
                                  <strong className="text-emerald-300">
                                    {inn.runs}-{inn.wickets}
                                  </strong>{" "}
                                  <span className="text-slate-400">
                                    ({inn.overs} Overs, RR: {rr})
                                  </span>
                                </span>
                              </div>
                              {inn.didNotBat && inn.didNotBat.length > 0 && (
                                <div className="flex flex-wrap items-baseline justify-between gap-2 py-2.5">
                                  <span className="font-bold text-slate-300">
                                    Did not Bat
                                  </span>
                                  <span className="text-sky-300">
                                    {inn.didNotBat.join(", ")}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Bowling Table */}
                          <div>
                            <h3 className="mb-2 text-[11px] font-black uppercase tracking-wider text-slate-400">
                              Bowling
                            </h3>
                            {inn.bowling.length === 0 ? (
                              <p className="text-xs text-slate-500">
                                Bowling snapshot not added for this innings yet.
                              </p>
                            ) : (
                              <div className="overflow-x-auto">
                                <table className="w-full min-w-[640px] text-left text-xs">
                                  <thead>
                                    <tr className="border-b border-slate-800 bg-slate-950/70 text-[10px] uppercase tracking-wider text-slate-400">
                                      <th className="px-2 py-2.5 font-semibold">
                                        Bowler
                                      </th>
                                      <th className="px-2 py-2.5 text-right font-semibold">
                                        O
                                      </th>
                                      <th className="px-2 py-2.5 text-right font-semibold">
                                        M
                                      </th>
                                      <th className="px-2 py-2.5 text-right font-semibold">
                                        R
                                      </th>
                                      <th className="px-2 py-2.5 text-right font-semibold">
                                        W
                                      </th>
                                      <th className="px-2 py-2.5 text-right font-semibold">
                                        NB
                                      </th>
                                      <th className="px-2 py-2.5 text-right font-semibold">
                                        WD
                                      </th>
                                      <th className="px-2 py-2.5 text-right font-semibold">
                                        ECO
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-800/70">
                                    {inn.bowling.map((bw) => (
                                      <tr
                                        key={bw.id}
                                        className="hover:bg-slate-800/35"
                                      >
                                        <td className="whitespace-nowrap px-2 py-2.5 font-bold text-sky-300">
                                          <div className="flex items-center gap-2">
                                            <MatchPlayerAvatar
                                              name={bw.name}
                                              avatarUrl={playerAvatars.resolve(
                                                bw.name,
                                                bw.id
                                              )}
                                              tone="amber"
                                              sizeClass="h-6 w-6 text-[9px]"
                                            />
                                            <span>{bw.name}</span>
                                          </div>
                                        </td>
                                        <td className="px-2 py-2.5 text-right tabular-nums text-slate-300">
                                          {bw.overs}
                                        </td>
                                        <td className="px-2 py-2.5 text-right tabular-nums text-slate-300">
                                          <span>{Number(bw.maidens ?? 0)}</span>
                                          {Number(bw.wicketMaidens ?? 0) > 0 && (
                                            <span
                                              title={`${Number(bw.wicketMaidens ?? 0)} wicket maiden${Number(bw.wicketMaidens ?? 0) === 1 ? "" : "s"}`}
                                              className="ml-1 inline-flex items-center rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-black uppercase tracking-tight text-amber-300 ring-1 ring-amber-400/35"
                                            >
                                              {Number(bw.wicketMaidens ?? 0) > 1
                                                ? `${Number(bw.wicketMaidens ?? 0)}WM`
                                                : "WM"}
                                            </span>
                                          )}
                                        </td>
                                        <td className="px-2 py-2.5 text-right tabular-nums text-slate-300">
                                          {bw.runs}
                                        </td>
                                        <td className="px-2 py-2.5 text-right font-black tabular-nums text-amber-300">
                                          {bw.wickets}
                                        </td>
                                        <td className="px-2 py-2.5 text-right tabular-nums text-slate-300">
                                          {bw.noBalls ?? 0}
                                        </td>
                                        <td className="px-2 py-2.5 text-right tabular-nums text-slate-300">
                                          {bw.wides ?? 0}
                                        </td>
                                        <td className="px-2 py-2.5 text-right tabular-nums text-slate-300">
                                          {computeBowlerEconomy(
                                            bw.runs,
                                            bw.overs
                                          )}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>

                          {/* Fall of Wickets */}
                          {(hasFowList || hasFowStrings) && (
                            <div>
                              <h3 className="mb-2 text-[11px] font-black uppercase tracking-wider text-slate-400">
                                Fall of Wickets
                              </h3>
                              {hasFowList ? (
                                <div className="overflow-x-auto rounded-xl border border-slate-800/80 bg-slate-950/65">
                                  <table className="w-full min-w-[360px] text-left text-xs">
                                    <thead>
                                      <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                                        <th className="px-3 py-2 font-semibold">
                                          Player
                                        </th>
                                        <th className="px-3 py-2 text-right font-semibold">
                                          Score
                                        </th>
                                        <th className="px-3 py-2 text-right font-semibold">
                                          Over
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-800/70">
                                      {displayFowList.map((fow, idx) => {
                                        const matchedBat = inn.batting.find(
                                          (bt) =>
                                            bt.name.trim().toLowerCase() ===
                                              fow.player.trim().toLowerCase() ||
                                            isSameCricketer(bt.name, fow.player)
                                        );
                                        const fowDismissal =
                                          matchedBat &&
                                          matchedBat.dismissalType !== "not_out"
                                            ? formatDismissalDisplay(matchedBat)
                                            : "";
                                        const showFowLabel =
                                          Boolean(fowDismissal) &&
                                          (matchedBat?.fielderIsSubstitute ||
                                            fowDismissal.startsWith("c & b"));
                                        return (
                                          <tr
                                            key={`${fow.player}-${idx}`}
                                            title={fowDismissal || undefined}
                                          >
                                            <td className="px-3 py-2 font-bold text-sky-300">
                                              <span>{fow.player}</span>
                                              {showFowLabel && (
                                                <span className="ml-1.5 text-[10px] font-medium text-amber-300">
                                                  ({fowDismissal})
                                                </span>
                                              )}
                                            </td>
                                            <td className="px-3 py-2 text-right font-mono font-bold text-white">
                                              {fow.score}
                                            </td>
                                            <td className="px-3 py-2 text-right font-mono text-slate-300">
                                              {fow.over}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              ) : (
                                <div className="rounded-xl border border-slate-800/80 bg-slate-950/65 px-3 py-2.5 text-xs leading-relaxed text-slate-300">
                                  {inn.fallOfWickets!.join(" • ")}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Powerplays */}
                          {hasPowerplays && (
                            <div>
                              <h3 className="mb-2 text-[11px] font-black uppercase tracking-wider text-slate-400">
                                Powerplays
                              </h3>
                              <div className="overflow-x-auto rounded-xl border border-slate-800/80 bg-slate-950/65">
                                <table className="w-full min-w-[320px] text-left text-xs">
                                  <thead>
                                    <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                                      <th className="px-3 py-2 font-semibold">
                                        Powerplays
                                      </th>
                                      <th className="px-3 py-2 text-center font-semibold">
                                        Overs
                                      </th>
                                      <th className="px-3 py-2 text-right font-semibold">
                                        Runs
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-800/70">
                                    {displayPowerplays.map((pp, idx) => (
                                      <tr key={`${pp.label}-${idx}`}>
                                        <td className="px-3 py-2 font-bold text-white">
                                          {pp.label}
                                        </td>
                                        <td className="px-3 py-2 text-center font-mono text-slate-300">
                                          {pp.overs}
                                        </td>
                                        <td className="px-3 py-2 text-right font-mono font-bold text-emerald-300">
                                          {pp.runs}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}

                          {/* Partnerships */}
                          {hasPartnerships && (
                            <div>
                              <h3 className="mb-2 text-[11px] font-black uppercase tracking-wider text-slate-400">
                                Partnerships
                              </h3>
                              <div className="overflow-hidden rounded-xl border border-slate-800/80 bg-slate-950/65">
                                <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-b border-slate-800 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                  <span className="text-left">Batter 1</span>
                                  <span className="text-center">Partnership</span>
                                  <span className="text-right">Batter 2</span>
                                </div>
                                <div className="divide-y divide-slate-800/70">
                                  {displayPartnerships.map((pt, idx) => {
                                    const denom = Math.max(
                                      1,
                                      pt.batter1Runs + pt.batter2Runs
                                    );
                                    const leftPct = Math.round(
                                      (pt.batter1Runs / denom) * 100
                                    );
                                    const batRunsSum =
                                      pt.batterRuns ??
                                      pt.batter1Runs + pt.batter2Runs;
                                    const ptW = pt.wides ?? 0;
                                    const ptNb = pt.noBalls ?? 0;
                                    const ptB = pt.byes ?? 0;
                                    const ptLb = pt.legByes ?? 0;
                                    const ptPen = pt.penalty ?? 0;
                                    const ptCompSum =
                                      ptW + ptNb + ptB + ptLb + ptPen;
                                    const ptExtras =
                                      pt.extrasIncluded ??
                                      (ptCompSum > 0
                                        ? ptCompSum
                                        : Math.max(0, pt.totalRuns - batRunsSum));
                                    const standTotalRuns =
                                      pt.totalRuns >= batRunsSum + ptExtras
                                        ? pt.totalRuns
                                        : batRunsSum + ptExtras;
                                    return (
                                      <div
                                        key={`${pt.batter1Name}-${pt.batter2Name}-${idx}`}
                                        className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-3 py-2.5 text-xs"
                                      >
                                        <div className="flex min-w-0 items-center gap-1.5 text-left sm:gap-2">
                                          <MatchPlayerAvatar
                                            name={pt.batter1Name}
                                            avatarUrl={playerAvatars.resolve(
                                              pt.batter1Name
                                            )}
                                            tone="emerald"
                                            sizeClass="h-6 w-6 text-[9px] sm:h-7 sm:w-7"
                                          />
                                          <div className="min-w-0">
                                            <div className="truncate font-bold text-sky-300">
                                              {pt.batter1Name}
                                            </div>
                                            <div className="font-mono text-[11px] text-slate-300">
                                              {pt.batter1Runs}({pt.batter1Balls})
                                            </div>
                                          </div>
                                        </div>

                                        <div className="px-1 text-center">
                                          <div className="font-mono text-xs font-extrabold text-white sm:text-sm">
                                            {standTotalRuns}({pt.totalBalls})
                                          </div>
                                          <div className="mx-auto mt-1 flex h-1.5 w-20 overflow-hidden rounded-full bg-slate-800 sm:w-28">
                                            <div
                                              className="bg-emerald-500"
                                              style={{
                                                width: `${leftPct}%`,
                                              }}
                                            />
                                            <div
                                              className="bg-sky-500"
                                              style={{
                                                width: `${100 - leftPct}%`,
                                              }}
                                            />
                                          </div>
                                          <div className="mt-1 font-mono text-[9px] text-slate-400 sm:text-[10px]">
                                            bat {batRunsSum} • ext {ptExtras}
                                            {ptExtras > 0 &&
                                              ` (wd ${ptW}, nb ${ptNb}, b ${ptB}, lb ${ptLb}${
                                                ptPen > 0 ? `, pen ${ptPen}` : ""
                                              })`}
                                          </div>
                                        </div>

                                        <div className="flex min-w-0 items-center justify-end gap-1.5 text-right sm:gap-2">
                                          <div className="min-w-0">
                                            <div className="truncate font-bold text-sky-300">
                                              {pt.batter2Name}
                                            </div>
                                            <div className="font-mono text-[11px] text-slate-300">
                                              {pt.batter2Runs}({pt.batter2Balls})
                                            </div>
                                          </div>
                                          <MatchPlayerAvatar
                                            name={pt.batter2Name}
                                            avatarUrl={playerAvatars.resolve(
                                              pt.batter2Name
                                            )}
                                            tone="sky"
                                            sizeClass="h-6 w-6 text-[9px] sm:h-7 sm:w-7"
                                          />
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>
                          )}

                          <DroppedCatchesAndSubsPanel
                            droppedCatches={match.droppedCatches}
                            activeSubs={
                              safeIdx === match.innings.length - 1
                                ? (match.activeSubstituteFielders ??
                                  match.liveStrip?.activeSubstituteFielders)
                                : undefined
                            }
                            inningsIndex={safeIdx}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })()
              )}
            </section>
          )}

          {/* TAB: SQUADS */}
          {activeTab === "squads" &&
            (() => {
              const splitA = resolveTeamSquadSplit(
                match.teamASquad,
                match.teamASquadPool,
                match.playingXIA,
                match.playingXICaptainA,
                match.playingXIKeeperA
              );
              const splitB = resolveTeamSquadSplit(
                match.teamBSquad,
                match.teamBSquadPool,
                match.playingXIB,
                match.playingXICaptainB,
                match.playingXIKeeperB
              );

              if (
                !match.squadDeclared ||
                (splitA.basePool.length === 0 && splitB.basePool.length === 0)
              ) {
                return (
                  <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-950/60 p-8 text-center">
                    <Users className="mx-auto h-7 w-7 text-slate-500" />
                    <div className="mt-2 text-sm font-bold text-white">
                      {match.teamAName} vs {match.teamBName}
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      Squad TBA — awaiting admin selection
                    </p>
                  </div>
                );
              }

              const inASet = new Set(
                (xiChanges?.inA ?? []).map((n) => n.toLowerCase())
              );
              const outASet = new Set(
                (xiChanges?.outA ?? []).map((n) => n.toLowerCase())
              );
              const inBSet = new Set(
                (xiChanges?.inB ?? []).map((n) => n.toLowerCase())
              );
              const outBSet = new Set(
                (xiChanges?.outB ?? []).map((n) => n.toLowerCase())
              );
              const hasAnyDiff =
                inASet.size + outASet.size + inBSet.size + outBSet.size > 0;

              const benchAWithOut: MatchSquadMember[] = [...splitA.bench];
              for (const outName of xiChanges?.outA ?? []) {
                if (
                  !benchAWithOut.some(
                    (p) => p.name.toLowerCase() === outName.toLowerCase()
                  ) &&
                  !splitA.playingXI.some(
                    (p) => p.name.toLowerCase() === outName.toLowerCase()
                  )
                ) {
                  benchAWithOut.push({
                    id: `out-a-${outName}`,
                    name: outName,
                    role: "Player",
                    isPlayingXI: false,
                  });
                }
              }
              const benchBWithOut: MatchSquadMember[] = [...splitB.bench];
              for (const outName of xiChanges?.outB ?? []) {
                if (
                  !benchBWithOut.some(
                    (p) => p.name.toLowerCase() === outName.toLowerCase()
                  ) &&
                  !splitB.playingXI.some(
                    (p) => p.name.toLowerCase() === outName.toLowerCase()
                  )
                ) {
                  benchBWithOut.push({
                    id: `out-b-${outName}`,
                    name: outName,
                    role: "Player",
                    isPlayingXI: false,
                  });
                }
              }

              const staffA = match.supportStaffA ?? [];
              const staffB = match.supportStaffB ?? [];
              const hasSupportStaff = staffA.length > 0 || staffB.length > 0;
              const maxXiLen = Math.max(
                splitA.playingXI.length,
                splitB.playingXI.length
              );
              const maxBenchLen = Math.max(
                benchAWithOut.length,
                benchBWithOut.length
              );

              return (
                <section className="space-y-5">
                  {/* Soft Mint / Emerald Header Strip */}
                  <div className="flex items-center justify-between rounded-2xl border border-emerald-500/30 bg-emerald-950/45 px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <MatchTeamLogo
                        code={match.teamACode}
                        logoUrl={match.teamALogoUrl}
                        tone="sky"
                      />
                      <div>
                        <div className="text-sm font-black text-white">
                          {match.teamAName}
                        </div>
                        <div className="text-[10px] font-semibold text-emerald-300">
                          {splitA.playingXI.length > 0
                            ? `${splitA.playingXI.length} Playing XI`
                            : `${splitA.basePool.length} Squad`}
                        </div>
                      </div>
                    </div>

                    <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-200">
                      Squads
                    </span>

                    <div className="flex items-center gap-2.5 text-right">
                      <div>
                        <div className="text-sm font-black text-white">
                          {match.teamBName}
                        </div>
                        <div className="text-[10px] font-semibold text-emerald-300">
                          {splitB.playingXI.length > 0
                            ? `${splitB.playingXI.length} Playing XI`
                            : splitB.basePool.length > 0
                              ? `${splitB.basePool.length} Squad`
                              : "TBA"}
                        </div>
                      </div>
                      <MatchTeamLogo
                        code={match.teamBCode}
                        logoUrl={match.teamBLogoUrl}
                        tone="amber"
                      />
                    </div>
                  </div>

                  {hasAnyDiff && previousMatchInSeries && (
                    <div className="flex flex-wrap items-center justify-center gap-3 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 text-[11px] text-slate-300">
                      <span className="font-bold text-slate-400">
                        XI Changes vs {previousMatchInSeries.matchTitle}:
                      </span>
                      <span className="font-bold text-emerald-300">
                        ▲ Brought In
                      </span>
                      <span className="font-bold text-rose-300">
                        ▼ Left Out
                      </span>
                    </div>
                  )}

                  {/* Playing XI (mirrored 2-column side-by-side table on mobile & desktop) */}
                  {maxXiLen > 0 && (
                    <div className="overflow-x-hidden rounded-2xl border border-slate-800/90 bg-slate-950/60">
                      <h3 className="border-b border-white/10 bg-emerald-950/35 py-2 text-center text-[11px] font-black uppercase tracking-wider text-emerald-300">
                        Playing XI
                      </h3>
                      <div className="divide-y divide-white/10">
                        {Array.from({ length: maxXiLen }).map((_, idx) => {
                          const left = splitA.playingXI[idx];
                          const right = splitB.playingXI[idx];
                          return (
                            <div
                              key={`xi-pair-${idx}`}
                              className="grid grid-cols-2 divide-x divide-white/10"
                            >
                              <div className="min-w-0 px-2 py-2 sm:px-3 sm:py-2.5">
                                {left ? (
                                  renderSquadPlayerRow(
                                    left,
                                    idx,
                                    false,
                                    "sky",
                                    inASet.has(left.name.toLowerCase())
                                      ? "in"
                                      : undefined
                                  )
                                ) : (
                                  <div className="flex h-full min-h-[40px] items-center px-2 text-[11px] text-slate-600">
                                    —
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 px-2 py-2 sm:px-3 sm:py-2.5">
                                {right ? (
                                  renderSquadPlayerRow(
                                    right,
                                    idx,
                                    true,
                                    "emerald",
                                    inBSet.has(right.name.toLowerCase())
                                      ? "in"
                                      : undefined
                                  )
                                ) : (
                                  <div className="flex h-full min-h-[40px] items-center justify-end px-2 text-[11px] text-slate-600">
                                    —
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Bench / Declared Squad Section (mirrored 2-column side-by-side table on mobile & desktop) */}
                  {maxBenchLen > 0 && (
                    <div className="overflow-x-hidden rounded-2xl border border-slate-800/90 bg-slate-950/60">
                      <h3 className="border-b border-white/10 bg-slate-900/80 py-2 text-center text-[11px] font-black uppercase tracking-wider text-slate-300">
                        {maxXiLen > 0 ? "Bench" : "Declared Squad"}
                      </h3>
                      <div className="divide-y divide-white/10">
                        {Array.from({ length: maxBenchLen }).map((_, idx) => {
                          const left = benchAWithOut[idx];
                          const right = benchBWithOut[idx];
                          return (
                            <div
                              key={`bench-pair-${idx}`}
                              className="grid grid-cols-2 divide-x divide-white/10"
                            >
                              <div className="min-w-0 px-2 py-2 sm:px-3 sm:py-2.5">
                                {left ? (
                                  renderSquadPlayerRow(
                                    left,
                                    idx,
                                    false,
                                    "sky",
                                    outASet.has(left.name.toLowerCase())
                                      ? "out"
                                      : undefined
                                  )
                                ) : (
                                  <div className="flex h-full min-h-[40px] items-center px-2 text-[11px] text-slate-600">
                                    —
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 px-2 py-2 sm:px-3 sm:py-2.5">
                                {right ? (
                                  renderSquadPlayerRow(
                                    right,
                                    idx,
                                    true,
                                    "emerald",
                                    outBSet.has(right.name.toLowerCase())
                                      ? "out"
                                      : undefined
                                  )
                                ) : (
                                  <div className="flex h-full min-h-[40px] items-center justify-end px-2 text-[11px] text-slate-600">
                                    —
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Support Staff Section */}
                  {hasSupportStaff && (
                    <div>
                      <h3 className="mb-3 text-center text-xs font-black uppercase tracking-wider text-amber-300">
                        Support Staff
                      </h3>
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div className="space-y-2">
                          {staffA.map((s, idx) => (
                            <div
                              key={`sa-${idx}-${s.name}`}
                              className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/75 px-3 py-2.5 text-xs"
                            >
                              <PersonAvatar
                                name={s.name || s.role}
                                avatarUrl={s.avatarUrl}
                                accent="slate"
                              />
                              <div className="min-w-0">
                                <div className="truncate font-bold text-white">
                                  {s.name || "TBA"}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  {s.role}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="space-y-2">
                          {staffB.map((s, idx) => (
                            <div
                              key={`sb-${idx}-${s.name}`}
                              className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/75 px-3 py-2.5 text-xs sm:flex-row-reverse sm:text-right"
                            >
                              <PersonAvatar
                                name={s.name || s.role}
                                avatarUrl={s.avatarUrl}
                                accent="slate"
                              />
                              <div className="min-w-0">
                                <div className="truncate font-bold text-white">
                                  {s.name || "TBA"}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  {s.role}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              );
            })()}

          {/* TAB: GRAPHS */}
          {activeTab === "graphs" && <MatchGraphsSection match={match} />}
        </div>
      )}

      {match && (
        <LiveCommentaryWalletDrawer
          match={match}
          open={walletOpen}
          onClose={() => setWalletOpen(false)}
        />
      )}
    </div>
  );
}
