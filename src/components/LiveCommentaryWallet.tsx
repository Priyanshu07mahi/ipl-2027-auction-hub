"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Radio, Sparkles, Wallet, X } from "lucide-react";
import { collection, onSnapshot, orderBy, query } from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import {
  buildMatchPlayerAvatarLookup,
  computeSecondInningsChaseMetrics,
  getPlayerInitials,
  hydrateMatchesWithCanonicalAssets,
  isMatchWinnerBannerVisible,
  isSeriesFinaleMatch,
  isSeriesWinnerBannerVisible,
  mergeCommentaryFeed,
  OFFICIAL_SEEDED_CRICKET_MATCHES,
  resolveEffectiveMatchStatus,
} from "@/lib/matchesEngine";
import type { CricketMatchDoc, MergedCommentaryItem } from "@/types/matches";

export type CommentaryWalletFilter =
  | "all"
  | "over_summary"
  | "wicket"
  | "drs"
  | "feed";

function kindPillClasses(kind: MergedCommentaryItem["kind"]): string {
  switch (kind) {
    case "wicket":
      return "border-rose-500/45 bg-rose-500/20 text-rose-200";
    case "drs":
      return "border-sky-500/45 bg-sky-500/20 text-sky-200";
    case "milestone":
      return "border-amber-500/45 bg-amber-500/20 text-amber-200";
    case "over":
    case "over_summary":
      return "border-emerald-500/45 bg-emerald-500/15 text-emerald-200";
    default:
      return "border-slate-700 bg-slate-900 text-slate-300";
  }
}

