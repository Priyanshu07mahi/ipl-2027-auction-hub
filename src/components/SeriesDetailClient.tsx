"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Award,
  Calendar,
  ChevronRight,
  Clock,
  MapPin,
  Shield,
  Users,
} from "lucide-react";
import { collection, onSnapshot, orderBy, query } from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import {
  enrichMatchesWithSeriesMediaAndDefaults,
  INDIA_ODI_SQUAD_TEMPLATE,
  INDIA_T20I_SQUAD_TEMPLATE,
  isIndiaCricketMatch,
  isMatchHidden,
  OFFICIAL_SEEDED_CRICKET_MATCHES,
  resolveCanonicalTour,
  resolveEffectiveMatchStatus,
  ZIM_IN_IND_2027_ODI_SQUADS,
} from "@/lib/matchesEngine";
import { CricketMatchDoc, MatchSquadMember } from "@/types/matches";
import { PortalNavMenu } from "@/components/PortalNavMenu";

function SeriesTeamCrest({
  code,
  logoUrl,
}: {
  code: string;
  logoUrl?: string;
}) {
  const [err, setErr] = useState(false);
  if (logoUrl?.trim() && !err) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logoUrl.trim()}
        alt={code}
        onError={() => setErr(true)}
        className="h-5 w-5 shrink-0 rounded border border-slate-700 bg-slate-950 object-contain p-0.5"
      />
    );
  }
  return (
    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-slate-700 bg-slate-900 text-[8px] font-black text-slate-300">
      {code.slice(0, 3)}
    </span>
  );
}

