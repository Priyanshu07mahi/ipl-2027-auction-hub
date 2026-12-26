"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  BarChart3,
  Calendar,
  ChevronRight,
  Newspaper,
  Search,
  Trophy,
  Users,
} from "lucide-react";
import { collection, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import {
  enrichMatchesWithSeriesMediaAndDefaults,
  getPlayerInitials,
  isIndiaCricketMatch,
  isMatchHidden,
  OFFICIAL_SEEDED_CRICKET_MATCHES,
  resolveCanonicalTour,
  resolveEffectiveMatchStatus,
} from "@/lib/matchesEngine";
import {
  ALL_TIME_CAREER_STATS,
  CareerFormatKey,
  formatCareerValue,
} from "@/lib/allTimeStatsSeed";
import {
  normalizePlayerPhotoKey,
  TEAM_HUB_CONFIGS,
  TeamHubSlug,
} from "@/lib/teamHubSeed";
import { CricketMatchDoc, MatchSquadMember, TeamNewsDoc } from "@/types/matches";
import { PortalNavMenu } from "@/components/PortalNavMenu";

type HubTab = "schedule" | "results" | "players" | "stats" | "news";
type FormatChip = "ALL" | "Test" | "ODI" | "T20I";
type StatCategory = "batting" | "bowling";

function PlayerPortrait({
  name,
  avatarUrl,
  size = "sm",
}: {
  name: string;
  avatarUrl?: string;
  size?: "sm" | "md";
}) {
  const [err, setErr] = useState(false);
  const dim = size === "md" ? "h-10 w-10 text-xs" : "h-8 w-8 text-[10px]";
  if (avatarUrl?.trim() && !err) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl.trim()}
        alt={name}
        onError={() => setErr(true)}
        className={`${dim} shrink-0 rounded-full border border-slate-700 bg-slate-900 object-cover object-top`}
      />
    );
  }
  return (
    <span
      className={`${dim} flex shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-800 font-black text-slate-200`}
    >
      {getPlayerInitials(name)}
    </span>
  );
}