function WalletPlayerBadge({
  name,
  avatarUrl,
  kind,
}: {
  name: string;
  avatarUrl?: string;
  kind: MergedCommentaryItem["kind"];
}) {
  const [errSrc, setErrSrc] = useState<string | null>(null);
  const trimmed = avatarUrl?.trim();
  const badgeClass =
    kind === "wicket"
      ? "border-rose-500/45 bg-rose-500/20 text-rose-200"
      : kind === "milestone"
        ? "border-amber-500/45 bg-amber-500/20 text-amber-200"
        : "border-sky-500/45 bg-sky-500/20 text-sky-200";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border py-0.5 pl-0.5 pr-2 text-[9px] font-extrabold ${badgeClass}`}
    >
      {trimmed && errSrc !== trimmed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={trimmed}
          alt={name}
          onError={() => setErrSrc(trimmed)}
          className="h-4 w-4 shrink-0 rounded-full object-cover object-top"
        />
      ) : (
        <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-slate-800 text-[7px] font-black text-slate-200">
          {getPlayerInitials(name)}
        </span>
      )}
      <span className="max-w-[110px] truncate">{name}</span>
    </span>
  );
}

export function LiveCommentaryWalletPanel({
  match,
  matches,
  selectedMatchId,
  onSelectMatchId,
  nowMs,
  onClose,
}: {
  match: CricketMatchDoc | null;
  matches?: CricketMatchDoc[];
  selectedMatchId?: string;
  onSelectMatchId?: (id: string) => void;
  nowMs?: number | null;
  onClose?: () => void;
}) {
  const [filter, setFilter] = useState<CommentaryWalletFilter>("all");

  const playerAvatars = useMemo(
    () => buildMatchPlayerAvatarLookup(match),
    [match]
  );

  const visibleInnings = useMemo(() => {
    if (!match) return [];
    return match.format === "Test" ? match.innings : match.innings.slice(0, 2);
  }, [match]);

  const defaultInnIdx = useMemo(
    () => Math.max(0, visibleInnings.length - 1),
    [visibleInnings]
  );

  const mergedFeed = useMemo(() => {
    if (!match) return [];
    return mergeCommentaryFeed(
      match.commentaryFeed ?? [],
      match.externalCommentary ?? [],
      defaultInnIdx
    );
  }, [match, defaultInnIdx]);

  const counts = useMemo(() => {
    let overs = 0;
    let wicket = 0;
    let drs = 0;
    let feed = 0;
    for (const item of mergedFeed) {
      if (item.kind === "over_summary" || item.kind === "over") overs += 1;
      if (item.kind === "wicket") wicket += 1;
      if (item.kind === "drs") drs += 1;
      if (item.isExternal) feed += 1;
    }
    return {
      all: mergedFeed.length,
      overs,
      wicket,
      drs,
      feed,
    };
  }, [mergedFeed]);

  const showSeriesWinnerFooter = useMemo(
    () => isSeriesWinnerBannerVisible(match, nowMs ?? null, matches),
    [match, nowMs, matches]
  );

  const walletAwards = useMemo(() => {
    if (!match) return null;
    const isFinale = isSeriesFinaleMatch(match, matches);
    const motmName =
      match.manOfTheMatch?.name?.trim() ||
      match.playerOfTheMatch?.trim() ||
      "";
    const potsName = isFinale
      ? match.manOfTheSeries?.name?.trim() ||
        match.playerOfTheSeries?.trim() ||
        ""
      : "";
    if (!motmName && !potsName) return null;
    return {
      isFinale,
      motm: motmName
        ? {
            name: motmName,
            teamCode: match.manOfTheMatch?.teamCode,
            avatarUrl:
              match.manOfTheMatch?.avatarUrl ||
              playerAvatars.resolve(motmName),
            contribution: match.manOfTheMatch?.matchContribution,
          }
        : null,
      pots: potsName
        ? {
            name: potsName,
            teamCode: match.manOfTheSeries?.teamCode,
            avatarUrl:
              match.manOfTheSeries?.avatarUrl ||
              playerAvatars.resolve(potsName),
            contribution: match.manOfTheSeries?.seriesContribution,
          }
        : null,
    };
  }, [match, matches, playerAvatars]);

  const filteredItems = useMemo(() => {
    if (filter === "over_summary") {
      return mergedFeed.filter(
        (item) => item.kind === "over_summary" || item.kind === "over"
      );
    }
    if (filter === "wicket") {
      return mergedFeed.filter((item) => item.kind === "wicket");
    }
    if (filter === "drs") {
      return mergedFeed.filter((item) => item.kind === "drs");
    }
    if (filter === "feed") {
      return mergedFeed.filter((item) => item.isExternal);
    }
    return mergedFeed;
  }, [mergedFeed, filter]);

  const latestInn =
    visibleInnings.length > 0
      ? visibleInnings[visibleInnings.length - 1]
      : undefined;

  const walletBanner = useMemo(() => {
    if (!match) return null;
    if (
      (match.resultSummary || match.liveStrip?.completedMatchSummary) &&
      isMatchWinnerBannerVisible(match, nowMs ?? null)
    ) {
      return {
        tone: "victory" as const,
        text: match.resultSummary || match.liveStrip?.completedMatchSummary || "",
      };
    }
    if (match.liveStrip?.inningsBreakActive) {
      return {
        tone: "break" as const,
        text:
          match.liveStrip.inningsBreakNote ||
          "INNINGS BREAK — CHASE BEGINS",
      };
    }
    const chase = computeSecondInningsChaseMetrics({
      innings: visibleInnings,
      inningsIndex: visibleInnings.length - 1,
      format: match.format,
      oversPerInnings: match.oversPerInnings,
      isMatchCompleted: match.status === "COMPLETED",
      targetOverride: match.liveStrip?.targetRuns,
    });
    if (chase) {
      const rrrPart =
        chase.rrrFormatted !== null ? ` • RRR ${chase.rrrFormatted}` : "";
      return {
        tone: "chase" as const,
        text: `Target ${chase.target} • CRR ${chase.crrFormatted}${rrrPart} • ${chase.equationText}`,
      };
    }
    return null;
  }, [match, visibleInnings, nowMs]);

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-4 py-3.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-300">
              <Wallet className="h-4 w-4" />
              Commentary Wallet
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
              <Radio className="h-2.5 w-2.5 animate-pulse" />
              Live Sync
            </span>
          </div>
          {match ? (
            <>
              <p className="mt-1 truncate text-xs font-bold text-white">
                {match.teamACode} vs {match.teamBCode}
                {latestInn
                  ? ` • ${latestInn.battingTeamCode} ${latestInn.runs}/${latestInn.wickets} (${latestInn.overs} ov)`
                  : ""}
              </p>
              {walletBanner && (
                <p
                  className={`mt-1 truncate rounded-md border px-2 py-0.5 text-[10px] font-extrabold ${
                    walletBanner.tone === "victory"
                      ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-200"
                      : walletBanner.tone === "break"
                        ? "border-amber-500/45 bg-amber-500/15 text-amber-200"
                        : "border-sky-500/40 bg-sky-500/15 text-sky-200"
                  }`}
                >
                  {walletBanner.text}
                </p>
              )}
            </>
          ) : (
            <p className="mt-1 text-xs text-slate-400">
              Select a match to view live commentary
            </p>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close commentary wallet"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Match Switcher when browsing globally */}
      {matches && matches.length > 1 && onSelectMatchId && (
        <div className="border-b border-slate-800/80 bg-slate-950/60 px-4 py-2.5">
          <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Active Match Stream
          </label>
          <select
            aria-label="Select match for commentary wallet"
            value={selectedMatchId ?? match?.id ?? ""}
            onChange={(e) => onSelectMatchId(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white focus:border-amber-400 focus:outline-none"
          >
            {matches.map((m) => (
              <option key={m.id} value={m.id}>
                [{resolveEffectiveMatchStatus(m, nowMs ?? null)}] {m.teamACode} vs{" "}
                {m.teamBCode} — {m.matchTitle}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Awards Strip (MoM only on regular matches; MoM + MoS side-by-side on series finales) */}
      {walletAwards && (
        <div
          className={`grid gap-2 border-b border-slate-800/80 bg-slate-950/55 px-4 py-2.5 ${
            walletAwards.isFinale && walletAwards.pots
              ? "grid-cols-2"
              : "grid-cols-1"
          }`}
        >
          {walletAwards.motm && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-950/25 p-2 text-[10px]">
              {walletAwards.motm.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={walletAwards.motm.avatarUrl}
                  alt={walletAwards.motm.name}
                  className="h-8 w-8 shrink-0 rounded-full border border-amber-400/50 bg-slate-900 object-cover object-top"
                />
              ) : (
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-amber-400/50 bg-amber-500/20 text-[9px] font-black text-amber-100">
                  {getPlayerInitials(walletAwards.motm.name)}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 font-black uppercase tracking-wider text-amber-300">
                  <span>MoM</span>
                  {walletAwards.motm.teamCode && (
                    <span className="rounded bg-slate-900 px-1 py-0 font-mono text-[8px] text-slate-300">
                      {walletAwards.motm.teamCode}
                    </span>
                  )}
                </div>
                <div className="truncate text-[11px] font-extrabold text-white">
                  {walletAwards.motm.name}
                </div>
                {walletAwards.motm.contribution && (
                  <div className="truncate text-[9px] text-amber-100/90">
                    {walletAwards.motm.contribution}
                  </div>
                )}
              </div>
            </div>
          )}

          {walletAwards.isFinale && walletAwards.pots && (
            <div className="flex items-center gap-2 rounded-xl border border-indigo-400/40 bg-indigo-950/30 p-2 text-[10px]">
              {walletAwards.pots.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={walletAwards.pots.avatarUrl}
                  alt={walletAwards.pots.name}
                  className="h-8 w-8 shrink-0 rounded-full border border-indigo-400/50 bg-slate-900 object-cover object-top"
                />
              ) : (
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-indigo-400/50 bg-indigo-500/20 text-[9px] font-black text-indigo-100">
                  {getPlayerInitials(walletAwards.pots.name)}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 font-black uppercase tracking-wider text-indigo-200">
                  <span>MoS</span>
                  {walletAwards.pots.teamCode && (
                    <span className="rounded bg-slate-900 px-1 py-0 font-mono text-[8px] text-slate-300">
                      {walletAwards.pots.teamCode}
                    </span>
                  )}
                </div>
                <div className="truncate text-[11px] font-extrabold text-white">
                  {walletAwards.pots.name}
                </div>
                {walletAwards.pots.contribution && (
                  <div className="truncate text-[9px] text-indigo-100/90">
                    {walletAwards.pots.contribution}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800/80 bg-slate-950/40 px-4 py-2.5">
        {(
          [
            { id: "all", label: "All", count: counts.all },
            { id: "over_summary", label: "Overs", count: counts.overs },
            { id: "wicket", label: "Wickets", count: counts.wicket },
            { id: "drs", label: "DRS", count: counts.drs },
            { id: "feed", label: "Feed", count: counts.feed },
          ] as const
        ).map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
                active
                  ? "border-amber-400 bg-amber-500/20 text-amber-200"
                  : "border-slate-800 bg-slate-900/80 text-slate-400 hover:border-slate-700 hover:text-white"
              }`}
            >
              <span>{tab.label}</span>
              <span className="rounded bg-white/10 px-1 py-0 text-[9px] font-black tabular-nums">
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Commentary List */}
      <div className="flex-1 space-y-2 overflow-y-auto p-4">
        {!match ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
            No live or recent matches found yet.
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
            {filter === "feed"
              ? "No external feed lines synced for this match yet. When admins sync or push feed updates, they appear here automatically."
              : `No ${filter === "all" ? "" : `${filter} `}commentary entries recorded yet.`}
          </div>
        ) : (
          filteredItems.map((item) => {
            const isHighlight =
              item.kind === "wicket" ||
              item.kind === "drs" ||
              item.kind === "milestone";
            const mentionedPlayer = isHighlight
              ? playerAvatars.findMentioned(item.text)
              : null;
            return item.kind === "over_summary" ? (
              <div
                key={`${item.id}-${item.over}`}
                className="rounded-xl border border-amber-500/45 bg-gradient-to-r from-amber-950/45 via-slate-900/95 to-indigo-950/40 px-3 py-2.5 text-xs shadow-sm"
              >
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-black uppercase text-slate-950">
                      End of Over {item.overSummary?.overNumber ?? item.over}
                    </span>
                    {item.overSummary?.isWicketMaiden ? (
                      <span className="rounded border border-fuchsia-400/60 bg-fuchsia-500/20 px-1.5 py-0.5 text-[9px] font-black uppercase text-fuchsia-200">
                        WICKET MAIDEN
                      </span>
                    ) : item.overSummary?.isMaiden ? (
                      <span className="rounded border border-emerald-400/60 bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-black uppercase text-emerald-200">
                        MAIDEN
                      </span>
                    ) : null}
                  </div>
                  <span className="text-[9px] font-bold text-slate-400">
                    Inn {item.inningsIndex + 1}
                  </span>
                </div>
                <p className="font-semibold leading-relaxed text-amber-100">
                  {item.text}
                </p>
              </div>
            ) : (
              <div
                key={`${item.id}-${item.over}`}
                className={`rounded-xl border px-3 py-2.5 text-xs ${
                  item.isExternal
                    ? "border-indigo-500/35 bg-indigo-950/20"
                    : "border-slate-800 bg-slate-950/80"
                }`}
              >
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] font-black text-amber-300">
                      {item.over}
                    </span>
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[9px] font-black uppercase ${kindPillClasses(
                        item.kind
                      )}`}
                    >
                      {item.kind}
                    </span>
                    {mentionedPlayer && (
                      <WalletPlayerBadge
                        name={mentionedPlayer.name}
                        avatarUrl={mentionedPlayer.avatarUrl}
                        kind={item.kind}
                      />
                    )}
                    <span className="rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-[9px] font-bold text-slate-400">
                      Inn {item.inningsIndex + 1}
                    </span>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-extrabold ${
                      item.isExternal
                        ? "border border-indigo-400/40 bg-indigo-500/15 text-indigo-200"
                        : "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    }`}
                  >
                    {item.isExternal && <Sparkles className="h-2.5 w-2.5" />}
                    {item.sourceLabel}
                  </span>
                </div>
                <p className="leading-relaxed text-slate-200">{item.text}</p>
              </div>
            );
          })
        )}
      </div>

      {showSeriesWinnerFooter && (
        <div className="flex items-center justify-between gap-2 border-t border-emerald-500/30 bg-emerald-950/35 px-4 py-2.5 text-[11px]">
          <span className="font-extrabold text-emerald-200">
            Series Complete — Ready for Next Series
          </span>
          <a
            href="/admin/matches"
            className="shrink-0 rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-black uppercase text-emerald-100 hover:bg-emerald-500/25"
          >
            Admin Desk →
          </a>
        </div>
      )}
    </div>
  );
}