function SquadTemplateBlock({
  title,
  members,
}: {
  title: string;
  members: MatchSquadMember[];
}) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-sky-400" />
          <h3 className="text-sm font-black text-white">{title}</h3>
        </div>
        <span className="rounded-full border border-sky-500/35 bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-200">
          {members.length} Players
        </span>
      </div>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 md:grid-cols-3">
        {members.map((p) => (
          <div
            key={p.id}
            className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-950/70 px-3 py-2 text-xs"
          >
            <div className="min-w-0">
              <div className="truncate font-bold text-slate-100">
                {p.name}
                {p.isCaptain ? " (C)" : p.isViceCaptain ? " (VC)" : ""}
                {p.isWicketkeeper ? " [WK]" : ""}
              </div>
              <div className="text-[10px] text-slate-400">{p.role}</div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {p.isCaptain && (
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-black text-amber-300">
                  C
                </span>
              )}
              {p.isViceCaptain && (
                <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-black text-sky-300">
                  VC
                </span>
              )}
              {p.isWicketkeeper && (
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-black text-emerald-300">
                  WK
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SeriesDetailClient() {
  const params = useParams<{ slug: string }>();
  const slug = decodeURIComponent(params?.slug ?? "");
  const configured = isFirebaseConfigured();

  const [firestoreMatches, setFirestoreMatches] = useState<CricketMatchDoc[]>([]);
  const [hasLoadedMatches, setHasLoadedMatches] = useState(false);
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
    const unsub = onSnapshot(
      qMatches,
      (snap) => {
        setFirestoreMatches(snap.docs.map((d) => d.data() as CricketMatchDoc));
        setHasLoadedMatches(true);
      },
      () => {
        setHasLoadedMatches(true);
      }
    );

    return () => unsub();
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

  const [formatFilter, setFormatFilter] = useState<
    "ALL" | "Test" | "ODI" | "T20I"
  >("ALL");

  const activeTourKey = useMemo(() => {
    const resolved = resolveCanonicalTour({
      seriesSlug: slug,
      seriesName: slug,
      teamACode: "",
      teamBCode: "",
    });
    return resolved.tourKey;
  }, [slug]);

  const seriesMatches = useMemo(() => {
    const byId = new Map<string, CricketMatchDoc>();
    for (const m of effectiveMatches) {
      const tour = resolveCanonicalTour(m);
      if (tour.tourKey === activeTourKey) {
        if (!byId.has(m.id)) byId.set(m.id, m);
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) => (a.startTimeMs || 0) - (b.startTimeMs || 0)
    );
  }, [effectiveMatches, activeTourKey]);

  const filteredSeriesMatches = useMemo(() => {
    if (formatFilter === "ALL") return seriesMatches;
    return seriesMatches.filter((m) => {
      const fmt = (m.format ?? "").toUpperCase();
      if (formatFilter === "Test") return fmt === "TEST";
      if (formatFilter === "ODI") return fmt === "ODI";
      return fmt === "T20I" || fmt === "T20";
    });
  }, [seriesMatches, formatFilter]);

  const groupedByFormat = useMemo(() => {
    const map = new Map<string, CricketMatchDoc[]>();
    for (const m of filteredSeriesMatches) {
      const key = m.format || "ODI";
      const list = map.get(key) ?? [];
      list.push(m);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [filteredSeriesMatches]);

  const otherSeriesLinks = useMemo(() => {
    const seen = new Map<string, string>();
    for (const m of effectiveMatches) {
      const tour = resolveCanonicalTour(m);
      if (tour.tourKey && tour.tourKey !== activeTourKey && !seen.has(tour.tourKey)) {
        seen.set(tour.tourKey, tour.tourLabel);
      }
    }
    return Array.from(seen.entries());
  }, [effectiveMatches, activeTourKey]);

  const liveMatchesCount = useMemo(
    () =>
      effectiveMatches.filter(
        (m) => resolveEffectiveMatchStatus(m, nowMs) === "LIVE"
      ).length,
    [effectiveMatches, nowMs]
  );

  const seriesTitle =
    (seriesMatches[0] ? resolveCanonicalTour(seriesMatches[0]).tourLabel : "") ||
    (activeTourKey === "sl-in-ind-2026"
      ? "Sri Lanka in India 2026"
      : activeTourKey === "ind-w-in-sa-2026"
        ? "India Women in South Africa 2026"
        : activeTourKey === "zim-in-ind-2027"
          ? "Zimbabwe in India 2027"
          : activeTourKey === "aus-in-ind-2027"
            ? "Australia in India 2027"
            : slug);

  return (
    <div className="mx-auto max-w-6xl px-3 py-4 pb-24 sm:px-6 sm:py-7 md:pb-10">
      <PortalNavMenu
        mode="matches"
        activeTarget="matches"
        liveMatchesCount={liveMatchesCount}
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/matches"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-xs font-bold text-slate-300 transition hover:border-slate-700 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Matches
        </Link>

        <Link
          href="/"
          className="text-xs font-bold text-amber-300 hover:text-amber-200"
        >
          Home Match Center →
        </Link>
      </div>

      {/* Series Header */}
      <section className="mb-6 rounded-2xl border border-sky-500/35 bg-gradient-to-br from-sky-950/35 via-slate-900/90 to-slate-950 p-5 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-black uppercase tracking-wider text-sky-300">
              <Calendar className="h-3.5 w-3.5" />
              <span>Series Schedule &amp; Scorecards</span>
              {seriesMatches.some((m) => isIndiaCricketMatch(m)) && (
                <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] text-sky-200">
                  INDIA SERIES
                </span>
              )}
            </div>
            <h1 className="mt-1.5 text-xl font-black text-white sm:text-2xl">
              {seriesTitle}
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              {seriesMatches.length} fixture
              {seriesMatches.length === 1 ? "" : "s"} • Fixtures, venues,
              results, Player of the Match &amp; full scorecards
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-xl border border-slate-700 bg-slate-950/75 px-3 py-1.5 font-bold text-slate-200">
              Completed:{" "}
              {
                seriesMatches.filter(
                  (m) => resolveEffectiveMatchStatus(m, nowMs) === "COMPLETED"
                ).length
              }
            </span>
            <span className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 font-bold text-amber-200">
              Upcoming:{" "}
              {
                seriesMatches.filter(
                  (m) => resolveEffectiveMatchStatus(m, nowMs) === "UPCOMING"
                ).length
              }
            </span>
          </div>
        </div>
        {/* Format Filter Chips */}
        {seriesMatches.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-3">
            {(["ALL", "Test", "ODI", "T20I"] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setFormatFilter(fmt)}
                className={`rounded-lg border px-3 py-1 text-[11px] font-bold transition ${
                  formatFilter === fmt
                    ? "border-sky-400 bg-sky-500/20 text-sky-100"
                    : "border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700 hover:text-white"
                }`}
              >
                {fmt === "ALL" ? "All" : fmt}
              </button>
            ))}
          </div>
        )}
      </section>

      {seriesMatches.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/60 p-8 text-center">
          <p className="text-sm font-bold text-white">
            No fixtures found for &ldquo;{seriesTitle}&rdquo;.
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Select another active series below or browse all matches.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByFormat.map(([format, list]) => (
            <section key={format}>
              <div className="mb-3 flex items-center gap-2">
                <span className="rounded-lg border border-amber-500/35 bg-amber-500/15 px-2.5 py-1 text-xs font-black uppercase text-amber-200">
                  {format} Series
                </span>
                <span className="text-xs font-semibold text-slate-400">
                  {list.length} match{list.length === 1 ? "" : "es"}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {list.map((m) => {
                  const eff = resolveEffectiveMatchStatus(m, nowMs);
                  const inn1 = m.innings[0] ?? null;
                  const inn2 = m.innings[1] ?? null;
                  return (
                    <article
                      key={m.id}
                      className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/80 p-4 transition hover:border-amber-400/50"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-black text-white">
                            {m.matchTitle} ({m.format})
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-black uppercase ${
                              eff === "LIVE"
                                ? "bg-rose-500/20 text-rose-300"
                                : eff === "COMPLETED"
                                  ? "bg-emerald-500/15 text-emerald-300"
                                  : "bg-amber-500/15 text-amber-200"
                            }`}
                          >
                            {eff}
                          </span>
                        </div>

                        <p className="mt-1 flex items-center gap-1 text-xs text-slate-400">
                          <MapPin className="h-3 w-3 shrink-0 text-slate-500" />
                          <span>{m.venue}</span>
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 text-[11px] font-mono text-slate-400">
                          <Clock className="h-3 w-3 shrink-0 text-slate-500" />
                          <span>{m.startTimeDisplayIst}</span>
                        </p>

                        <div className="mt-3 space-y-1 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 text-xs">
                          {m.innings.length > 0 ? (
                            <>
                              {inn1 && (
                                <div className="flex justify-between">
                                  <span className="font-bold text-slate-200">
                                    {inn1.battingTeamCode}
                                  </span>
                                  <span className="font-mono font-bold text-white">
                                    {inn1.runs}/{inn1.wickets} ({inn1.overs} ov)
                                  </span>
                                </div>
                              )}
                              {inn2 && (
                                <div className="flex justify-between">
                                  <span className="font-bold text-slate-200">
                                    {inn2.battingTeamCode}
                                  </span>
                                  <span className="font-mono font-bold text-emerald-300">
                                    {inn2.runs}/{inn2.wickets} ({inn2.overs} ov)
                                  </span>
                                </div>
                              )}
                            </>
                          ) : (
                            <div className="flex items-center justify-between gap-2 text-slate-300">
                              <span className="inline-flex items-center gap-1.5 font-bold">
                                <SeriesTeamCrest
                                  code={m.teamACode}
                                  logoUrl={m.teamALogoUrl}
                                />
                                {m.teamAName} vs{" "}
                                <SeriesTeamCrest
                                  code={m.teamBCode}
                                  logoUrl={m.teamBLogoUrl}
                                />
                                {m.teamBName}
                              </span>
                              <span className="text-slate-500">Scheduled</span>
                            </div>
                          )}
                        </div>

                        {(m.resultSummary || m.liveNote) && (
                          <p className="mt-2.5 text-xs font-semibold text-emerald-300">
                            {m.resultSummary || m.liveNote}
                          </p>
                        )}
                        {m.playerOfTheMatch && (
                          <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-amber-300">
                            <Award className="h-3.5 w-3.5" />
                            Player of the Match: {m.playerOfTheMatch}
                          </p>
                        )}
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-2.5">
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                          <Shield className="h-3 w-3" />
                          {m.squadDeclared ? "Squads Listed" : "Squads TBA"}
                        </span>
                        <Link
                          href={`/matches/${m.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-extrabold text-amber-200 hover:bg-amber-500/20"
                        >
                          {eff === "UPCOMING" ? "Match Preview & XI" : "Full Scorecard"}
                          <ChevronRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Announced Squads for Zimbabwe in India 2027 */}
      {activeTourKey === "zim-in-ind-2027" && (
        <section className="mt-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-black text-white sm:text-lg">
              Series Squads — Zimbabwe in India 2027
            </h2>
            <span className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[10px] font-black uppercase text-amber-200">
              3rd ODI Replacements
            </span>
          </div>
          <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-3.5 py-2.5 text-xs text-amber-100">
            <strong className="font-black text-amber-300">
              3rd ODI Update:
            </strong>{" "}
            {ZIM_IN_IND_2027_ODI_SQUADS.odi3ReplacementNote}
          </div>
          <SquadTemplateBlock
            title="India ODI Squad (1st & 2nd ODIs)"
            members={ZIM_IN_IND_2027_ODI_SQUADS.indiaOdi1And2}
          />
          <SquadTemplateBlock
            title="Zimbabwe ODI Squad"
            members={ZIM_IN_IND_2027_ODI_SQUADS.zimbabweOdi}
          />
        </section>
      )}

      {/* India Squad Templates for SL in IND 2026 */}
      {slug === "sl-in-ind-2026" && (
        <section className="mt-8 space-y-4">
          <h2 className="text-base font-black text-white sm:text-lg">
            Announced India Squads — Sri Lanka in India 2026
          </h2>
          <SquadTemplateBlock
            title="India ODI Squad"
            members={INDIA_ODI_SQUAD_TEMPLATE}
          />
          <SquadTemplateBlock
            title="India T20I Squad"
            members={INDIA_T20I_SQUAD_TEMPLATE}
          />
        </section>
      )}

      {/* Quick Browse Other Series */}
      {otherSeriesLinks.length > 0 && (
        <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
          <h2 className="mb-3 text-xs font-black uppercase tracking-wider text-slate-400">
            Browse Other Series Schedules
          </h2>
          <div className="flex flex-wrap gap-2">
            {otherSeriesLinks.map(([otherSlug, name]) => (
              <Link
                key={otherSlug}
                href={`/series/${otherSlug}`}
                className="rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-1.5 text-xs font-bold text-slate-200 transition hover:border-sky-400/50 hover:text-sky-200"
              >
                {name}
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
