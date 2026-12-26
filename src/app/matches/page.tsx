"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Calendar,
  Clock,
  Flag,
  MapPin,
  Radio,
  Trophy,
} from "lucide-react";
import { collection, doc, onSnapshot, orderBy, query } from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import {
  computeInningsRunRate,
  getMatchSeriesSlug,
  hydrateMatchesWithCanonicalAssets,
  isIndiaCricketMatch,
  isMatchHidden,
  OFFICIAL_SEEDED_CRICKET_MATCHES,
  resolveCanonicalTour,
  resolveEffectiveMatchStatus,
} from "@/lib/matchesEngine";
import { CricketGender, CricketMatchDoc } from "@/types/matches";
import { TradeBannerDoc } from "@/types/ipl";
import { PortalNavMenu } from "@/components/PortalNavMenu";
import { SeasonCountdownBanner } from "@/components/SeasonCountdownBanner";
import { TradeSpotlightBanner } from "@/components/TradeSpotlightBanner";

type MatchFilterTab = "ALL" | "LIVE" | "UPCOMING" | "COMPLETED";

function MatchAvatar({
  code,
  logoUrl,
  isIndia,
}: {
  code: string;
  logoUrl?: string;
  isIndia?: boolean;
}) {
  const [imgErr, setImgErr] = useState(false);
  if (logoUrl?.trim() && !imgErr) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logoUrl.trim()}
        alt={code}
        onError={() => setImgErr(true)}
        className="h-9 w-9 shrink-0 rounded-lg border border-slate-700 bg-slate-950 object-contain p-1"
      />
    );
  }
  return (
    <div
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-[11px] font-black tracking-wider ${
        isIndia
          ? "border-sky-400/60 bg-gradient-to-br from-sky-600/40 to-amber-500/20 text-sky-100"
          : "border-slate-700 bg-slate-900 text-slate-200"
      }`}
    >
      {code.slice(0, 4)}
    </div>
  );
}

export default function MatchesHubPage() {
  const router = useRouter();
  const configured = isFirebaseConfigured();

  const [matches, setMatches] = useState<CricketMatchDoc[]>([]);
  const [hasLoadedMatches, setHasLoadedMatches] = useState(false);
  const [tradeBanner, setTradeBanner] = useState<TradeBannerDoc | null>(null);
  const [filterTab, setFilterTab] = useState<MatchFilterTab>("ALL");
  const [genderFilter, setGenderFilter] = useState<"ALL" | CricketGender>("ALL");
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [listenerError, setListenerError] = useState<string | null>(null);

  useEffect(() => {
    const initTimer = window.setTimeout(() => setNowMs(Date.now()), 0);
    const interval = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!configured || !db) return;

    const matchesQuery = query(
      collection(db, "cricket_matches"),
      orderBy("startTimeMs", "asc")
    );
    const unsubMatches = onSnapshot(
      matchesQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as CricketMatchDoc),
          id: d.id,
        }));
        setMatches(list);
        setHasLoadedMatches(true);
        setListenerError(null);
      },
      (err) => {
        setHasLoadedMatches(true);
        setListenerError(err.message);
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
      unsubMatches();
      unsubBanner();
    };
  }, [configured]);

  const effectiveMatches = useMemo(() => {
    const raw =
      !configured || (hasLoadedMatches && matches.length === 0)
        ? OFFICIAL_SEEDED_CRICKET_MATCHES
        : matches;
    const base = hydrateMatchesWithCanonicalAssets(raw).filter(
      (m) => !isMatchHidden(m)
    );
    if (genderFilter === "ALL") return base;
    return base.filter((m) => (m.gender ?? "MEN") === genderFilter);
  }, [configured, hasLoadedMatches, matches, genderFilter]);

  const slIndOdiCount = useMemo(
    () =>
      effectiveMatches.filter(
        (m) =>
          getMatchSeriesSlug(m) === "sl-in-ind-2026" &&
          (m.format ?? "").toUpperCase() === "ODI"
      ).length,
    [effectiveMatches]
  );

  const categorized = useMemo(() => {
    const live: CricketMatchDoc[] = [];
    const upcoming: CricketMatchDoc[] = [];
    const completed: CricketMatchDoc[] = [];

    for (const m of effectiveMatches) {
      const effective = resolveEffectiveMatchStatus(m, nowMs);
      if (effective === "LIVE") live.push(m);
      else if (effective === "COMPLETED") completed.push(m);
      else upcoming.push(m);
    }

    // Pin upcoming India matches first, then chronological
    upcoming.sort((a, b) => {
      const aInd = isIndiaCricketMatch(a) ? 0 : 1;
      const bInd = isIndiaCricketMatch(b) ? 0 : 1;
      if (aInd !== bInd) return aInd - bInd;
      return (a.startTimeMs || 0) - (b.startTimeMs || 0);
    });

    // Live: India first, then recent start
    live.sort((a, b) => {
      const aInd = isIndiaCricketMatch(a) ? 0 : 1;
      const bInd = isIndiaCricketMatch(b) ? 0 : 1;
      if (aInd !== bInd) return aInd - bInd;
      return (a.startTimeMs || 0) - (b.startTimeMs || 0);
    });

    // Completed: most recent first
    completed.sort(
      (a, b) =>
        (b.completedAt ?? b.startTimeMs ?? 0) -
        (a.completedAt ?? a.startTimeMs ?? 0)
    );

    return { live, upcoming, completed };
  }, [effectiveMatches, nowMs]);

  const displayedMatches = useMemo(() => {
    if (filterTab === "LIVE") return categorized.live;
    if (filterTab === "UPCOMING") return categorized.upcoming;
    if (filterTab === "COMPLETED") return categorized.completed;
    return [
      ...categorized.live,
      ...categorized.upcoming,
      ...categorized.completed,
    ];
  }, [filterTab, categorized]);

  return (
    <div className="mx-auto max-w-7xl overflow-x-clip px-3 py-4 pb-24 sm:px-6 sm:py-7 md:pb-8">
      {listenerError && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>Firestore sync notice: {listenerError}</span>
        </div>
      )}

      <PortalNavMenu
        mode="matches"
        activeTarget="matches"
        liveMatchesCount={categorized.live.length}
      />

      {/* Sleek Compact Season Countdown Strip */}
      <SeasonCountdownBanner
        compact
        onViewSchedule={() => router.push("/auction?tab=schedule")}
      />

      {/* Live Trade Spotlight Banner (auto-expires after 7 days or next trade) */}
      <TradeSpotlightBanner banner={tradeBanner} nowMs={nowMs} />

      {/* Cricbuzz-style Matches Header */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/70 p-4 shadow-[0_10px_32px_rgba(0,0,0,0.45)] backdrop-blur-md sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-300">
              <Radio className="h-3 w-3 animate-pulse" />
              Cricket Match Center
            </div>
            <h1 className="mt-1.5 text-lg font-black text-white sm:text-2xl">
              Live &amp; Upcoming Matches
            </h1>
            <p className="mt-0.5 text-xs text-slate-400">
              India fixtures pinned first. Tap any match for full manual
              scorecards, innings snapshots, and Playing XI squads.
            </p>
          </div>

          <Link
            href="/series/sl-in-ind-2026"
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-sky-500/35 bg-sky-500/10 px-3.5 py-2 text-xs font-bold text-sky-200 transition hover:bg-sky-500/20"
          >
            <Calendar className="h-3.5 w-3.5 text-sky-400" />
            <span>
              SL in India 2026 Series
              {slIndOdiCount > 0
                ? ` (${slIndOdiCount} ODI${slIndOdiCount === 1 ? "" : "s"})`
                : ""}
            </span>
          </Link>
        </div>

        {/* Filter Tabs: All, Live, Upcoming, Recent / Completed + Gender */}
        <div className="mt-4 flex flex-col gap-2.5 border-t border-slate-800 pt-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { key: "ALL", label: `All (${effectiveMatches.length})` },
                { key: "LIVE", label: `Live (${categorized.live.length})` },
                {
                  key: "UPCOMING",
                  label: `Upcoming (${categorized.upcoming.length})`,
                },
                {
                  key: "COMPLETED",
                  label: `Recent / Completed (${categorized.completed.length})`,
                },
              ] as const
            ).map((tab) => {
            const active = filterTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilterTab(tab.key)}
                className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-extrabold transition sm:min-h-0 ${
                  active
                    ? tab.key === "LIVE"
                      ? "border-rose-400 bg-rose-500/20 text-rose-200"
                      : "border-amber-400 bg-amber-500/20 text-amber-200"
                    : "border-slate-800 bg-slate-950/75 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                }`}
              >
                {tab.key === "LIVE" && categorized.live.length > 0 && (
                  <span className="h-2 w-2 animate-pulse rounded-full bg-rose-400" />
                )}
                <span>{tab.label}</span>
              </button>
            );
          })}
          </div>

          <div className="flex items-center gap-1.5">
            {(
              [
                { key: "ALL", label: "All Cricket" },
                { key: "MEN", label: "Men's" },
                { key: "WOMEN", label: "Women's" },
              ] as const
            ).map((g) => (
              <button
                key={g.key}
                type="button"
                onClick={() => setGenderFilter(g.key)}
                className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                  genderFilter === g.key
                    ? "border-sky-400 bg-sky-500/20 text-sky-200"
                    : "border-slate-800 bg-slate-950/75 text-slate-400 hover:text-slate-200"
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Matches Grid */}
      <div className="mt-5">
        {displayedMatches.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/55 p-10 text-center">
            <Trophy className="mx-auto h-8 w-8 text-amber-400/70" />
            <h2 className="mt-3 text-base font-bold text-white">
              No {filterTab === "ALL" ? "" : filterTab.toLowerCase() + " "}
              matches listed yet
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Fixtures added from the{" "}
              <Link
                href="/admin/matches"
                className="font-semibold text-amber-400 underline"
              >
                Matches Admin Desk
              </Link>{" "}
              will appear here immediately.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {displayedMatches.map((match) => {
              const effectiveStatus = resolveEffectiveMatchStatus(match, nowMs);
              const isLive = effectiveStatus === "LIVE";
              const isCompleted = effectiveStatus === "COMPLETED";
              const isIndia = isIndiaCricketMatch(match);

              const teamAInnings = match.innings.filter(
                (i) =>
                  i.battingTeamCode.toUpperCase() ===
                  match.teamACode.toUpperCase()
              );
              const teamBInnings = match.innings.filter(
                (i) =>
                  i.battingTeamCode.toUpperCase() ===
                  match.teamBCode.toUpperCase()
              );

              const formatScoreList = (list: typeof teamAInnings) =>
                list
                  .map((inn) => {
                    const rr = computeInningsRunRate(inn.runs, inn.overs);
                    return `${inn.runs}/${inn.wickets} (${inn.overs} ov${list.length === 1 && Number(rr) > 0 ? ` • RR ${rr}` : ""})`;
                  })
                  .join(" & ");

              return (
                <article
                  key={match.id}
                  className={`group flex flex-col justify-between rounded-2xl border p-4 transition hover:-translate-y-0.5 sm:p-5 ${
                    isLive
                      ? "border-rose-500/50 bg-gradient-to-br from-rose-500/10 via-slate-900/85 to-slate-950/90 shadow-[0_10px_30px_rgba(244,63,94,0.12)]"
                      : isIndia
                        ? "border-sky-500/40 bg-gradient-to-br from-sky-500/10 via-slate-900/80 to-slate-950/90 hover:border-sky-400/65"
                        : "border-slate-800/90 bg-slate-900/70 hover:border-amber-500/45"
                  }`}
                >
                  <div>
                    {/* Top Row: Series, Format & Badges */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <Link
                          href={`/matches/${match.id}`}
                          className="truncate text-[11px] font-bold text-slate-300 hover:text-amber-300"
                        >
                          {match.seriesName} • {match.matchTitle}
                        </Link>
                        <span className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[9px] font-black uppercase text-slate-300">
                          {match.format}
                        </span>
                        {match.gender === "WOMEN" && (
                          <span className="rounded border border-fuchsia-500/40 bg-fuchsia-500/15 px-1.5 py-0.5 text-[9px] font-black uppercase text-fuchsia-200">
                            WOMEN
                          </span>
                        )}
                        {isIndia && (
                          <span className="inline-flex items-center gap-1 rounded border border-sky-400/50 bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-sky-200">
                            <Flag className="h-2.5 w-2.5 text-amber-300" />
                            INDIA
                          </span>
                        )}
                      </div>

                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-black uppercase ${
                          isLive
                            ? "border-rose-400/60 bg-rose-500/20 text-rose-200"
                            : isCompleted
                              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                              : "border-amber-500/40 bg-amber-500/15 text-amber-200"
                        }`}
                      >
                        {isLive && (
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" />
                        )}
                        {effectiveStatus}
                      </span>
                    </div>

                    {/* Teams & Innings Snapshots */}
                    <div className="mt-4 space-y-2.5">
                      {[
                        {
                          code: match.teamACode,
                          name: match.teamAName,
                          logo: match.teamALogoUrl,
                          inns: teamAInnings,
                        },
                        {
                          code: match.teamBCode,
                          name: match.teamBName,
                          logo: match.teamBLogoUrl,
                          inns: teamBInnings,
                        },
                      ].map((side) => {
                        const sideIsIndia =
                          side.code.toUpperCase() === "IND" ||
                          side.name.toLowerCase().startsWith("india");
                        return (
                          <div
                            key={side.code}
                            className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-950/65 px-3 py-2"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <MatchAvatar
                                code={side.code}
                                logoUrl={side.logo}
                                isIndia={sideIsIndia}
                              />
                              <div className="min-w-0">
                                <div className="truncate text-sm font-extrabold text-white">
                                  {side.name}
                                </div>
                                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                  {side.code}
                                </div>
                              </div>
                            </div>

                            <div className="shrink-0 text-right font-mono text-xs font-extrabold tabular-nums text-emerald-300 sm:text-sm">
                              {side.inns.length > 0
                                ? formatScoreList(side.inns)
                                : "—"}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Live Note / Result Summary */}
                    {match.liveNote && isLive && (
                      <p className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-200">
                        {match.liveNote}
                      </p>
                    )}
                    {match.resultSummary && isCompleted && (
                      <p className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-200">
                        {match.resultSummary}
                      </p>
                    )}
                    {match.playerOfTheMatch && (
                      <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-300">
                        <Award className="h-3.5 w-3.5 shrink-0" />
                        Player of the Match: {match.playerOfTheMatch}
                      </p>
                    )}
                  </div>

                  {/* Footer Meta & Link */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3 text-[11px] text-slate-400">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-slate-500" />
                        {match.venue}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3 text-slate-500" />
                        {match.startTimeDisplayIst}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <Link
                        href={`/series/${resolveCanonicalTour(match).tourKey}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/10 px-2.5 py-1 font-bold text-sky-200 hover:bg-sky-500/20"
                      >
                        <Calendar className="h-3 w-3" />
                        <span>View Schedule</span>
                      </Link>
                      <Link
                        href={`/matches/${match.id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 font-extrabold text-amber-300 transition hover:bg-amber-500/20"
                      >
                        <span>Scorecard</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>

                  {match.updatedAt > 0 && isLive && (
                    <div className="mt-1.5 flex items-center gap-1 text-[10px] text-slate-500">
                      <Clock className="h-2.5 w-2.5" />
                      Snapshot updated {new Date(match.updatedAt).toLocaleString()}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