export function LiveCommentaryWalletDrawer({
  match,
  open,
  onClose,
}: {
  match?: CricketMatchDoc | null;
  open: boolean;
  onClose: () => void;
}) {
  const configured = isFirebaseConfigured();
  const [matchesList, setMatchesList] = useState<CricketMatchDoc[]>(
    OFFICIAL_SEEDED_CRICKET_MATCHES
  );
  const [pickedMatchId, setPickedMatchId] = useState<string>("");
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const initTimer = window.setTimeout(() => setNowMs(Date.now()), 0);
    const interval = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || match || !configured || !db) return;
    const unsub = onSnapshot(
      query(collection(db, "cricket_matches"), orderBy("startTimeMs", "asc")),
      (snap) => {
        if (snap.docs.length > 0) {
          setMatchesList(
            hydrateMatchesWithCanonicalAssets(
              snap.docs.map((d) => ({
                ...(d.data() as CricketMatchDoc),
                id: d.id,
              }))
            )
          );
        }
      },
      () => {
        // Keep fallback list cleanly
      }
    );
    return () => unsub();
  }, [open, match, configured]);

  const orderedMatches = useMemo(() => {
    return [...matchesList].sort((a, b) => {
      const sa = resolveEffectiveMatchStatus(a, nowMs);
      const sb = resolveEffectiveMatchStatus(b, nowMs);
      const rank = (s: string) => (s === "LIVE" ? 0 : s === "COMPLETED" ? 1 : 2);
      return rank(sa) - rank(sb) || (b.updatedAt || 0) - (a.updatedAt || 0);
    });
  }, [matchesList, nowMs]);

  const activeMatch = useMemo(() => {
    if (match) return match;
    return (
      orderedMatches.find((m) => m.id === pickedMatchId) ??
      orderedMatches.find(
        (m) =>
          (m.commentaryFeed?.length ?? 0) > 0 ||
          (m.externalCommentary?.length ?? 0) > 0 ||
          resolveEffectiveMatchStatus(m, nowMs) === "LIVE"
      ) ??
      orderedMatches[0] ??
      null
    );
  }, [match, orderedMatches, pickedMatchId, nowMs]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Live Commentary Wallet"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col border-l border-amber-500/25 bg-[#080e1c]/98 shadow-[-16px_0_44px_rgba(0,0,0,0.8)] backdrop-blur-xl"
      >
        <LiveCommentaryWalletPanel
          match={activeMatch}
          matches={match ? undefined : orderedMatches}
          selectedMatchId={activeMatch?.id}
          onSelectMatchId={setPickedMatchId}
          nowMs={nowMs}
          onClose={onClose}
        />
      </aside>
    </div>
  );
}
