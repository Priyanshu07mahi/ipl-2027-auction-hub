"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Award,
  Calendar,
  Clock,
  Flag,
  Info,
  MapPin,
  Shield,
  Trophy,
  Users,
} from "lucide-react";
import { doc, onSnapshot } from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import {
  computeBatterStrikeRate,
  computeBowlerEconomy,
  computeInningsRunRate,
  getMatchSeriesSlug,
  isIndiaCricketMatch,
  OFFICIAL_SEEDED_CRICKET_MATCHES,
  resolveEffectiveMatchStatus,
} from "@/lib/matchesEngine";
import { CricketMatchDoc, MatchSquadMember } from "@/types/matches";
import { TradeBannerDoc } from "@/types/ipl";
import { PortalNavMenu } from "@/components/PortalNavMenu";
import { SeasonCountdownBanner } from "@/components/SeasonCountdownBanner";
import { TradeSpotlightBanner } from "@/components/TradeSpotlightBanner";

type DetailTab = "summary" | "scorecard" | "squads";

export function MatchDetailClient() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const matchId = params?.id ?? "";
  const configured = isFirebaseConfigured();

  const [match, setMatch] = useState<CricketMatchDoc | null>(null);
  const [loading, setLoading] = useState(() => Boolean(configured && matchId));
  const [tradeBanner, setTradeBanner] = useState<TradeBannerDoc | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>("scorecard");

  useEffect(() => {
    const initTimer = window.setTimeout(() => setNowMs(Date.now()), 0);
    const interval = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!configured || !db || !matchId) {
      const seeded =
        OFFICIAL_SEEDED_CRICKET_MATCHES.find((m) => m.id === matchId) ?? null;
      const t = window.setTimeout(() => {
        setMatch(seeded);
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

    const unsubBanner = onSnapshot(
      doc(db, "trade_banner", "active"),
      (snap) => {
        setTradeBanner(snap.exists() ? (snap.data() as TradeBannerDoc) : null);
      },
      () => setTradeBanner(null)
    );

    return () => {
      unsubMatch();
      unsubBanner();
    };
  }, [configured, matchId]);

  const effectiveStatus = match
    ? resolveEffectiveMatchStatus(match, nowMs)
    : "UPCOMING";
  const isLive = effectiveStatus === "LIVE";
  const isCompleted = effectiveStatus === "COMPLETED";
  const isIndia = match ? isIndiaCricketMatch(match) : false;

  const renderSquadCard = (
    teamCode: string,
    teamName: string,
    members: MatchSquadMember[],
    poolMembers?: MatchSquadMember[],
    playingXIIds?: string[],
    captainId?: string,
    keeperId?: string
  ) => {
    const basePool =
      poolMembers && poolMembers.length > 0 ? poolMembers : members;
    const xiIdSet = new Set(playingXIIds ?? []);

    const effectiveXI: MatchSquadMember[] =
      xiIdSet.size > 0
        ? basePool
            .filter((p) => xiIdSet.has(p.id))
            .map((p) => ({
              ...p,
              isPlayingXI: true,
              isCaptain: captainId ? p.id === captainId : p.isCaptain,
              isWicketkeeper: keeperId ? p.id === keeperId : p.isWicketkeeper,
            }))
        : basePool.filter((p) => p.isPlayingXI);

    const benchMembers: MatchSquadMember[] =
      effectiveXI.length > 0
        ? basePool.filter(
            (p) => !effectiveXI.some((xi) => xi.id === p.id)
          )
        : basePool;

    if (!match?.squadDeclared || basePool.length === 0) {
      return (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-950/60 p-6 text-center">
          <Users className="mx-auto h-6 w-6 text-slate-500" />
          <div className="mt-2 text-sm font-bold text-white">{teamName}</div>
          <p className="mt-1 text-xs text-slate-400">
            Squad TBA — awaiting admin selection
          </p>
        </div>
      );
    }

    const renderRow = (
      player: MatchSquadMember,
      idx: number,
      showXiTag: boolean
    ) => (
      <div
        key={player.id || `${teamCode}-${idx}`}
        className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-900/70 px-3 py-2 text-xs"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="font-mono text-[10px] text-slate-500">
            {idx + 1}.
          </span>
          <span className="truncate font-bold text-white">{player.name}</span>
          {player.isCaptain && (
            <span className="rounded border border-amber-400/60 bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-black text-amber-300">
              C
            </span>
          )}
          {player.isViceCaptain && (
            <span className="rounded border border-sky-400/60 bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-black text-sky-300">
              VC
            </span>
          )}
          {player.isWicketkeeper && (
            <span className="rounded border border-purple-400/60 bg-purple-500/20 px-1.5 py-0.5 text-[9px] font-black text-purple-200">
              WK
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {showXiTag && (
            <span className="rounded border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
              XI
            </span>
          )}
          <span className="text-[11px] text-slate-400">{player.role}</span>
        </div>
      </div>
    );

    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-950/75 p-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div>
            <h3 className="text-sm font-extrabold text-white">{teamName}</h3>
            <p className="text-[11px] text-slate-400">
              {teamCode} • {basePool.length} player
              {basePool.length === 1 ? "" : "s"}
              {effectiveXI.length > 0 ? ` (${effectiveXI.length} Playing XI)` : ""}
            </p>
          </div>
          <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
            Declared
          </span>
        </div>

        {effectiveXI.length > 0 && (
          <div className="mt-3">
            <div className="mb-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-300">
              Playing XI
            </div>
            <div className="space-y-1.5">
              {effectiveXI.map((player, idx) => renderRow(player, idx, true))}
            </div>
          </div>
        )}

        {benchMembers.length > 0 && (
          <div className="mt-4">
            <div className="mb-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">
              {effectiveXI.length > 0 ? "Bench / Squad Pool" : "Full Squad"}
            </div>
            <div className="space-y-1.5">
              {benchMembers.map((player, idx) => renderRow(player, idx, false))}
            </div>
          </div>
        )}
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
              href={`/series/${getMatchSeriesSlug(match)}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/35 bg-sky-500/10 px-3 py-1.5 text-xs font-bold text-sky-200 transition hover:bg-sky-500/20"
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>View Series Schedule</span>
            </Link>
          )}
        </div>

        <Link
          href="/admin/matches"
          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/20"
        >
          <Shield className="h-3.5 w-3.5 text-amber-400" />
          <span>Edit Match in Admin</span>
        </Link>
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

            <h1 className="mt-2 text-xl font-black text-white sm:text-2xl">
              {match.teamAName} vs {match.teamBName}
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
            {match.innings.length > 0 && (
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {match.innings.map((inn) => {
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

            {match.liveNote && (
              <div className="mt-3 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-bold text-rose-200">
                {match.liveNote}
              </div>
            )}
            {match.resultSummary && (
              <div className="mt-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-xs font-bold text-emerald-200">
                {match.resultSummary}
              </div>
            )}
            {match.tossSummary && (
              <p className="mt-2 text-xs text-slate-300">
                <strong>Toss:</strong> {match.tossSummary}
              </p>
            )}
            {match.playerOfTheMatch && (
              <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200">
                <Award className="h-4 w-4 text-amber-400" />
                <span>Player of the Match: {match.playerOfTheMatch}</span>
              </div>
            )}

            {/* Tabs: Summary / Info, Scorecard, Squads */}
            <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-800 pt-4">
              {(
                [
                  { id: "summary", label: "Summary / Info", icon: Info },
                  { id: "scorecard", label: "Scorecard", icon: Trophy },
                  { id: "squads", label: "Squads", icon: Users },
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
                    {match.tossSummary || "To be updated at toss"}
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
                match.innings.map((inn) => {
                  const rr = computeInningsRunRate(inn.runs, inn.overs);
                  return (
                    <div
                      key={inn.id}
                      className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/75 shadow-[0_8px_28px_rgba(0,0,0,0.4)]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/80 px-4 py-3">
                        <div>
                          <h2 className="text-sm font-black text-white sm:text-base">
                            {inn.battingTeamName || inn.battingTeamCode} — Innings{" "}
                            {inn.inningsNumber}
                          </h2>
                          {inn.note && (
                            <p className="text-[11px] font-semibold text-amber-300">
                              {inn.note}
                            </p>
                          )}
                        </div>
                        <div className="text-right font-mono">
                          <span className="text-base font-black text-emerald-300 sm:text-lg">
                            {inn.runs}/{inn.wickets}
                          </span>
                          <span className="ml-2 text-xs text-slate-400">
                            ({inn.overs} ov • RR {rr})
                          </span>
                        </div>
                      </div>

                      <div className="space-y-5 p-4">
                        {/* Batting Table */}
                        <div>
                          <h3 className="mb-2 text-[11px] font-black uppercase tracking-wider text-slate-400">
                            Batting
                          </h3>
                          {inn.batting.length === 0 ? (
                            <p className="text-xs text-slate-500">
                              Batting snapshot not added for this innings yet.
                            </p>
                          ) : (
                            <div className="overflow-x-auto">
                              <table className="w-full min-w-[460px] text-left text-xs">
                                <thead>
                                  <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                                    <th className="pb-2 font-semibold">Batter</th>
                                    <th className="pb-2 font-semibold">
                                      Dismissal / Status
                                    </th>
                                    <th className="pb-2 text-right font-semibold">
                                      R
                                    </th>
                                    <th className="pb-2 text-right font-semibold">
                                      B
                                    </th>
                                    <th className="pb-2 text-right font-semibold">
                                      4s
                                    </th>
                                    <th className="pb-2 text-right font-semibold">
                                      6s
                                    </th>
                                    <th className="pb-2 text-right font-semibold">
                                      SR
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-800/70">
                                  {inn.batting.map((b) => (
                                    <tr key={b.id}>
                                      <td className="py-2 font-bold text-white">
                                        {b.name}
                                      </td>
                                      <td className="py-2 text-slate-400">
                                        {b.status}
                                      </td>
                                      <td className="py-2 text-right font-black tabular-nums text-emerald-300">
                                        {b.runs}
                                      </td>
                                      <td className="py-2 text-right tabular-nums text-slate-300">
                                        {b.balls}
                                      </td>
                                      <td className="py-2 text-right tabular-nums text-slate-300">
                                        {b.fours}
                                      </td>
                                      <td className="py-2 text-right tabular-nums text-slate-300">
                                        {b.sixes}
                                      </td>
                                      <td className="py-2 text-right tabular-nums text-slate-300">
                                        {computeBatterStrikeRate(b.runs, b.balls)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                          {inn.fallOfWickets && inn.fallOfWickets.length > 0 && (
                            <div className="mt-3 rounded-xl border border-slate-800/80 bg-slate-950/65 px-3 py-2">
                              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                                Fall of Wickets
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                                {inn.fallOfWickets.join(" • ")}
                              </p>
                            </div>
                          )}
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
                              <table className="w-full min-w-[440px] text-left text-xs">
                                <thead>
                                  <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                                    <th className="pb-2 font-semibold">Bowler</th>
                                    <th className="pb-2 text-right font-semibold">
                                      O
                                    </th>
                                    <th className="pb-2 text-right font-semibold">
                                      M
                                    </th>
                                    <th className="pb-2 text-right font-semibold">
                                      R
                                    </th>
                                    <th className="pb-2 text-right font-semibold">
                                      W
                                    </th>
                                    <th className="pb-2 text-right font-semibold">
                                      Econ
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-800/70">
                                  {inn.bowling.map((bw) => (
                                    <tr key={bw.id}>
                                      <td className="py-2 font-bold text-white">
                                        {bw.name}
                                      </td>
                                      <td className="py-2 text-right tabular-nums text-slate-300">
                                        {bw.overs}
                                      </td>
                                      <td className="py-2 text-right tabular-nums text-slate-300">
                                        {bw.maidens}
                                      </td>
                                      <td className="py-2 text-right tabular-nums text-slate-300">
                                        {bw.runs}
                                      </td>
                                      <td className="py-2 text-right font-black tabular-nums text-amber-300">
                                        {bw.wickets}
                                      </td>
                                      <td className="py-2 text-right tabular-nums text-slate-300">
                                        {computeBowlerEconomy(bw.runs, bw.overs)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                          {inn.fallOfWickets && inn.fallOfWickets.length > 0 && (
                            <div className="mt-3 rounded-xl border border-slate-800/80 bg-slate-950/65 px-3 py-2">
                              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                                Fall of Wickets
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                                {inn.fallOfWickets.join(" • ")}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </section>
          )}

          {/* TAB: SQUADS */}
          {activeTab === "squads" && (
            <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {renderSquadCard(
                match.teamACode,
                match.teamAName,
                match.teamASquad,
                match.teamASquadPool,
                match.playingXIA,
                match.playingXICaptainA,
                match.playingXIKeeperA
              )}
              {renderSquadCard(
                match.teamBCode,
                match.teamBName,
                match.teamBSquad,
                match.teamBSquadPool,
                match.playingXIB,
                match.playingXICaptainB,
                match.playingXIKeeperB
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