export function TeamHubClient() {
  const params = useParams<{ team: string }>();
  const rawSlug = (params?.team ?? "india-men").toLowerCase();
  const teamSlug: TeamHubSlug =
    rawSlug === "india-women" ? "india-women" : "india-men";
  const config = TEAM_HUB_CONFIGS[teamSlug];
  const configured = isFirebaseConfigured();

  const [tab, setTab] = useState<HubTab>("schedule");
  const [formatChip, setFormatChip] = useState<FormatChip>("ALL");
  const [statFormat, setStatFormat] = useState<CareerFormatKey>("ALL");
  const [statCat, setStatCat] = useState<StatCategory>("batting");
  const [statStatus, setStatStatus] = useState<"ALL" | "ACTIVE" | "RETIRED">("ALL");
  const [statSearch, setStatSearch] = useState("");

  const [matches, setMatches] = useState<CricketMatchDoc[]>([]);
  const [hasLoadedMatches, setHasLoadedMatches] = useState(false);
  const [photoMap, setPhotoMap] = useState<Record<string, string>>({});
  const [newsItems, setNewsItems] = useState<TeamNewsDoc[]>([]);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setNowMs(Date.now()), 0);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!configured || !db) return;
    const unsubMatches = onSnapshot(
      query(collection(db, "cricket_matches"), orderBy("startTimeMs", "asc")),
      (snap) => {
        setMatches(
          snap.docs.map((d) => ({
            ...(d.data() as CricketMatchDoc),
            id: d.id,
          }))
        );
        setHasLoadedMatches(true);
      },
      () => setHasLoadedMatches(true)
    );

    const unsubPhotos = onSnapshot(
      collection(db, "player_photos"),
      (snap) => {
        const next: Record<string, string> = {};
        for (const d of snap.docs) {
          const data = d.data() as {
            normalizedName?: string;
            name?: string;
            avatarUrl?: string;
          };
          const url = data.avatarUrl?.trim();
          if (!url) continue;
          const key =
            data.normalizedName?.trim() ||
            (data.name ? normalizePlayerPhotoKey(data.name) : d.id);
          if (key) next[key] = url;
        }
        setPhotoMap(next);
      },
      () => undefined
    );

    const unsubNews = onSnapshot(
      query(
        collection(db, "team_news"),
        where("teamSlug", "==", teamSlug)
      ),
      (snap) => {
        const rows = snap.docs
          .map((d) => ({ ...(d.data() as TeamNewsDoc), id: d.id }))
          .sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0));
        setNewsItems(rows);
      },
      () => undefined
    );

    return () => {
      unsubMatches();
      unsubPhotos();
      unsubNews();
    };
  }, [configured, teamSlug]);

  const effectiveMatches = useMemo(() => {
    const raw =
      !configured || (hasLoadedMatches && matches.length === 0)
        ? OFFICIAL_SEEDED_CRICKET_MATCHES
        : matches;
    return enrichMatchesWithSeriesMediaAndDefaults(raw)
      .filter((m) => !isMatchHidden(m))
      .filter((m) => {
        if (!isIndiaCricketMatch(m)) return false;
        const isWomen =
          m.gender === "WOMEN" ||
          /ind-w|india women/i.test(
            `${m.teamACode} ${m.teamBCode} ${m.teamAName} ${m.teamBName}`
          );
        return config.gender === "WOMEN" ? isWomen : !isWomen;
      });
  }, [configured, hasLoadedMatches, matches, config.gender]);

  const resolveAvatar = useMemo(
    () => (name: string, explicit?: string) => {
      if (explicit?.trim()) return explicit.trim();
      return photoMap[normalizePlayerPhotoKey(name)];
    },
    [photoMap]
  );

  const scheduleGroups = useMemo(() => {
    const filtered = effectiveMatches.filter((m) => {
      const eff = resolveEffectiveMatchStatus(m, nowMs);
      if (eff === "COMPLETED") return false;
      if (formatChip === "ALL") return true;
      const fmt = (m.format ?? "").toUpperCase();
      if (formatChip === "Test") return fmt === "TEST";
      if (formatChip === "ODI") return fmt === "ODI";
      return fmt === "T20I" || fmt === "T20";
    });
    const map = new Map<string, { label: string; list: CricketMatchDoc[] }>();
    for (const m of filtered) {
      const tour = resolveCanonicalTour(m);
      const entry = map.get(tour.tourKey) ?? {
        label: tour.tourLabel,
        list: [],
      };
      entry.list.push(m);
      map.set(tour.tourKey, entry);
    }
    return Array.from(map.entries());
  }, [effectiveMatches, nowMs, formatChip]);

  const completedResults = useMemo(
    () =>
      effectiveMatches
        .filter((m) => resolveEffectiveMatchStatus(m, nowMs) === "COMPLETED")
        .sort(
          (a, b) =>
            (b.completedAt ?? b.startTimeMs ?? 0) -
            (a.completedAt ?? a.startTimeMs ?? 0)
        ),
    [effectiveMatches, nowMs]
  );

  const squadByRole = useMemo(() => {
    const seen = new Set<string>();
    const combined: MatchSquadMember[] = [];
    for (const p of config.defaultSquads) {
      const k = normalizePlayerPhotoKey(p.name);
      if (seen.has(k)) continue;
      seen.add(k);
      combined.push({
        ...p,
        avatarUrl: resolveAvatar(p.name, p.avatarUrl),
      });
    }
    const groups: Record<string, MatchSquadMember[]> = {
      Batters: [],
      "All-Rounders": [],
      "Wicket-Keepers": [],
      Bowlers: [],
    };
    for (const p of combined) {
      const r = (p.role ?? "").toLowerCase();
      if (p.isWicketkeeper || r.includes("keeper") || r.includes("wk")) {
        groups["Wicket-Keepers"].push(p);
      } else if (r.includes("all-rounder") || r.includes("all rounder")) {
        groups["All-Rounders"].push(p);
      } else if (r.includes("bowl")) {
        groups.Bowlers.push(p);
      } else {
        groups.Batters.push(p);
      }
    }
    return Object.entries(groups);
  }, [config.defaultSquads, resolveAvatar]);

  const leaderboardRows = useMemo(() => {
    const q = statSearch.trim().toLowerCase();
    return ALL_TIME_CAREER_STATS.filter((e) => {
      if (e.gender !== config.gender) return false;
      if (statStatus !== "ALL" && e.status !== statStatus) return false;
      if (q && !e.name.toLowerCase().includes(q)) return false;
      return true;
    })
      .map((e) => ({
        entry: e,
        line: e.formats[statFormat] ?? {},
        avatarUrl: resolveAvatar(e.name),
      }))
      .sort((a, b) => {
        if (statCat === "batting") {
          return (b.line.runs ?? -1) - (a.line.runs ?? -1);
        }
        return (b.line.wickets ?? -1) - (a.line.wickets ?? -1);
      });
  }, [config.gender, statFormat, statCat, statStatus, statSearch, resolveAvatar]);

  return (
    <div className="mx-auto max-w-6xl overflow-x-hidden px-3 py-4 pb-24 sm:px-6 sm:py-7 md:pb-10">
      <PortalNavMenu mode="matches" activeTarget="matches" />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/matches"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-xs font-bold text-slate-300 transition hover:border-slate-700 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Matches
        </Link>
        <div className="flex items-center gap-1.5">
          <Link
            href="/teams/india-men"
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
              teamSlug === "india-men"
                ? "border-sky-400 bg-sky-500/20 text-sky-100"
                : "border-slate-800 bg-slate-900 text-slate-400 hover:text-white"
            }`}
          >
            India Men
          </Link>
          <Link
            href="/teams/india-women"
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
              teamSlug === "india-women"
                ? "border-indigo-400 bg-indigo-500/20 text-indigo-100"
                : "border-slate-800 bg-slate-900 text-slate-400 hover:text-white"
            }`}
          >
            India Women
          </Link>
        </div>
      </div>

      {/* Team Hero */}
      <section
        className={`mb-5 rounded-2xl border border-slate-800 bg-gradient-to-br ${config.accentFrom} p-5 shadow-xl`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-sky-300">
              <span>{config.shortCode} Team Hub</span>
              <span className="rounded border border-sky-500/35 bg-sky-500/15 px-1.5 py-0.5 text-[10px]">
                KhelDesk
              </span>
            </div>
            <h1 className="mt-1 text-2xl font-black text-white sm:text-3xl">
              {config.label}
            </h1>
            <p className="mt-1 text-xs text-slate-300">{config.subtitle}</p>
          </div>
          <div className="flex gap-2 text-xs">
            <span className="rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-1.5 font-bold text-slate-200">
              Results: {completedResults.length}
            </span>
            <span className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 font-bold text-amber-200">
              Upcoming:{" "}
              {scheduleGroups.reduce((sum, [, g]) => sum + g.list.length, 0)}
            </span>
          </div>
        </div>

        {/* 5 Tabs */}
        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-slate-800/80 pt-3">
          {(
            [
              { id: "schedule", label: "Schedule", icon: Calendar },
              { id: "results", label: "Results", icon: Trophy },
              { id: "players", label: "Players", icon: Users },
              { id: "stats", label: "Stats", icon: BarChart3 },
              { id: "news", label: "News", icon: Newspaper },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  tab === t.id
                    ? "border-amber-400/70 bg-amber-500/20 text-amber-100"
                    : "border-slate-800 bg-slate-950/70 text-slate-400 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* SCHEDULE */}
      {tab === "schedule" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {(["ALL", "Test", "ODI", "T20I"] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setFormatChip(fmt)}
                className={`rounded-lg border px-3 py-1 text-[11px] font-bold ${
                  formatChip === fmt
                    ? "border-sky-400 bg-sky-500/20 text-sky-100"
                    : "border-slate-800 bg-slate-900 text-slate-400 hover:text-white"
                }`}
              >
                {fmt === "ALL" ? "All" : fmt}
              </button>
            ))}
          </div>

          {scheduleGroups.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/60 p-8 text-center text-xs text-slate-400">
              No upcoming fixtures match this filter.
            </div>
          ) : (
            scheduleGroups.map(([tourKey, group]) => (
              <div
                key={tourKey}
                className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4"
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <Link
                    href={`/series/${tourKey}`}
                    className="text-sm font-black text-white hover:text-amber-300"
                  >
                    {group.label}
                  </Link>
                  <span className="text-[11px] font-semibold text-slate-400">
                    {group.list.length} match{group.list.length === 1 ? "" : "es"}
                  </span>
                </div>
                <div className="space-y-2">
                  {group.list.map((m) => {
                    const eff = resolveEffectiveMatchStatus(m, nowMs);
                    return (
                      <Link
                        key={m.id}
                        href={`/matches/${m.id}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-950/70 p-3 transition hover:border-sky-500/40"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-[10px] font-black uppercase">
                            <span
                              className={
                                eff === "LIVE"
                                  ? "text-rose-400"
                                  : "text-amber-300"
                              }
                            >
                              {eff}
                            </span>
                            <span className="text-slate-400">{m.format}</span>
                            <span className="text-slate-300">{m.matchTitle}</span>
                          </div>
                          <div className="mt-1 truncate text-sm font-bold text-white">
                            {m.teamAName} vs {m.teamBName}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {m.venue}
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* RESULTS */}
      {tab === "results" && (
        <div className="space-y-2.5">
          {completedResults.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/60 p-8 text-center text-xs text-slate-400">
              No completed results yet.
            </div>
          ) : (
            completedResults.map((m) => (
              <Link
                key={m.id}
                href={`/matches/${m.id}`}
                className="block rounded-2xl border border-slate-800 bg-slate-900/75 p-4 transition hover:border-emerald-500/40"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-slate-400">
                    {m.matchTitle} • {m.format}
                  </span>
                  {m.playerOfTheMatch && (
                    <span className="font-bold text-amber-300">
                      POTM: {m.playerOfTheMatch}
                    </span>
                  )}
                </div>
                <div className="mt-1.5 text-sm font-black text-white">
                  {m.teamAName} vs {m.teamBName}
                </div>
                <div className="mt-1 flex flex-wrap gap-3 text-xs text-slate-300">
                  {m.innings.slice(0, 2).map((inn) => (
                    <span key={inn.id}>
                      <strong>{inn.battingTeamCode}</strong> {inn.runs}/
                      {inn.wickets} ({inn.overs})
                    </span>
                  ))}
                </div>
                {m.resultSummary && (
                  <p className="mt-1.5 text-xs font-bold text-emerald-300">
                    {m.resultSummary}
                  </p>
                )}
              </Link>
            ))
          )}
        </div>
      )}

      {/* PLAYERS */}
      {tab === "players" && (
        <div className="space-y-4">
          {squadByRole.map(([role, members]) =>
            members.length === 0 ? null : (
              <div
                key={role}
                className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4"
              >
                <h2 className="mb-3 text-sm font-black text-white">
                  {role} ({members.length})
                </h2>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {members.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center gap-3 rounded-xl border border-slate-800/80 bg-slate-950/70 p-2.5"
                    >
                      <PlayerPortrait
                        name={p.name}
                        avatarUrl={p.avatarUrl}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-white">
                          {p.name}
                          {p.isCaptain ? " (C)" : p.isViceCaptain ? " (VC)" : ""}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {p.role}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          )}
        </div>
      )}

      {/* STATS */}
      {tab === "stats" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/75 p-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "ALL", label: "All Formats" },
                  { id: "TEST", label: "Test" },
                  { id: "ODI", label: "ODI" },
                  { id: "T20I", label: "T20I" },
                  { id: "LEAGUE", label: config.leagueLabel },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatFormat(f.id)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                    statFormat === f.id
                      ? "border-amber-400 bg-amber-500/20 text-amber-100"
                      : "border-slate-800 bg-slate-950 text-slate-400 hover:text-white"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStatCat("batting")}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                  statCat === "batting"
                    ? "border-sky-400 bg-sky-500/20 text-sky-100"
                    : "border-slate-800 bg-slate-950 text-slate-400"
                }`}
              >
                Batting
              </button>
              <button
                type="button"
                onClick={() => setStatCat("bowling")}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                  statCat === "bowling"
                    ? "border-emerald-400 bg-emerald-500/20 text-emerald-100"
                    : "border-slate-800 bg-slate-950 text-slate-400"
                }`}
              >
                Bowling
              </button>
              <select
                value={statStatus}
                onChange={(e) =>
                  setStatStatus(e.target.value as "ALL" | "ACTIVE" | "RETIRED")
                }
                className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white"
              >
                <option value="ALL">All Eras</option>
                <option value="ACTIVE">Active</option>
                <option value="RETIRED">Retired</option>
              </select>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={statSearch}
                  onChange={(e) => setStatSearch(e.target.value)}
                  placeholder="Search player..."
                  className="w-36 rounded-lg border border-slate-700 bg-slate-950 py-1 pl-6 pr-2 text-[11px] text-white"
                />
              </div>
            </div>
          </div>

          {/* Desktop table */}
          <div className="hidden overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/75 md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-950/80 text-[10px] font-black uppercase text-slate-400">
                {statCat === "batting" ? (
                  <tr>
                    <th className="px-3 py-2.5">Player</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Mat</th>
                    <th className="px-3 py-2.5 text-right">Runs</th>
                    <th className="px-3 py-2.5 text-right">HS</th>
                    <th className="px-3 py-2.5 text-right">Avg</th>
                    <th className="px-3 py-2.5 text-right">SR</th>
                    <th className="px-3 py-2.5 text-right">100s</th>
                    <th className="px-3 py-2.5 text-right">50s</th>
                  </tr>
                ) : (
                  <tr>
                    <th className="px-3 py-2.5">Player</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Mat</th>
                    <th className="px-3 py-2.5 text-right">Wkts</th>
                    <th className="px-3 py-2.5 text-right">BBI</th>
                    <th className="px-3 py-2.5 text-right">Avg</th>
                    <th className="px-3 py-2.5 text-right">Econ</th>
                    <th className="px-3 py-2.5 text-right">5W</th>
                  </tr>
                )}
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {leaderboardRows.map(({ entry, line, avatarUrl }) => (
                  <tr key={entry.id} className="hover:bg-slate-800/40">
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2.5">
                        <PlayerPortrait name={entry.name} avatarUrl={avatarUrl} />
                        <div>
                          <div className="font-bold text-white">{entry.name}</div>
                          <div className="text-[10px] text-slate-400">
                            {entry.role}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-[10px] font-bold text-slate-400">
                      {entry.status}
                    </td>
                    {statCat === "batting" ? (
                      <>
                        <td className="px-3 py-2 text-right text-slate-300">
                          {formatCareerValue(line.matches)}
                        </td>
                        <td className="px-3 py-2 text-right font-black text-amber-300">
                          {formatCareerValue(line.runs)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-200">
                          {formatCareerValue(line.highestScore)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-300">
                          {formatCareerValue(line.average, 2)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-300">
                          {formatCareerValue(line.strikeRate, 2)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-200">
                          {formatCareerValue(line.hundreds)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-200">
                          {formatCareerValue(line.fifties)}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-3 py-2 text-right text-slate-300">
                          {formatCareerValue(line.matches)}
                        </td>
                        <td className="px-3 py-2 text-right font-black text-emerald-300">
                          {formatCareerValue(line.wickets)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-200">
                          {formatCareerValue(line.bestBowling)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-300">
                          {formatCareerValue(line.bowlingAverage, 2)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-300">
                          {formatCareerValue(line.economy, 2)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-200">
                          {formatCareerValue(line.fiveWickets)}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards (<768px) */}
          <div className="space-y-2 md:hidden">
            {leaderboardRows.map(({ entry, line, avatarUrl }) => (
              <div
                key={entry.id}
                className="rounded-xl border border-slate-800 bg-slate-900/75 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <PlayerPortrait name={entry.name} avatarUrl={avatarUrl} />
                    <div>
                      <div className="text-xs font-bold text-white">
                        {entry.name}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {entry.role} • {entry.status}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div
                      className={`text-sm font-black ${
                        statCat === "batting"
                          ? "text-amber-300"
                          : "text-emerald-300"
                      }`}
                    >
                      {statCat === "batting"
                        ? formatCareerValue(line.runs)
                        : formatCareerValue(line.wickets)}
                    </div>
                    <div className="text-[9px] uppercase text-slate-400">
                      {statCat === "batting" ? "Runs" : "Wkts"}
                    </div>
                  </div>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 border-t border-slate-800/80 pt-2 text-[10px] text-slate-300">
                  {statCat === "batting" ? (
                    <>
                      <span>HS: {formatCareerValue(line.highestScore)}</span>
                      <span>Avg: {formatCareerValue(line.average, 2)}</span>
                      <span>100s: {formatCareerValue(line.hundreds)}</span>
                    </>
                  ) : (
                    <>
                      <span>BBI: {formatCareerValue(line.bestBowling)}</span>
                      <span>Avg: {formatCareerValue(line.bowlingAverage, 2)}</span>
                      <span>5W: {formatCareerValue(line.fiveWickets)}</span>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
          <p className="text-[10px] text-slate-500">
            Unverified or unavailable granular format splits are shown as &ldquo;—&rdquo;.
          </p>
        </div>
      )}

      {/* NEWS */}
      {tab === "news" && (
        <div className="space-y-3">
          {newsItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/60 p-8 text-center text-xs text-slate-400">
              No {config.label} news updates yet. Admins can post updates from{" "}
              <Link href="/admin/matches" className="text-amber-300 underline">
                /admin/matches
              </Link>
              .
            </div>
          ) : (
            newsItems.map((n) => (
              <article
                key={n.id}
                className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4"
              >
                <div className="flex flex-wrap items-center gap-2 text-[10px] font-black uppercase text-sky-300">
                  <span>{n.category}</span>
                  {n.author && (
                    <span className="text-slate-400">• {n.author}</span>
                  )}
                </div>
                <h3 className="mt-1 text-sm font-black text-white">
                  {n.headline}
                </h3>
                <p className="mt-1 text-xs text-slate-300">{n.summary}</p>
              </article>
            ))
          )}
        </div>
      )}
    </div>
  );
}
