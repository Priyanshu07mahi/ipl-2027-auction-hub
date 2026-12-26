"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Award,
  Calendar,
  ChevronRight,
  Clock,
  Flame,
  Gavel,
  MapPin,
  Radio,
  Trophy,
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
  buildMatchPlayerAvatarLookup,
  enrichMatchesWithSeriesMediaAndDefaults,
  getMatchSeriesSlug,
  getPlayerInitials,
  isCompletedMatchWithinHomeWindow,
  isIndiaCricketMatch,
  isMatchHidden,
  isMatchWinnerBannerVisible,
  isSeriesFinaleMatch,
  isSeriesWinnerBannerVisible,
  OFFICIAL_SEEDED_CRICKET_MATCHES,
  resolveCanonicalTour,
  resolveEffectiveMatchStatus,
} from "@/lib/matchesEngine";
import { CricketMatchDoc } from "@/types/matches";
import { TradeBannerDoc } from "@/types/ipl";
import { PortalNavMenu } from "@/components/PortalNavMenu";
import { SeasonCountdownBanner } from "@/components/SeasonCountdownBanner";
import { TradeSpotlightBanner } from "@/components/TradeSpotlightBanner";

function HomeTeamCrest({
  code,
  logoUrl,
  isIndia,
}: {
  code: string;
  logoUrl?: string;
  isIndia?: boolean;
}) {
  const [err, setErr] = useState(false);
  if (logoUrl?.trim() && !err) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logoUrl.trim()}
        alt={code}
        onError={() => setErr(true)}
        className="h-6 w-6 shrink-0 rounded-md border border-slate-700 bg-slate-950 object-contain p-0.5"
      />
    );
  }
  return (
    <span
      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-[9px] font-black ${
        isIndia
          ? "border-sky-400/50 bg-sky-500/20 text-sky-100"
          : "border-slate-700 bg-slate-900 text-slate-300"
      }`}
    >
      {code.slice(0, 3)}
    </span>
  );
}

function HomeMatchCard({
  match,
  nowMs,
  variant,
}: {
  match: CricketMatchDoc;
  nowMs: number | null;
  variant: "LIVE" | "UPCOMING" | "RECENT";
}) {
  const effectiveStatus = resolveEffectiveMatchStatus(match, nowMs);
  const isInd = isIndiaCricketMatch(match);
  const seriesSlug =
    resolveCanonicalTour(match).tourKey || getMatchSeriesSlug(match);
  const inn1 = match.innings[0] ?? null;
  const inn2 = match.innings[1] ?? null;

  const borderTone =
    variant === "LIVE"
      ? "border-rose-500/45 bg-gradient-to-br from-rose-950/35 via-slate-900/90 to-slate-950 shadow-[0_12px_32px_rgba(244,63,94,0.12)]"
      : variant === "UPCOMING" && isInd
        ? "border-sky-500/40 bg-gradient-to-br from-sky-950/30 via-slate-900/90 to-slate-950"
        : "border-slate-800/90 bg-slate-900/80";

  return (
    <article
      className={`flex flex-col justify-between rounded-2xl border p-4 transition hover:border-amber-400/50 ${borderTone}`}
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="truncate font-bold uppercase tracking-wide text-slate-400">
            {match.seriesName}
          </span>
          <div className="flex items-center gap-1.5">
            {isInd && (
              <span className="rounded-md border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-black uppercase text-sky-200">
                INDIA
              </span>
            )}
            {match.gender === "WOMEN" && (
              <span className="rounded-md border border-fuchsia-500/35 bg-fuchsia-500/15 px-1.5 py-0.5 text-[10px] font-black uppercase text-fuchsia-200">
                WOMEN
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-black uppercase ${
                effectiveStatus === "LIVE"
                  ? "border border-rose-500/45 bg-rose-500/20 text-rose-200"
                  : effectiveStatus === "COMPLETED"
                    ? "border border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                    : "border border-amber-500/35 bg-amber-500/15 text-amber-200"
              }`}
            >
              {effectiveStatus === "LIVE" && (
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" />
              )}
              {effectiveStatus}
            </span>
          </div>
        </div>

        <h3 className="mt-1.5 text-sm font-black text-white">
          {match.matchTitle} • {match.format}
        </h3>
        <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-400">
          <MapPin className="h-3 w-3 shrink-0 text-slate-500" />
          <span className="truncate">{match.venue}</span>
        </p>

        {/* Score / Fixture Lines */}
        <div className="mt-3 space-y-1.5 rounded-xl border border-slate-800/80 bg-slate-950/70 px-3 py-2.5">
          {match.innings.length > 0 ? (
            <>
              {inn1 && (
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-2 font-extrabold text-slate-200">
                    <HomeTeamCrest
                      code={inn1.battingTeamCode}
                      logoUrl={
                        inn1.battingTeamCode === match.teamACode
                          ? match.teamALogoUrl
                          : match.teamBLogoUrl
                      }
                      isIndia={inn1.battingTeamCode.toUpperCase() === "IND"}
                    />
                    {inn1.battingTeamCode}
                  </span>
                  <span className="font-mono font-bold text-white">
                    {inn1.runs}/{inn1.wickets}{" "}
                    <span className="text-[11px] font-normal text-slate-400">
                      ({inn1.overs} ov)
                    </span>
                  </span>
                </div>
              )}
              {inn2 ? (
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-2 font-extrabold text-slate-200">
                    <HomeTeamCrest
                      code={inn2.battingTeamCode}
                      logoUrl={
                        inn2.battingTeamCode === match.teamACode
                          ? match.teamALogoUrl
                          : match.teamBLogoUrl
                      }
                      isIndia={inn2.battingTeamCode.toUpperCase() === "IND"}
                    />
                    {inn2.battingTeamCode}
                  </span>
                  <span className="font-mono font-bold text-emerald-300">
                    {inn2.runs}/{inn2.wickets}{" "}
                    <span className="text-[11px] font-normal text-slate-400">
                      ({inn2.overs} ov)
                    </span>
                  </span>
                </div>
              ) : (
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="inline-flex items-center gap-2 font-bold">
                    <HomeTeamCrest
                      code={
                        inn1?.battingTeamCode === match.teamACode
                          ? match.teamBCode
                          : match.teamACode
                      }
                      logoUrl={
                        inn1?.battingTeamCode === match.teamACode
                          ? match.teamBLogoUrl
                          : match.teamALogoUrl
                      }
                      isIndia={
                        (inn1?.battingTeamCode === match.teamACode
                          ? match.teamBCode
                          : match.teamACode
                        ).toUpperCase() === "IND"
                      }
                    />
                    {inn1?.battingTeamCode === match.teamACode
                      ? match.teamBCode
                      : match.teamACode}
                  </span>
                  <span>Yet to bat</span>
                </div>
              )}
            </>
          ) : (
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-extrabold text-white">
                <HomeTeamCrest
                  code={match.teamACode}
                  logoUrl={match.teamALogoUrl}
                  isIndia={match.teamACode.toUpperCase() === "IND"}
                />
                <span>{match.teamACode}</span>
                <span className="text-[10px] font-normal text-slate-500">
                  vs
                </span>
                <HomeTeamCrest
                  code={match.teamBCode}
                  logoUrl={match.teamBLogoUrl}
                  isIndia={match.teamBCode.toUpperCase() === "IND"}
                />
                <span>{match.teamBCode}</span>
              </div>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-amber-300">
                <Clock className="h-3 w-3" />
                {match.startTimeDisplayIst}
              </span>
            </div>
          )}
        </div>

        {(match.liveNote || match.resultSummary) && (
          <p
            className={`mt-2.5 text-xs font-semibold leading-snug ${
              effectiveStatus === "LIVE"
                ? "text-rose-200"
                : effectiveStatus === "COMPLETED"
                  ? "text-emerald-300"
                  : "text-slate-300"
            }`}
          >
            {effectiveStatus === "COMPLETED"
              ? match.resultSummary || match.liveNote
              : match.liveNote || match.resultSummary}
          </p>
        )}

        {match.playerOfTheMatch && (
          <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-300">
            <Award className="h-3.5 w-3.5 shrink-0" />
            POTM: {match.playerOfTheMatch}
          </p>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3">
        <Link
          href={`/series/${seriesSlug}`}
          className="inline-flex items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/10 px-2.5 py-1.5 text-[11px] font-bold text-sky-200 transition hover:bg-sky-500/20"
        >
          <Calendar className="h-3 w-3" />
          View Schedule
        </Link>
        <Link
          href={`/matches/${match.id}`}
          className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-extrabold text-amber-200 transition hover:bg-amber-500/20"
        >
          {effectiveStatus === "UPCOMING" ? "Match Center" : "Scorecard"}
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </article>
  );
}

export default function HomePage() {
  const router = useRouter();
  const configured = isFirebaseConfigured();

  const [firestoreMatches, setFirestoreMatches] = useState<CricketMatchDoc[]>([]);
  const [hasLoadedMatches, setHasLoadedMatches] = useState(false);
  const [tradeBanner, setTradeBanner] = useState<TradeBannerDoc | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    const initTimer = window.setTimeout(() => {
      setNowMs(Date.now());
    }, 0);
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!configured || !db) return;

    const qMatches = query(
      collection(db, "cricket_matches"),
      orderBy("startTimeMs", "asc")
    );
    const unsubMatches = onSnapshot(
      qMatches,
      (snap) => {
        setFirestoreMatches(
          snap.docs.map((d) => d.data() as CricketMatchDoc)
        );
        setHasLoadedMatches(true);
      },
      () => {
        setHasLoadedMatches(true);
      }
    );

    const unsubTrade = onSnapshot(
      doc(db, "trade_banner", "active"),
      (snap) => {
        if (snap.exists()) {
          setTradeBanner(snap.data() as TradeBannerDoc);
        } else {
          setTradeBanner(null);
        }
      },
      () => {
        setTradeBanner(null);
      }
    );

    return () => {
      unsubMatches();
      unsubTrade();
    };
  }, [configured]);

  const effectiveMatches = useMemo(() => {
    const raw = !configured
      ? OFFICIAL_SEEDED_CRICKET_MATCHES
      : hasLoadedMatches && firestoreMatches.length === 0
        ? OFFICIAL_SEEDED_CRICKET_MATCHES
        : firestoreMatches;
    return enrichMatchesWithSeriesMediaAndDefaults(raw).filter(
      (m) => !isMatchHidden(m)
    );
  }, [configured, hasLoadedMatches, firestoreMatches]);

  const { liveMatches, upcomingMatches, recentMatches } = useMemo(() => {
    const live: CricketMatchDoc[] = [];
    const upcoming: CricketMatchDoc[] = [];
    const recent: CricketMatchDoc[] = [];

    for (const m of effectiveMatches) {
      const eff = resolveEffectiveMatchStatus(m, nowMs);
      if (eff === "LIVE") {
        live.push(m);
      } else if (eff === "UPCOMING") {
        upcoming.push(m);
      } else if (
        eff === "COMPLETED" &&
        isCompletedMatchWithinHomeWindow(m, nowMs)
      ) {
        recent.push(m);
      }
    }

    upcoming.sort((a, b) => {
      const aInd = isIndiaCricketMatch(a) ? 0 : 1;
      const bInd = isIndiaCricketMatch(b) ? 0 : 1;
      if (aInd !== bInd) return aInd - bInd;
      return (a.startTimeMs || 0) - (b.startTimeMs || 0);
    });

    recent.sort(
      (a, b) =>
        (b.completedAt ?? b.startTimeMs ?? 0) -
        (a.completedAt ?? a.startTimeMs ?? 0)
    );

    return {
      liveMatches: live,
      upcomingMatches: upcoming.slice(0, 6),
      recentMatches: recent.slice(0, 6),
    };
  }, [effectiveMatches, nowMs]);

  return (
    <div
      id="portal-top"
      className="mx-auto max-w-7xl overflow-x-clip px-3 py-4 pb-24 sm:px-6 sm:py-6 md:pb-10"
    >
      <PortalNavMenu
        mode="home"
        activeTarget="home"
        liveMatchesCount={liveMatches.length}
      />

      {/* 1. Compact Season Opener Strip */}
      <SeasonCountdownBanner
        compact
        onViewSchedule={() => {
          router.push("/auction?tab=schedule");
        }}
      />

      {/* 2. Shared Active Trade Spotlight Banner */}
      <TradeSpotlightBanner banner={tradeBanner} nowMs={nowMs} />

      {/* 2B. Time-Limited Match Winner (12h) & Series Winner (24h) Banners */}
      {(() => {
        const seriesWinnerMatches = effectiveMatches.filter((m) =>
          isSeriesWinnerBannerVisible(m, nowMs, effectiveMatches)
        );
        const seriesWinnerIds = new Set(seriesWinnerMatches.map((m) => m.id));
        const matchWinnerMatches = effectiveMatches.filter(
          (m) =>
            !seriesWinnerIds.has(m.id) &&
            isMatchWinnerBannerVisible(m, nowMs, effectiveMatches)
        );

        if (
          seriesWinnerMatches.length === 0 &&
          matchWinnerMatches.length === 0
        ) {
          return null;
        }

        const renderAwardPill = (
          label: string,
          name: string,
          teamCode: string | undefined,
          avatarUrl: string | undefined,
          contrib: string | undefined,
          tone: "amber" | "indigo"
        ) => (
          <div
            className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-xs ${
              tone === "amber"
                ? "border-amber-500/35 bg-amber-950/25"
                : "border-indigo-400/40 bg-indigo-950/30"
            }`}
          >
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarUrl}
                alt={name}
                className={`h-10 w-10 shrink-0 rounded-full border bg-slate-900 object-cover object-top ${
                  tone === "amber" ? "border-amber-400/60" : "border-indigo-400/60"
                }`}
              />
            ) : (
              <span
                className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-[11px] font-black ${
                  tone === "amber"
                    ? "border-amber-400/50 bg-amber-500/20 text-amber-100"
                    : "border-indigo-400/50 bg-indigo-500/20 text-indigo-100"
                }`}
              >
                {getPlayerInitials(name)}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`text-[9px] font-black uppercase tracking-wider ${
                    tone === "amber" ? "text-amber-300" : "text-indigo-200"
                  }`}
                >
                  {label}
                </span>
                {teamCode && (
                  <span className="rounded bg-slate-900 px-1 py-0 font-mono text-[9px] font-bold text-slate-300">
                    {teamCode}
                  </span>
                )}
              </div>
              <div className="truncate font-black text-white">{name}</div>
              {contrib && (
                <div className="truncate text-[11px] text-slate-200/90">
                  {contrib}
                </div>
              )}
            </div>
          </div>
        );

        return (
          <div className="mb-6 space-y-3">
            {seriesWinnerMatches.map((m) => {
              const avatars = buildMatchPlayerAvatarLookup(m);
              const motmName =
                m.manOfTheMatch?.name?.trim() ||
                m.playerOfTheMatch?.trim() ||
                "";
              const potsName =
                m.manOfTheSeries?.name?.trim() ||
                m.playerOfTheSeries?.trim() ||
                "";
              const isFinale = isSeriesFinaleMatch(m, effectiveMatches);
              return (
                <Link
                  key={`series-win-${m.id}`}
                  href={`/matches/${m.id}`}
                  className="block rounded-2xl border border-indigo-400/50 bg-gradient-to-r from-indigo-950/65 via-slate-900/95 to-emerald-950/45 p-4 shadow-[0_0_24px_rgba(99,102,241,0.18)] transition hover:border-indigo-300"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded bg-indigo-400 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-950">
                        <Trophy className="h-3 w-3" />
                        Series Winner
                      </span>
                      <span className="text-xs font-bold text-indigo-200">
                        {m.seriesName} • {m.matchTitle}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] font-bold text-emerald-300">
                      {m.teamACode} vs {m.teamBCode}
                    </span>
                  </div>
                  {(m.resultSummary || m.liveStrip?.completedMatchSummary) && (
                    <p className="mt-1.5 text-sm font-black text-white sm:text-base">
                      {m.resultSummary || m.liveStrip?.completedMatchSummary}
                    </p>
                  )}
                  {(motmName || (isFinale && potsName)) && (
                    <div
                      className={`mt-3 grid grid-cols-1 gap-2.5 ${
                        motmName && isFinale && potsName
                          ? "sm:grid-cols-2"
                          : ""
                      }`}
                    >
                      {motmName &&
                        renderAwardPill(
                          "Man of the Match",
                          motmName,
                          m.manOfTheMatch?.teamCode,
                          m.manOfTheMatch?.avatarUrl ||
                            avatars.resolve(motmName),
                          m.manOfTheMatch?.matchContribution,
                          "amber"
                        )}
                      {isFinale &&
                        potsName &&
                        renderAwardPill(
                          "Man of the Series",
                          potsName,
                          m.manOfTheSeries?.teamCode,
                          m.manOfTheSeries?.avatarUrl ||
                            avatars.resolve(potsName),
                          m.manOfTheSeries?.seriesContribution,
                          "indigo"
                        )}
                    </div>
                  )}
                </Link>
              );
            })}

            {matchWinnerMatches.map((m) => {
              const avatars = buildMatchPlayerAvatarLookup(m);
              const motmName =
                m.manOfTheMatch?.name?.trim() ||
                m.playerOfTheMatch?.trim() ||
                "";
              return (
                <Link
                  key={`match-win-${m.id}`}
                  href={`/matches/${m.id}`}
                  className="block rounded-2xl border border-emerald-400/50 bg-gradient-to-r from-emerald-950/60 via-slate-900/95 to-amber-950/30 p-4 shadow-[0_0_20px_rgba(16,185,129,0.14)] transition hover:border-emerald-300"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-400 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-950">
                        <Trophy className="h-3 w-3" />
                        Match Winner
                      </span>
                      <span className="text-xs font-bold text-emerald-200">
                        {m.seriesName} • {m.matchTitle}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] font-bold text-slate-300">
                      {m.teamACode} vs {m.teamBCode}
                    </span>
                  </div>
                  {(m.resultSummary || m.liveStrip?.completedMatchSummary) && (
                    <p className="mt-1.5 text-sm font-black text-white sm:text-base">
                      {m.resultSummary || m.liveStrip?.completedMatchSummary}
                    </p>
                  )}
                  {motmName && (
                    <div className="mt-2.5 max-w-md">
                      {renderAwardPill(
                        "Man of the Match",
                        motmName,
                        m.manOfTheMatch?.teamCode,
                        m.manOfTheMatch?.avatarUrl || avatars.resolve(motmName),
                        m.manOfTheMatch?.matchContribution,
                        "amber"
                      )}
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        );
      })()}

      {/* Quick Portal Shortcuts */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/65 px-4 py-3 backdrop-blur-sm">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
          <Radio className="h-4 w-4 text-emerald-400" />
          <span className="font-bold text-white">Cricket Match Center</span>
          <span className="text-slate-500">•</span>
          <span>Live scores, India fixtures &amp; series schedules</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/series/sl-in-ind-2026"
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/35 bg-sky-500/10 px-3 py-1.5 text-xs font-bold text-sky-200 transition hover:bg-sky-500/20"
          >
            <Calendar className="h-3.5 w-3.5" />
            SL in India 2026
          </Link>
          <Link
            href="/matches"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-bold text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200"
          >
            All Matches &amp; Archives →
          </Link>
          <Link
            href="/auction"
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-extrabold text-amber-200 transition hover:bg-amber-500/25"
          >
            <Gavel className="h-3.5 w-3.5" />
            IPL 2027 Auction Hub
          </Link>
        </div>
      </div>

      {/* 3A. Live Matches */}
      <section className="mb-8">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-500" />
            <h1 className="text-lg font-black tracking-tight text-white sm:text-xl">
              Live Matches
            </h1>
            <span className="rounded-full border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-rose-200">
              {liveMatches.length}
            </span>
          </div>
          <Link
            href="/matches"
            className="text-xs font-bold text-amber-300 hover:text-amber-200"
          >
            Full Match Hub →
          </Link>
        </div>

        {liveMatches.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/45 px-4 py-6 text-center text-xs text-slate-400">
            No match is live right now. Upcoming India &amp; international
            fixtures are listed right below.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {liveMatches.map((m) => (
              <HomeMatchCard
                key={m.id}
                match={m}
                nowMs={nowMs}
                variant="LIVE"
              />
            ))}
          </div>
        )}
      </section>

      {/* 3B. Upcoming Matches (India First) */}
      <section className="mb-8">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="h-5 w-5 text-amber-400" />
            <h2 className="text-lg font-black tracking-tight text-white sm:text-xl">
              Upcoming Fixtures
            </h2>
            <span className="rounded-full border border-sky-500/35 bg-sky-500/15 px-2 py-0.5 text-[10px] font-black uppercase text-sky-200">
              India First
            </span>
          </div>
          <Link
            href="/matches"
            className="text-xs font-bold text-sky-300 hover:text-sky-200"
          >
            See All Fixtures →
          </Link>
        </div>

        {upcomingMatches.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/45 px-4 py-6 text-center text-xs text-slate-400">
            No upcoming fixtures queued yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {upcomingMatches.map((m) => (
              <HomeMatchCard
                key={m.id}
                match={m}
                nowMs={nowMs}
                variant="UPCOMING"
              />
            ))}
          </div>
        )}
      </section>

      {/* 3C. Recent Results (30-hour home window) */}
      <section>
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-emerald-400" />
            <h2 className="text-lg font-black tracking-tight text-white sm:text-xl">
              Recent Results
            </h2>
            <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
              Last 30h
            </span>
          </div>
          <Link
            href="/matches"
            className="text-xs font-bold text-emerald-300 hover:text-emerald-200"
          >
            Older Scorecards →
          </Link>
        </div>

        {recentMatches.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/45 px-4 py-6 text-center text-xs text-slate-400">
            No matches finished in the last 30 hours. Completed series scorecards
            are archived in{" "}
            <Link href="/matches" className="font-bold text-amber-300 underline">
              Matches
            </Link>{" "}
            and{" "}
            <Link
              href="/series/sl-in-ind-2026"
              className="font-bold text-sky-300 underline"
            >
              SL in India 2026
            </Link>
            .
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {recentMatches.map((m) => (
              <HomeMatchCard
                key={m.id}
                match={m}
                nowMs={nowMs}
                variant="RECENT"
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
