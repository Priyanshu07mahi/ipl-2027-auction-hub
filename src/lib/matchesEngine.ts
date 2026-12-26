import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  Firestore,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import {
  CricketFormat,
  CricketGender,
  CricketMatchDoc,
  CricketMatchStatus,
  DismissalType,
  LiveDeliveryKind,
  LiveScoringMode,
  MatchAwardDetails,
  MatchBatterLine,
  MatchBowlerLine,
  MatchCelebrationEvent,
  MatchCelebrationKind,
  MatchCheckpoint,
  MatchCommentaryEntry,
  MatchCommentaryKind,
  MatchConcussionSubstitute,
  MatchCustomPhaseRange,
  MatchDrsDecision,
  MatchDrsReviewEvent,
  MatchDrsReviews,
  MatchDrsReviewType,
  MatchDrsStatus,
  MatchDroppedCatchEvent,
  TeamNewsDoc,
  MatchExternalCommentaryItem,
  MatchExtras,
  MatchFallOfWicketEntry,
  MatchInningsSnapshot,
  MatchLastCompletedOverSummary,
  MatchLiveStrip,
  MatchOfficialsInfo,
  MatchOverBallLog,
  MatchPartnershipEntry,
  MatchPowerplayEntry,
  MatchSquadMember,
  MatchSupportStaffMember,
  MatchThirdUmpireReview,
  MatchTossInfo,
  MergedCommentaryItem,
  ThirdUmpireReviewReason,
  ThirdUmpireVerdict,
} from "@/types/matches";

export interface NextSeriesDefaults {
  seriesName: string;
  format: CricketFormat;
  gender: CricketGender;
  teamACode: string;
  teamAName: string;
  teamBCode: string;
  teamBName: string;
  seriesLength: number;
  matchNumber: number;
  isIndiaMatch: boolean;
  clearedAwards: {
    playerOfTheMatch: "";
    manOfTheMatch: null;
    playerOfTheSeries: "";
    manOfTheSeries: null;
  };
}

function getSameSeriesFormatMatches(
  match: CricketMatchDoc,
  allMatches?: CricketMatchDoc[]
): CricketMatchDoc[] {
  if (!allMatches || allMatches.length === 0) return [match];
  const slug = getMatchSeriesSlug(match);
  const fmt = (match.format ?? "").trim().toUpperCase();
  return allMatches
    .filter(
      (m) =>
        getMatchSeriesSlug(m) === slug &&
        (m.format ?? "").trim().toUpperCase() === fmt
    )
    .sort((a, b) => (a.startTimeMs || 0) - (b.startTimeMs || 0));
}

function parseMatchOrdinalFromTitle(title?: string): number | null {
  const raw = (title ?? "").trim();
  if (!raw) return null;
  const m = raw.match(/\b(\d+)(?:st|nd|rd|th)\b/i);
  if (m) {
    const n = Number.parseInt(m[1], 10);
    if (Number.isFinite(n) && n >= 1) return n;
  }
  return null;
}

function getKnownSeriesLength(
  match: CricketMatchDoc,
  group: CricketMatchDoc[]
): number {
  const slug = getMatchSeriesSlug(match);
  const fmt = (match.format ?? "").trim().toUpperCase();

  // Known bilateral series defaults (IND vs SL 2026 ODIs & T20Is are 3-match series)
  if (slug === "sl-in-ind-2026" && (fmt === "ODI" || fmt === "T20I")) {
    const explicit =
      typeof match.seriesLength === "number" && match.seriesLength >= 3
        ? Math.round(match.seriesLength)
        : 0;
    return explicit || 3;
  }

  const maxGroupExplicit = group.reduce((max, m) => {
    const len =
      typeof m.seriesLength === "number" && m.seriesLength >= 2
        ? Math.round(m.seriesLength)
        : 0;
    return Math.max(max, len);
  }, 0);

  if (maxGroupExplicit >= 2) return maxGroupExplicit;
  if (group.length >= 3) return group.length;
  return 0;
}

/** Detect whether a match is the finale of its series (e.g. 3rd of 3, 5th of 5, or explicit finale flag). */
export function isSeriesFinaleMatch(
  match?: CricketMatchDoc | null,
  seriesMatches?: CricketMatchDoc[]
): boolean {
  if (!match) return false;
  if (match.isSeriesFinale === true) return true;
  if (match.isSeriesFinale === false) return false;

  const group = getSameSeriesFormatMatches(match, seriesMatches);
  const seriesLen = getKnownSeriesLength(match, group);
  const matchNum =
    typeof match.matchNumber === "number" && match.matchNumber > 0
      ? Math.round(match.matchNumber)
      : parseMatchOrdinalFromTitle(match.matchTitle) ?? 0;

  if (seriesLen >= 2 && matchNum > 0) {
    return matchNum === seriesLen;
  }

  const lowerTitle = (match.matchTitle ?? "").toLowerCase();
  if (/\bfinal\b/.test(lowerTitle) && !/\bsemi/.test(lowerTitle)) {
    return true;
  }

  return false;
}

export function prefillMatchContributionFromScorecard(
  match: CricketMatchDoc | null | undefined,
  playerName: string
): string {
  const clean = playerName.trim();
  if (!match || !clean) return "";

  const parts: string[] = [];
  for (const inn of match.innings ?? []) {
    const bat = (inn.batting ?? []).find(
      (b) => b.name.trim() && isSameCricketer(b.name, clean)
    );
    if (bat && (bat.runs > 0 || bat.balls > 0)) {
      const notOut =
        bat.dismissalType === "not_out" ||
        (bat.dismissalText ?? bat.status ?? "").toLowerCase().includes("not out");
      const sr =
        bat.balls > 0 ? ` SR ${((bat.runs / bat.balls) * 100).toFixed(1)}` : "";
      const boundaries =
        bat.fours > 0 || bat.sixes > 0
          ? `, ${bat.fours}x4 ${bat.sixes}x6`
          : "";
      parts.push(
        `${bat.runs}${notOut ? "*" : ""}(${bat.balls}${boundaries})${sr}`
      );
    }

    const bowl = (inn.bowling ?? []).find(
      (bw) => bw.name.trim() && isSameCricketer(bw.name, clean)
    );
    if (bowl && (bowl.wickets > 0 || oversStringToTotalBalls(bowl.overs) > 0)) {
      const econ = computeBowlerEconomy(bowl.runs, bowl.overs);
      parts.push(
        `${bowl.wickets}/${bowl.runs} (${bowl.overs} ov, Econ ${econ})`
      );
    }
  }
  return parts.join(" • ");
}

export function prefillSeriesContributionFromMatches(
  seriesMatches: CricketMatchDoc[],
  playerName: string
): string {
  const clean = playerName.trim();
  if (!clean || seriesMatches.length === 0) return "";

  let matchesWithBat = 0;
  let outs = 0;
  let totalRuns = 0;
  let totalBalls = 0;
  let fifties = 0;
  let hundreds = 0;

  let totalWickets = 0;
  let totalRunsConceded = 0;
  let totalBowledBalls = 0;
  let seenMatches = 0;

  for (const m of seriesMatches) {
    let participated = false;
    for (const inn of m.innings ?? []) {
      const bat = (inn.batting ?? []).find(
        (b) => b.name.trim() && isSameCricketer(b.name, clean)
      );
      if (bat) {
        participated = true;
        matchesWithBat += 1;
        totalRuns += Math.max(0, Math.round(Number(bat.runs) || 0));
        totalBalls += Math.max(0, Math.round(Number(bat.balls) || 0));
        if (bat.runs >= 100) hundreds += 1;
        else if (bat.runs >= 50) fifties += 1;
        const notOut =
          bat.dismissalType === "not_out" ||
          (bat.dismissalText ?? bat.status ?? "").toLowerCase().includes("not out");
        if (!notOut) outs += 1;
      }

      const bowl = (inn.bowling ?? []).find(
        (bw) => bw.name.trim() && isSameCricketer(bw.name, clean)
      );
      if (bowl) {
        participated = true;
        totalWickets += Math.max(0, Math.round(Number(bowl.wickets) || 0));
        totalRunsConceded += Math.max(0, Math.round(Number(bowl.runs) || 0));
        totalBowledBalls += oversStringToTotalBalls(bowl.overs);
      }
    }
    if (participated) seenMatches += 1;
  }

  const parts: string[] = [];
  if (matchesWithBat > 0 && (totalRuns > 0 || totalBalls > 0)) {
    const avg =
      outs > 0
        ? (totalRuns / outs).toFixed(1)
        : totalRuns > 0
          ? `${totalRuns}*`
          : "0.0";
    const sr =
      totalBalls > 0 ? `, SR ${((totalRuns / totalBalls) * 100).toFixed(1)}` : "";
    const milestones: string[] = [];
    if (hundreds > 0) milestones.push(`${hundreds}x100`);
    if (fifties > 0) milestones.push(`${fifties}x50`);
    const msText = milestones.length > 0 ? `, ${milestones.join(" ")}` : "";
    parts.push(`${totalRuns} runs (Avg ${avg}${sr}${msText})`);
  }

  if (totalWickets > 0 || totalBowledBalls > 0) {
    const econ =
      totalBowledBalls > 0
        ? `, Econ ${((totalRunsConceded * 6) / totalBowledBalls).toFixed(2)}`
        : "";
    parts.push(`${totalWickets} wkt${totalWickets === 1 ? "" : "s"}${econ}`);
  }

  if (parts.length === 0) return "";
  const matchTag = seenMatches > 0 ? `${seenMatches} mat • ` : "";
  return `${matchTag}${parts.join(" • ")}`;
}

function incrementSeriesLabel(rawName: string): string {
  const clean = (rawName ?? "").trim();
  if (!clean) return "Next Series 2027";
  const yearMatch = clean.match(/\b(20\d{2})\b/);
  if (yearMatch) {
    const nextYear = Number.parseInt(yearMatch[1], 10) + 1;
    return clean.replace(yearMatch[1], String(nextYear));
  }
  const partMatch = clean.match(/\bPart\s+(\d+)\b/i);
  if (partMatch) {
    const nextPart = Number.parseInt(partMatch[1], 10) + 1;
    return clean.replace(partMatch[0], `Part ${nextPart}`);
  }
  return `${clean} — Next Edition`;
}

export function computeNextSeriesState(
  match: CricketMatchDoc | null | undefined,
  allMatches?: CricketMatchDoc[]
): {
  seriesKey: string;
  isFinale: boolean;
  isSeriesCompleted: boolean;
  promptNextSeries: boolean;
  seriesLength: number;
  matchNumber: number;
  nextSeriesDefaults: NextSeriesDefaults | null;
} {
  if (!match) {
    return {
      seriesKey: "",
      isFinale: false,
      isSeriesCompleted: false,
      promptNextSeries: false,
      seriesLength: 0,
      matchNumber: 0,
      nextSeriesDefaults: null,
    };
  }

  const seriesKey = `${getMatchSeriesSlug(match)}::${(match.format ?? "").trim().toUpperCase()}`;
  const group = getSameSeriesFormatMatches(match, allMatches);
  const seriesLength = getKnownSeriesLength(match, group) || 3;
  const matchNumber =
    typeof match.matchNumber === "number" && match.matchNumber > 0
      ? Math.round(match.matchNumber)
      : parseMatchOrdinalFromTitle(match.matchTitle) ??
        Math.max(1, group.findIndex((m) => m.id === match.id) + 1);

  const isFinale = isSeriesFinaleMatch(match, allMatches);
  const statusUpper = String(match.status ?? "").toUpperCase();
  const isSeriesCompleted = isFinale && statusUpper === "COMPLETED";
  const promptNextSeries =
    isSeriesCompleted &&
    (match.isSeriesFinale === true ||
      (seriesLength >= 3 && matchNumber === seriesLength));

  const nextSeriesDefaults: NextSeriesDefaults = {
    seriesName: incrementSeriesLabel(match.seriesName),
    format: match.format,
    gender: match.gender ?? "MEN",
    teamACode: match.teamBCode,
    teamAName: match.teamBName,
    teamBCode: match.teamACode,
    teamBName: match.teamAName,
    seriesLength,
    matchNumber: 1,
    isIndiaMatch: Boolean(match.isIndiaMatch),
    clearedAwards: {
      playerOfTheMatch: "",
      manOfTheMatch: null,
      playerOfTheSeries: "",
      manOfTheSeries: null,
    },
  };

  return {
    seriesKey,
    isFinale,
    isSeriesCompleted,
    promptNextSeries,
    seriesLength,
    matchNumber,
    nextSeriesDefaults,
  };
}

function sanitizeAwardDetails(
  award?: MatchAwardDetails | null
): MatchAwardDetails | null {
  if (!award || !award.name?.trim()) return null;
  return {
    name: award.name.trim(),
    ...(award.teamCode?.trim()
      ? { teamCode: award.teamCode.trim().toUpperCase() }
      : {}),
    ...(award.avatarUrl?.trim() ? { avatarUrl: award.avatarUrl.trim() } : {}),
    ...(award.matchContribution?.trim()
      ? { matchContribution: award.matchContribution.trim() }
      : {}),
    ...(award.seriesContribution?.trim()
      ? { seriesContribution: award.seriesContribution.trim() }
      : {}),
  };
}

export function getPlayerInitials(name?: string): string {
  const parts = (name ?? "")
    .replace(/\([^)]*\)/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export interface MatchPlayerAvatarLookup {
  resolve: (name?: string, id?: string) => string | undefined;
  findMentioned: (text?: string) => { name: string; avatarUrl?: string } | null;
  entries: Array<{ id?: string; name: string; avatarUrl: string }>;
}

/** Build a name/ID-normalized avatar resolver from a match's squad & announcement pools. */
export function buildMatchPlayerAvatarLookup(
  match?: Pick<
    CricketMatchDoc,
    "teamASquad" | "teamASquadPool" | "teamBSquad" | "teamBSquadPool"
  > | null
): MatchPlayerAvatarLookup {
  const byId = new Map<string, string>();
  const byLowerName = new Map<string, string>();
  const entries: Array<{ id?: string; name: string; avatarUrl: string }> = [];

  if (!match) {
    return {
      resolve: () => undefined,
      findMentioned: () => null,
      entries,
    };
  }

  const pools = [
    ...(match.teamASquadPool ?? []),
    ...(match.teamASquad ?? []),
    ...(match.teamBSquadPool ?? []),
    ...(match.teamBSquad ?? []),
  ];

  for (const member of pools) {
    const url = member.avatarUrl?.trim();
    const name = member.name?.trim();
    if (!url || !name) continue;
    if (member.id && !byId.has(member.id)) {
      byId.set(member.id, url);
    }
    const lower = name.toLowerCase();
    if (!byLowerName.has(lower)) {
      byLowerName.set(lower, url);
      entries.push({ id: member.id, name, avatarUrl: url });
    }
  }

  const resolve = (name?: string, id?: string): string | undefined => {
    if (id && byId.has(id)) return byId.get(id);
    const clean = (name ?? "").trim();
    if (!clean) return undefined;
    const exact = byLowerName.get(clean.toLowerCase());
    if (exact) return exact;
    const matched = entries.find((e) => isSameCricketer(e.name, clean));
    return matched?.avatarUrl;
  };

  // Sort longest names first so full names match before shorter prefixes
  const sortedForMatch = [...entries].sort(
    (a, b) => b.name.length - a.name.length
  );

  const findMentioned = (
    text?: string
  ): { name: string; avatarUrl?: string } | null => {
    const lower = (text ?? "").toLowerCase();
    if (!lower) return null;
    for (const entry of sortedForMatch) {
      if (entry.name.length >= 3 && lower.includes(entry.name.toLowerCase())) {
        return { name: entry.name, avatarUrl: entry.avatarUrl };
      }
    }
    return null;
  };

  return { resolve, findMentioned, entries };
}

export interface CanonicalSeriesMediaMaps {
  playerPhotoByName: Map<string, string>;
  teamLogoByCode: Map<string, string>;
  resolvePlayerPhoto: (name?: string) => string | undefined;
  resolveTeamLogo: (code?: string) => string | undefined;
}

export function canonicalizeTeamLogoCode(code?: string): string {
  const clean = (code ?? "").trim().toUpperCase().replace(/\s+/g, " ");
  if (
    clean === "IND" ||
    clean === "IND-W" ||
    clean === "INDIA-W" ||
    clean === "IND-U19" ||
    clean === "INDIA-U19" ||
    clean === "INDIA U19" ||
    clean === "INDIA"
  ) {
    return "IND";
  }
  return clean;
}

/**
 * Build canonical player-photo and team-logo maps from all matches, prioritizing
 * the 3rd ODI (sl-ind-2026-odi-3) and most recently updated fixtures so photos
 * and logos propagate cleanly to earlier ODIs and T20Is without overwriting custom per-match media.
 */
export function buildCanonicalSeriesMediaMaps(
  matches: CricketMatchDoc[]
): CanonicalSeriesMediaMaps {
  const playerPhotoByName = new Map<string, string>();
  const teamLogoByCode = new Map<string, string>();
  const entries: Array<{ name: string; avatarUrl: string }> = [];

  const prioritized = [...matches].sort((a, b) => {
    const aOdi3 =
      a.id === "sl-ind-2026-odi-3" ||
      (getMatchSeriesSlug(a) === "sl-in-ind-2026" &&
        a.format === "ODI" &&
        /3rd/i.test(a.matchTitle))
        ? 1
        : 0;
    const bOdi3 =
      b.id === "sl-ind-2026-odi-3" ||
      (getMatchSeriesSlug(b) === "sl-in-ind-2026" &&
        b.format === "ODI" &&
        /3rd/i.test(b.matchTitle))
        ? 1
        : 0;
    if (aOdi3 !== bOdi3) return bOdi3 - aOdi3;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });

  for (const m of prioritized) {
    const codeA = canonicalizeTeamLogoCode(m.teamACode);
    const codeB = canonicalizeTeamLogoCode(m.teamBCode);
    if (codeA && m.teamALogoUrl?.trim() && !teamLogoByCode.has(codeA)) {
      teamLogoByCode.set(codeA, m.teamALogoUrl.trim());
    }
    if (codeB && m.teamBLogoUrl?.trim() && !teamLogoByCode.has(codeB)) {
      teamLogoByCode.set(codeB, m.teamBLogoUrl.trim());
    }

    const squads = [
      ...(m.teamASquadPool ?? []),
      ...(m.teamASquad ?? []),
      ...(m.teamBSquadPool ?? []),
      ...(m.teamBSquad ?? []),
    ];
    for (const p of squads) {
      const name = p.name?.trim();
      const url = p.avatarUrl?.trim();
      if (!name || !url) continue;
      const lower = name.toLowerCase();
      if (!playerPhotoByName.has(lower)) {
        playerPhotoByName.set(lower, url);
        entries.push({ name, avatarUrl: url });
      }
    }

    for (const award of [m.manOfTheMatch, m.manOfTheSeries]) {
      const name = award?.name?.trim();
      const url = award?.avatarUrl?.trim();
      if (!name || !url) continue;
      const lower = name.toLowerCase();
      if (!playerPhotoByName.has(lower)) {
        playerPhotoByName.set(lower, url);
        entries.push({ name, avatarUrl: url });
      }
    }
  }

  const resolvePlayerPhoto = (name?: string): string | undefined => {
    const clean = (name ?? "").trim();
    if (!clean) return undefined;
    const exact = playerPhotoByName.get(clean.toLowerCase());
    if (exact) return exact;
    return entries.find((e) => isSameCricketer(e.name, clean))?.avatarUrl;
  };

  const resolveTeamLogo = (code?: string): string | undefined => {
    const clean = canonicalizeTeamLogoCode(code);
    if (!clean) return undefined;
    return teamLogoByCode.get(clean);
  };

  return {
    playerPhotoByName,
    teamLogoByCode,
    resolvePlayerPhoto,
    resolveTeamLogo,
  };
}

function applyPhotosToSquad(
  squad: MatchSquadMember[] | undefined,
  resolvePlayerPhoto: (name?: string) => string | undefined
): MatchSquadMember[] {
  if (!squad || squad.length === 0) return [];
  return squad.map((p) => {
    if (p.avatarUrl?.trim()) return p;
    const propagated = resolvePlayerPhoto(p.name);
    return propagated ? { ...p, avatarUrl: propagated } : p;
  });
}

function isSlIndDec2026Odi(m: CricketMatchDoc): boolean {
  const fmt = (m.format ?? "").trim().toUpperCase();
  if (fmt !== "ODI") return false;
  const slug = getMatchSeriesSlug(m);
  if (slug === "sl-in-ind-2026") return true;
  if (
    m.id === "sl-ind-2026-odi-1" ||
    m.id === "sl-ind-2026-odi-2" ||
    m.id === "sl-ind-2026-odi-3"
  ) {
    return true;
  }
  const codes = new Set([
    (m.teamACode ?? "").trim().toUpperCase(),
    (m.teamBCode ?? "").trim().toUpperCase(),
  ]);
  const isIndSlPair = codes.has("IND") && codes.has("SL");
  const isDec2026 = (m.startTimeIso ?? "").startsWith("2026-12-");
  return isIndSlPair && isDec2026;
}

export function isMatchHidden(
  match?: Pick<CricketMatchDoc, "isHidden" | "archived"> | null
): boolean {
  return Boolean(match?.isHidden || match?.archived);
}

/**
 * Deduplicate repeated fixtures by normalized `id` and fallback composite key
 * (`normalize(seriesName)|format|matchNumber|startDate`), keeping the richer /
 * completed / more recently updated record.
 */
export function dedupeMatches(matches: CricketMatchDoc[]): CricketMatchDoc[] {
  const scoreDoc = (m: CricketMatchDoc): number => {
    let score = 0;
    if (String(m.status).toUpperCase() === "COMPLETED") score += 1000;
    else if (String(m.status).toUpperCase() === "LIVE") score += 500;
    score += (m.innings?.length ?? 0) * 100;
    if (m.manOfTheMatch?.name || m.playerOfTheMatch) score += 25;
    if (m.manOfTheSeries?.name || m.playerOfTheSeries) score += 25;
    if (m.teamALogoUrl || m.teamBLogoUrl) score += 10;
    if ((m.teamASquad?.length ?? 0) > 0 || (m.teamBSquad?.length ?? 0) > 0) score += 10;
    return score;
  };

  const pickBetter = (a: CricketMatchDoc, b: CricketMatchDoc): CricketMatchDoc => {
    const sa = scoreDoc(a);
    const sb = scoreDoc(b);
    if (sa !== sb) return sb > sa ? b : a;
    return (b.updatedAt || 0) >= (a.updatedAt || 0) ? b : a;
  };

  const byId = new Map<string, CricketMatchDoc>();
  for (const m of matches) {
    const normId = (m.id ?? "").trim().toLowerCase();
    if (!normId) continue;
    const prev = byId.get(normId);
    byId.set(normId, prev ? pickBetter(prev, m) : m);
  }

  const byComposite = new Map<string, CricketMatchDoc>();
  for (const m of byId.values()) {
    const normSeries = (m.seriesName ?? "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");
    const normFmt = (m.format ?? "").trim().toUpperCase();
    const mNum =
      typeof m.matchNumber === "number" && m.matchNumber > 0
        ? String(Math.round(m.matchNumber))
        : String(parseMatchOrdinalFromTitle(m.matchTitle) ?? m.matchTitle ?? "")
            .trim()
            .toLowerCase();
    const datePart = (m.startTimeIso ?? "").slice(0, 10) || "no-date";
    const key = `${normSeries}|${normFmt}|${mNum}|${datePart}`;
    const prev = byComposite.get(key);
    byComposite.set(key, prev ? pickBetter(prev, m) : m);
  }

  return Array.from(byComposite.values()).sort(
    (a, b) => (a.startTimeMs || 0) - (b.startTimeMs || 0)
  );
}

/**
 * Normalize IND vs SL 2026 ODI series grouping (ensuring 3rd ODI is always present
 * under ODI SERIES with seriesLength = 3 and canonical seriesSlug/seriesName) and
 * propagate missing player photos and team logos from the canonical series maps
 * without overwriting custom per-match media.
 */
export function enrichMatchesWithSeriesMediaAndDefaults(
  rawMatches: CricketMatchDoc[]
): CricketMatchDoc[] {
  const list = dedupeMatches(rawMatches).filter((m) => {
    // Filter out synthetic/bogus default form bleed ("India International Series 2027" IND vs AUS 1st T20I)
    const isSyntheticCatchAll =
      /india international series 2027/i.test(m.seriesName ?? "") &&
      m.format === "T20I" &&
      m.status === "UPCOMING" &&
      (m.innings?.length ?? 0) === 0;
    return !isSyntheticCatchAll;
  });
  const hasSlIndOdi1Or2 = list.some(isSlIndDec2026Odi);
  const hasSlIndOdi3 = list.some(
    (m) =>
      isSlIndDec2026Odi(m) &&
      (m.id === "sl-ind-2026-odi-3" ||
        /3rd/i.test(m.matchTitle) ||
        /ahmedabad/i.test(m.venue ?? "") ||
        (m.startTimeIso ?? "").startsWith("2026-12-19"))
  );

  if (hasSlIndOdi1Or2 && !hasSlIndOdi3) {
    const seedOdi3 = OFFICIAL_SEEDED_CRICKET_MATCHES.find(
      (m) => m.id === "sl-ind-2026-odi-3"
    );
    if (seedOdi3) {
      list.push(seedOdi3);
    }
  }

  // Ensure India Women in South Africa 2026 seed fixtures are always present
  const indWSaSeeds = OFFICIAL_SEEDED_CRICKET_MATCHES.filter(
    (m) => m.seriesSlug === "ind-w-in-sa-2026"
  );
  for (const seed of indWSaSeeds) {
    if (!list.some((m) => m.id === seed.id)) {
      list.push(seed);
    }
  }

  const seedOdi3Inn1 = OFFICIAL_SEEDED_CRICKET_MATCHES.find(
    (m) => m.id === "sl-ind-2026-odi-3"
  )?.innings?.[0];
  const hasStaleOdi3Inn1 = (inn?: MatchInningsSnapshot): boolean => {
    if (!inn) return true;
    const blob = JSON.stringify({
      batting: inn.batting ?? [],
      bowling: inn.bowling ?? [],
      fallOfWickets: inn.fallOfWickets ?? [],
      fallOfWicketsList: inn.fallOfWicketsList ?? [],
      partnerships: inn.partnerships ?? [],
    });
    return /charith asalanka|kuldeep yadav|kl rahul/i.test(blob);
  };

  const media = buildCanonicalSeriesMediaMaps(list);

  return list.map((m) => {
    const isSlIndOdi = isSlIndDec2026Odi(m);
    const isSlIndOdi3 =
      isSlIndOdi &&
      (m.id === "sl-ind-2026-odi-3" ||
        /3rd/i.test(m.matchTitle) ||
        /ahmedabad/i.test(m.venue ?? "") ||
        (m.startTimeIso ?? "").startsWith("2026-12-19"));

    // Bypass stale cached/Firestore Innings #1 on 3rd ODI
    const normalizedInnings =
      isSlIndOdi3 && seedOdi3Inn1 && hasStaleOdi3Inn1(m.innings?.[0])
        ? [
            { ...seedOdi3Inn1 },
            ...(m.innings && m.innings.length > 1 ? m.innings.slice(1) : []),
          ]
        : m.innings;

    let seriesSlug = m.seriesSlug;
    let seriesName = m.seriesName;
    let matchNumber = m.matchNumber;
    let seriesLength = m.seriesLength;
    let isSeriesFinale = m.isSeriesFinale;
    if (isSlIndOdi) {
      seriesSlug = "sl-in-ind-2026";
      seriesName = "Sri Lanka in India 2026";
      seriesLength = 3;
      if (
        /1st/i.test(m.matchTitle) ||
        m.id === "sl-ind-2026-odi-1" ||
        /visakhapatnam/i.test(m.venue ?? "") ||
        (m.startTimeIso ?? "").startsWith("2026-12-13")
      ) {
        matchNumber = 1;
        isSeriesFinale = false;
      } else if (
        /2nd/i.test(m.matchTitle) ||
        m.id === "sl-ind-2026-odi-2" ||
        /bengaluru/i.test(m.venue ?? "") ||
        (m.startTimeIso ?? "").startsWith("2026-12-16")
      ) {
        matchNumber = 2;
        isSeriesFinale = false;
      } else if (
        /3rd/i.test(m.matchTitle) ||
        m.id === "sl-ind-2026-odi-3" ||
        /ahmedabad/i.test(m.venue ?? "") ||
        (m.startTimeIso ?? "").startsWith("2026-12-19")
      ) {
        matchNumber = 3;
        isSeriesFinale = true;
      }
    }

    const teamALogoUrl =
      m.teamALogoUrl?.trim() || media.resolveTeamLogo(m.teamACode);
    const teamBLogoUrl =
      m.teamBLogoUrl?.trim() || media.resolveTeamLogo(m.teamBCode);

    const motmAvatar =
      m.manOfTheMatch?.avatarUrl?.trim() ||
      (m.manOfTheMatch?.name
        ? media.resolvePlayerPhoto(m.manOfTheMatch.name)
        : undefined);
    const mosAvatar =
      m.manOfTheSeries?.avatarUrl?.trim() ||
      (m.manOfTheSeries?.name
        ? media.resolvePlayerPhoto(m.manOfTheSeries.name)
        : undefined);

    // Force-hydrate verified screenshot scorecards for completed IND-W vs SA-W Test & 1st/2nd ODIs
    // (clearing any stale cached/Firestore snapshots for these IDs)
    const indWSaSeed =
      m.seriesSlug === "ind-w-in-sa-2026"
        ? indWSaSeeds.find((s) => s.id === m.id)
        : undefined;
    const isCompletedIndWOdi =
      m.id === "sa-w-ind-w-2026-odi-1" || m.id === "sa-w-ind-w-2026-odi-2";
    const isEmptyIndWTest =
      m.id === "sa-w-ind-w-2026-test-1" &&
      (!m.innings ||
        m.innings.length < 4 ||
        (m.innings[0]?.batting?.length ?? 0) === 0);
    const hydratedInnings =
      (isCompletedIndWOdi &&
        indWSaSeed?.innings &&
        indWSaSeed.innings.length >= 2) ||
      (isEmptyIndWTest &&
        indWSaSeed?.innings &&
        indWSaSeed.innings.length >= 4)
        ? indWSaSeed!.innings
        : normalizedInnings;
    const resolvedPlayingXIA =
      m.playingXIA && m.playingXIA.length > 0
        ? m.playingXIA
        : indWSaSeed?.playingXIA;
    const resolvedPlayingXIB =
      m.playingXIB && m.playingXIB.length > 0
        ? m.playingXIB
        : indWSaSeed?.playingXIB;

    const canonicalTour = resolveCanonicalTour({
      ...m,
      seriesName,
      seriesSlug,
    });
    const isZimInd2027Odi =
      canonicalTour.tourKey === "zim-in-ind-2027" ||
      (/zim/i.test(`${m.teamACode} ${m.teamBCode}`) &&
        /ind/i.test(`${m.teamACode} ${m.teamBCode}`) &&
        (m.startTimeIso ?? "").startsWith("2027-01"));
    const normalizedTourKey = isZimInd2027Odi
      ? "zim-in-ind-2027"
      : canonicalTour.tourKey;
    const normalizedTourLabel = isZimInd2027Odi
      ? "Zimbabwe in India 2027"
      : canonicalTour.tourLabel;
    let normalizedStartTimeIso = m.startTimeIso;
    let normalizedStartTimeMs = m.startTimeMs;
    if (isZimInd2027Odi) {
      const dStr = (m.startTimeIso ?? "").slice(0, 10);
      if (
        dStr === "2027-01-03" ||
        dStr === "2027-01-06" ||
        dStr === "2027-01-09"
      ) {
        normalizedStartTimeIso = `${dStr}T14:00:00+05:30`;
        normalizedStartTimeMs = Date.parse(normalizedStartTimeIso);
      }
    }
    const isZimOdi3 =
      isZimInd2027Odi &&
      (m.id === "zim-ind-2027-odi-3" ||
        /3rd/i.test(m.matchTitle ?? "") ||
        (normalizedStartTimeIso ?? "").startsWith("2027-01-09"));
    const isUnverifiedT20 =
      normalizedTourKey === "ind-w-in-sa-2026" &&
      (m.format === "T20I" || m.format === "T20");

    // Hydrate empty ZIM 2027 ODI squads non-destructively without overwriting manual admin edits
    const zimFallbackSquadA = isZimInd2027Odi
      ? isZimOdi3
        ? ZIM_IN_IND_2027_ODI_SQUADS.indiaOdi3
        : ZIM_IN_IND_2027_ODI_SQUADS.indiaOdi1And2
      : undefined;
    const zimFallbackSquadB = isZimInd2027Odi
      ? ZIM_IN_IND_2027_ODI_SQUADS.zimbabweOdi
      : undefined;
    const baseTeamASquad =
      m.teamASquad && m.teamASquad.length > 0
        ? m.teamASquad
        : indWSaSeed?.teamASquad ?? zimFallbackSquadA ?? m.teamASquad;
    const baseTeamBSquad =
      m.teamBSquad && m.teamBSquad.length > 0
        ? m.teamBSquad
        : indWSaSeed?.teamBSquad ?? zimFallbackSquadB ?? m.teamBSquad;

    return {
      ...m,
      innings: hydratedInnings,
      tourKey: normalizedTourKey,
      tourLabel: normalizedTourLabel,
      ...(isZimInd2027Odi
        ? {
            seriesSlug: "zim-in-ind-2027",
            seriesName: "Zimbabwe in India 2027",
            startTimeIso: normalizedStartTimeIso,
            startTimeMs: normalizedStartTimeMs,
            squadDeclared: true,
          }
        : {}),
      ...(typeof m.isUnverified === "boolean"
        ? { isUnverified: m.isUnverified }
        : isUnverifiedT20
          ? { isUnverified: true }
          : {}),
      ...(isCompletedIndWOdi && indWSaSeed
        ? {
            status: "COMPLETED" as const,
            resultSummary: m.resultSummary || indWSaSeed.resultSummary,
            playerOfTheMatch: m.playerOfTheMatch || indWSaSeed.playerOfTheMatch,
            manOfTheMatch: m.manOfTheMatch?.matchContribution
              ? m.manOfTheMatch
              : indWSaSeed.manOfTheMatch ?? m.manOfTheMatch,
          }
        : {}),
      seriesName,
      ...(seriesSlug ? { seriesSlug } : {}),
      ...(typeof matchNumber === "number" ? { matchNumber } : {}),
      ...(typeof seriesLength === "number" ? { seriesLength } : {}),
      ...(typeof isSeriesFinale === "boolean" ? { isSeriesFinale } : {}),
      ...(teamALogoUrl ? { teamALogoUrl } : {}),
      ...(teamBLogoUrl ? { teamBLogoUrl } : {}),
      ...(resolvedPlayingXIA && resolvedPlayingXIA.length > 0
        ? { playingXIA: resolvedPlayingXIA }
        : {}),
      ...(resolvedPlayingXIB && resolvedPlayingXIB.length > 0
        ? { playingXIB: resolvedPlayingXIB }
        : {}),
      teamASquad: applyPhotosToSquad(baseTeamASquad, media.resolvePlayerPhoto),
      teamBSquad: applyPhotosToSquad(baseTeamBSquad, media.resolvePlayerPhoto),
      ...(m.teamASquadPool
        ? {
            teamASquadPool: applyPhotosToSquad(
              m.teamASquadPool,
              media.resolvePlayerPhoto
            ),
          }
        : {}),
      ...(m.teamBSquadPool
        ? {
            teamBSquadPool: applyPhotosToSquad(
              m.teamBSquadPool,
              media.resolvePlayerPhoto
            ),
          }
        : {}),
      ...(m.manOfTheMatch && motmAvatar
        ? {
            manOfTheMatch: {
              ...m.manOfTheMatch,
              avatarUrl: motmAvatar,
            },
          }
        : {}),
      ...(m.manOfTheSeries && mosAvatar
        ? {
            manOfTheSeries: {
              ...m.manOfTheSeries,
              avatarUrl: mosAvatar,
            },
          }
        : {}),
    };
  });
}

export const hydrateMatchesWithCanonicalAssets =
  enrichMatchesWithSeriesMediaAndDefaults;

export function formatFielderDismissalLabel(
  fielderName: string,
  isSubstitute?: boolean
): string {
  const clean = (fielderName ?? "").trim();
  if (!clean) return "";
  if (!isSubstitute) return clean;
  if (/\(sub\)$/i.test(clean)) return clean;
  return `${clean} (sub)`;
}

function normalizeCricketerTokens(raw: string): string[] {
  const stripped = (raw ?? "")
    .replace(/\((?:sub|c|wk|c\s*&\s*wk)\)/gi, " ")
    .replace(/[.,'`-]/g, " ")
    .trim()
    .toLowerCase();
  if (!stripped) return [];
  const rawTokens = stripped.split(/\s+/).filter(Boolean);
  if (rawTokens.length <= 1) return rawTokens;

  // Combine consecutive leading single-letter initials (e.g. "k l rahul" -> "kl rahul")
  const merged: string[] = [];
  let initialBuf = "";
  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    if (i < rawTokens.length - 1 && tok.length === 1) {
      initialBuf += tok;
    } else {
      if (initialBuf) {
        merged.push(initialBuf);
        initialBuf = "";
      }
      merged.push(tok);
    }
  }
  if (initialBuf) merged.push(initialBuf);
  return merged;
}

export function isSameCricketer(a?: string, b?: string): boolean {
  const tokA = normalizeCricketerTokens(a ?? "");
  const tokB = normalizeCricketerTokens(b ?? "");
  if (tokA.length === 0 || tokB.length === 0) return false;

  const joinedA = tokA.join(" ");
  const joinedB = tokB.join(" ");
  if (joinedA === joinedB) return true;

  if (tokA.length === 1 || tokB.length === 1) {
    return false;
  }

  const lastA = tokA[tokA.length - 1];
  const lastB = tokB[tokB.length - 1];
  if (lastA !== lastB || lastA.length < 2) return false;

  const firstA = tokA[0];
  const firstB = tokB[0];
  if (firstA === firstB) {
    // Compare middle tokens if both have them
    if (tokA.length === 2 || tokB.length === 2) return true;
    return tokA.slice(1, -1).join(" ") === tokB.slice(1, -1).join(" ");
  }

  // Safe single-initial check (e.g. "J Bumrah" vs "Jasprit Bumrah")
  if (firstA.length === 1 && firstB.startsWith(firstA)) return true;
  if (firstB.length === 1 && firstA.startsWith(firstB)) return true;

  return false;
}

export function formatDismissalDisplay(
  line: Pick<
    MatchBatterLine,
    | "dismissalType"
    | "dismissedByFielder"
    | "fielderIsSubstitute"
    | "dismissedByBowler"
    | "dismissalText"
    | "status"
  >,
  bowlerNameOverride?: string
): string {
  const type = line.dismissalType;
  const rawFielder = (line.dismissedByFielder ?? "").trim();
  const fielder = formatFielderDismissalLabel(
    rawFielder,
    line.fielderIsSubstitute
  );
  const bowler = (bowlerNameOverride ?? line.dismissedByBowler ?? "").trim();

  if (!type) {
    const rawText = (line.dismissalText ?? line.status ?? "not out").trim() || "not out";
    const cbMatch = rawText.match(/^c\s+(.+?)\s+b\s+(.+)$/i);
    if (cbMatch && isSameCricketer(cbMatch[1], cbMatch[2])) {
      return `c & b ${cbMatch[2].trim()}`;
    }
    return rawText;
  }

  switch (type) {
    case "caught_and_bowled":
      return bowler ? `c & b ${bowler}` : "c & b";
    case "caught": {
      if (rawFielder && bowler && isSameCricketer(rawFielder, bowler)) {
        return `c & b ${bowler}`;
      }
      if (fielder && bowler) return `c ${fielder} b ${bowler}`;
      if (bowler) return `c & b ${bowler}`;
      if (fielder) return `c ${fielder}`;
      return "c & b";
    }
    case "stumped":
      return fielder && bowler
        ? `st ${fielder} b ${bowler}`
        : bowler
          ? `st b ${bowler}`
          : fielder
            ? `st ${fielder}`
            : "stumped";
    case "bowled":
      return bowler ? `b ${bowler}` : "bowled";
    case "lbw":
      return bowler ? `lbw b ${bowler}` : "lbw";
    case "run_out":
      return fielder ? `run out (${fielder})` : "run out";
    case "retired_hurt":
      return "retired hurt";
    case "hit_wicket":
      return bowler ? `hit wicket b ${bowler}` : "hit wicket";
    case "not_out":
    default:
      return "not out";
  }
}

export function formatDismissalLine(
  line: Pick<
    MatchBatterLine,
    | "dismissalType"
    | "dismissedByFielder"
    | "fielderIsSubstitute"
    | "dismissedByBowler"
    | "dismissalText"
    | "status"
  >
): string {
  return formatDismissalDisplay(line);
}

export const COMPLETED_HOME_RETENTION_MS = 30 * 60 * 60 * 1000;
export const MATCH_WINNER_BANNER_TTL_MS = 12 * 60 * 60 * 1000;
export const SERIES_WINNER_BANNER_TTL_MS = 24 * 60 * 60 * 1000;

export function isMatchWinnerBannerVisible(
  match:
    | Pick<
        CricketMatchDoc,
        "status" | "completedAt" | "resultSummary" | "liveStrip"
      >
    | null
    | undefined,
  nowMs: number | null,
  allMatches?: CricketMatchDoc[]
): boolean {
  if (!match) return false;
  const hasWinnerText = Boolean(
    match.resultSummary?.trim() || match.liveStrip?.completedMatchSummary?.trim()
  );
  if (!hasWinnerText) return false;
  if (match.status !== "COMPLETED" && !match.liveStrip?.completedMatchSummary) {
    return false;
  }
  if (nowMs === null) return false;
  // Strictly require a valid completedAt within the last 24 hours (metadata/POTM edits never re-surface old matches)
  if (typeof match.completedAt !== "number" || match.completedAt <= 0) {
    return false;
  }
  const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
  if (nowMs - match.completedAt > TWENTY_FOUR_HOURS_MS) {
    return false;
  }
  // Suppress concluded banner once any subsequent live match (Men's or Women's) has started
  if (allMatches && allMatches.length > 0) {
    const hasSubsequentLive = allMatches.some((other) => {
      const otherStatus = resolveEffectiveMatchStatus(other, nowMs);
      if (otherStatus !== "LIVE") return false;
      return (other.startTimeMs || 0) >= (match.completedAt ?? 0);
    });
    if (hasSubsequentLive) return false;
  }
  return true;
}

export function isSeriesWinnerBannerVisible(
  match: CricketMatchDoc | null | undefined,
  nowMs: number | null,
  seriesMatches?: CricketMatchDoc[]
): boolean {
  if (!match) return false;
  const state = computeNextSeriesState(match, seriesMatches);
  if (!state.isSeriesCompleted) return false;
  if (nowMs === null) return false;
  if (typeof match.completedAt !== "number" || match.completedAt <= 0) {
    return false;
  }
  if (nowMs - match.completedAt > SERIES_WINNER_BANNER_TTL_MS) {
    return false;
  }
  if (seriesMatches && seriesMatches.length > 0) {
    const hasSubsequentLive = seriesMatches.some((other) => {
      if (other.id === match.id) return false;
      const otherStatus = resolveEffectiveMatchStatus(other, nowMs);
      return (
        otherStatus === "LIVE" &&
        (other.startTimeMs || 0) >= (match.completedAt ?? 0)
      );
    });
    if (hasSubsequentLive) return false;
  }
  return true;
}

export function slugifySeriesName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function getMatchSeriesSlug(
  match: Pick<CricketMatchDoc, "seriesSlug" | "seriesName">
): string {
  return match.seriesSlug?.trim() || slugifySeriesName(match.seriesName);
}

export function resolveCanonicalTour(
  match: Pick<
    CricketMatchDoc,
    "tourKey" | "tourLabel" | "seriesSlug" | "seriesName" | "teamACode" | "teamBCode"
  >
): { tourKey: string; tourLabel: string } {
  const rawKey = (match.tourKey || match.seriesSlug || "").trim().toLowerCase();
  const rawName = (match.tourLabel || match.seriesName || "").trim();
  const combined = `${rawKey} ${rawName}`.toLowerCase();

  if (
    rawKey === "ind-w-in-sa-2026" ||
    /india women in south africa 2026|ind-w.*sa-w|sa-w.*ind-w/.test(combined)
  ) {
    return {
      tourKey: "ind-w-in-sa-2026",
      tourLabel: "India Women in South Africa 2026",
    };
  }
  if (
    rawKey === "sl-in-ind-2026" ||
    /sri lanka in india 2026/.test(combined)
  ) {
    return {
      tourKey: "sl-in-ind-2026",
      tourLabel: "Sri Lanka in India 2026",
    };
  }
  if (
    rawKey === "zim-in-ind-2027" ||
    rawKey === "zim-ind-2027" ||
    /zimbabwe.*india.*2027|zim-in-ind-2027|zim-ind-2027/.test(combined)
  ) {
    return {
      tourKey: "zim-in-ind-2027",
      tourLabel: "Zimbabwe in India 2027",
    };
  }
  if (
    rawKey === "aus-in-ind-2027" ||
    rawKey === "bgt-2027" ||
    /border-gavaskar.*2027|australia in india.*2027/.test(combined)
  ) {
    return {
      tourKey: "aus-in-ind-2027",
      tourLabel: "Australia in India 2027",
    };
  }

  return {
    tourKey: rawKey || slugifySeriesName(rawName || "series"),
    tourLabel: rawName || "Cricket Series",
  };
}

export function isIndiaCricketMatch(
  match: Pick<
    CricketMatchDoc,
    "isIndiaMatch" | "teamACode" | "teamAName" | "teamBCode" | "teamBName"
  >
): boolean {
  if (match.isIndiaMatch) return true;
  const codes = [match.teamACode, match.teamBCode].map((c) =>
    (c ?? "").trim().toUpperCase()
  );
  if (
    codes.includes("IND") ||
    codes.includes("IND-W") ||
    codes.includes("INDIA-W") ||
    codes.includes("IND-U19") ||
    codes.includes("INDIA U19") ||
    codes.includes("INDIA")
  ) {
    return true;
  }
  const names = [match.teamAName, match.teamBName].map((n) =>
    (n ?? "").trim().toLowerCase()
  );
  return names.some((n) => n === "india" || n.startsWith("india "));
}

/**
 * Automatically treats an UPCOMING match as LIVE once its scheduled startTimeMs
 * has arrived (unless manually marked COMPLETED by admin), or when status is LIVE.
 */
export function resolveEffectiveMatchStatus(
  match: Pick<CricketMatchDoc, "status" | "startTimeMs">,
  nowMs: number | null
): CricketMatchStatus {
  if (match.status === "COMPLETED") return "COMPLETED";
  if (match.status === "LIVE") return "LIVE";
  if (
    match.status === "UPCOMING" &&
    nowMs !== null &&
    typeof match.startTimeMs === "number" &&
    match.startTimeMs > 0 &&
    nowMs >= match.startTimeMs
  ) {
    return "LIVE";
  }
  return "UPCOMING";
}

export function isCompletedMatchWithinHomeWindow(
  match: CricketMatchDoc,
  nowMs: number | null
): boolean {
  if (nowMs === null) return false;
  const refMs = match.completedAt ?? match.startTimeMs;
  if (!refMs || refMs <= 0) return false;
  return nowMs - refMs <= COMPLETED_HOME_RETENTION_MS;
}

export function oversStringToDecimal(oversStr: string): number {
  const cleaned = (oversStr ?? "").trim();
  if (!cleaned) return 0;
  const parts = cleaned.split(".");
  const whole = Math.max(0, parseInt(parts[0] || "0", 10) || 0);
  const ballsRaw = parts[1] ? parseInt(parts[1].slice(0, 1), 10) || 0 : 0;
  const balls = Math.min(6, Math.max(0, ballsRaw));
  return whole + balls / 6;
}

export function oversStringToTotalBalls(oversStr: string): number {
  const cleaned = (oversStr ?? "").trim();
  if (!cleaned) return 0;
  const parts = cleaned.split(".");
  const whole = Math.max(0, parseInt(parts[0] || "0", 10) || 0);
  const ballsRaw = parts[1] ? parseInt(parts[1].slice(0, 1), 10) || 0 : 0;
  const balls = Math.min(6, Math.max(0, ballsRaw));
  return whole * 6 + balls;
}

export const parseOverToBalls = oversStringToTotalBalls;

/** Derive 1-based over without rounding so fractional decimals like 10.1–10.6 stay in over 10. */
export function deriveDeliveryOverNumber(over: number | string): number {
  if (typeof over === "number") {
    if (!Number.isFinite(over)) return 1;
    return Math.max(1, Math.floor(over));
  }
  const cleaned = (over ?? "").trim();
  if (!cleaned) return 1;
  const whole = Number.parseInt(cleaned.split(".")[0] || "1", 10);
  if (!Number.isFinite(whole)) return 1;
  return Math.max(1, whole);
}

export function totalBallsToOversString(totalBalls: number): string {
  const safe = Math.max(0, Math.round(totalBalls));
  const whole = Math.floor(safe / 6);
  const rem = safe % 6;
  return `${whole}.${rem}`;
}

export function computeBatterStrikeRate(runs: number, balls: number): string {
  if (!balls || balls <= 0) return "0.00";
  return ((runs / balls) * 100).toFixed(2);
}

export function computeBowlerEconomy(runs: number, oversStr: string): string {
  const decimalOvers = oversStringToDecimal(oversStr);
  if (decimalOvers <= 0) return "0.00";
  return (runs / decimalOvers).toFixed(2);
}

/** Compute the maximum overs a single bowler can bowl in an innings for the match format. */
export function getMaxOversPerBowler(
  format?: CricketFormat | string,
  oversPerInnings?: number
): number {
  const fmt = (format ?? "").trim().toUpperCase();
  if (fmt === "ODI") return 10;
  if (fmt === "T20" || fmt === "T20I" || fmt === "IPL") return 4;
  if (fmt === "TEST") return Number.POSITIVE_INFINITY;
  const fallbackOvers =
    typeof oversPerInnings === "number" && oversPerInnings > 0
      ? oversPerInnings
      : 20;
  return Math.ceil(fallbackOvers / 5);
}

/** Return true if a bowler has completed >= maxOversPerBowler overs. */
export function hasBowlerReachedOverCap(
  bowlerOrOvers: Pick<MatchBowlerLine, "overs"> | string | undefined,
  format?: CricketFormat | string,
  oversPerInnings?: number
): boolean {
  const maxOvers = getMaxOversPerBowler(format, oversPerInnings);
  if (!Number.isFinite(maxOvers) || !bowlerOrOvers) return false;
  const oversStr =
    typeof bowlerOrOvers === "string" ? bowlerOrOvers : bowlerOrOvers.overs;
  return oversStringToTotalBalls(oversStr) >= maxOvers * 6;
}

/** Recompute a bowler's maidens and wicket-maidens from per-over ball logs, preserving manual counts when logs are absent or incomplete. */
export function recomputeBowlerMaidenStats(
  bowlerLine: MatchBowlerLine,
  overLogs: MatchOverBallLog[],
  options?: { forceFullRecompute?: boolean }
): MatchBowlerLine {
  const existingMaidens = Math.max(
    0,
    Math.round(Number(bowlerLine.maidens) || 0)
  );
  const existingWicketMaidens = Math.max(
    0,
    Math.round(Number(bowlerLine.wicketMaidens) || 0)
  );
  const cleanName = (bowlerLine.name ?? "").trim();
  const cleanNameLower = cleanName.toLowerCase();

  if (!cleanName || !Array.isArray(overLogs) || overLogs.length === 0) {
    return options?.forceFullRecompute
      ? { ...bowlerLine, maidens: 0, wicketMaidens: 0 }
      : {
          ...bowlerLine,
          maidens: existingMaidens,
          wicketMaidens: existingWicketMaidens,
        };
  }

  const perOver = new Map<
    number,
    { legalBalls: number; bowlerRuns: number; wickets: number }
  >();
  let matchedLogsCount = 0;

  for (const log of overLogs) {
    const logName = (log.bowlerName ?? "").trim();
    if (!logName) continue;
    const matched =
      logName.toLowerCase() === cleanNameLower ||
      isSameCricketer(logName, cleanName);
    if (!matched) continue;

    matchedLogsCount += 1;
    const overNo = Math.max(1, Math.round(Number(log.overNumber) || 1));
    const bucket = perOver.get(overNo) ?? {
      legalBalls: 0,
      bowlerRuns: 0,
      wickets: 0,
    };

    if (log.isLegalBall) {
      bucket.legalBalls += 1;
    }
    const batRuns = Math.max(0, Math.round(Number(log.batRuns) || 0));
    const wides = Math.max(0, Math.round(Number(log.wides) || 0));
    const noBalls = Math.max(0, Math.round(Number(log.noBalls) || 0));
    // Byes and leg-byes are explicitly ignored for maiden eligibility.
    bucket.bowlerRuns += batRuns + wides + noBalls;

    if (log.isWicket && log.dismissalType !== "retired_hurt") {
      bucket.wickets += 1;
    }

    perOver.set(overNo, bucket);
  }

  if (matchedLogsCount === 0) {
    return options?.forceFullRecompute
      ? { ...bowlerLine, maidens: 0, wicketMaidens: 0 }
      : {
          ...bowlerLine,
          maidens: existingMaidens,
          wicketMaidens: existingWicketMaidens,
        };
  }

  let maidens = 0;
  let wicketMaidens = 0;
  let loggedCompletedOvers = 0;
  for (const stats of perOver.values()) {
    if (stats.legalBalls >= 6) {
      loggedCompletedOvers += 1;
    }
    const isMaiden = stats.legalBalls === 6 && stats.bowlerRuns === 0;
    const isWicketMaiden = isMaiden && stats.wickets >= 1;
    if (isMaiden) maidens += 1;
    if (isWicketMaiden) wicketMaidens += 1;
  }

  const lineCompletedOvers = Math.floor(
    oversStringToTotalBalls(bowlerLine.overs) / 6
  );
  const hasFullBallLogCoverage = loggedCompletedOvers >= lineCompletedOvers;

  if (options?.forceFullRecompute || hasFullBallLogCoverage) {
    return {
      ...bowlerLine,
      maidens,
      wicketMaidens,
    };
  }

  // Incomplete ball log (e.g., earlier overs entered manually/via Checkpoints):
  // never overwrite existing/manual maidens with 0.
  const nextMaidens =
    maidens > 0 ? Math.max(existingMaidens, maidens) : existingMaidens;
  const nextWicketMaidens =
    wicketMaidens > 0
      ? Math.max(existingWicketMaidens, wicketMaidens)
      : existingWicketMaidens;

  return {
    ...bowlerLine,
    maidens: nextMaidens,
    wicketMaidens: nextWicketMaidens,
  };
}

/** Recompute maidens/wicket-maidens for bowlers present in an innings ball log without overwriting manual rows absent from or uncovered by the log. */
export function recomputeInningsBowlingMaidens(
  bowling: MatchBowlerLine[],
  ballLog?: MatchOverBallLog[],
  options?: { forceFullRecompute?: boolean }
): MatchBowlerLine[] {
  if (!ballLog || ballLog.length === 0) {
    return bowling;
  }
  return bowling.map((bw) => {
    const bwLower = (bw.name ?? "").trim().toLowerCase();
    const hasLogs = ballLog.some((l) => {
      const lName = (l.bowlerName ?? "").trim();
      return (
        lName.toLowerCase() === bwLower || isSameCricketer(lName, bw.name)
      );
    });
    return hasLogs ? recomputeBowlerMaidenStats(bw, ballLog, options) : bw;
  });
}

export function computeInningsRunRate(runs: number, oversStr: string): string {
  const decimalOvers = oversStringToDecimal(oversStr);
  if (decimalOvers <= 0) return "0.00";
  return (runs / decimalOvers).toFixed(2);
}

export function formatOversToDecimal(oversStr: string): number {
  return oversStringToDecimal(oversStr);
}

export function parseFowScoreParts(scoreStr: string): {
  runs: number;
  wicketNumber: number | null;
} {
  const cleaned = (scoreStr ?? "").trim();
  if (!cleaned) return { runs: 0, wicketNumber: null };
  const m = cleaned.match(/^(\d+)\s*[-/]\s*(\d+)/);
  if (m) {
    const p0 = Math.max(0, Number.parseInt(m[1], 10) || 0);
    const p1 = Math.max(0, Number.parseInt(m[2], 10) || 0);
    // Legacy reversed notation (e.g. "1-49" where wicket is 1..10 and runs > 10)
    if (p0 >= 1 && p0 <= 10 && p1 > 10) {
      return { runs: p1, wicketNumber: p0 };
    }
    return {
      runs: p0,
      wicketNumber: p1 >= 1 && p1 <= 10 ? p1 : null,
    };
  }
  const single = cleaned.match(/^(\d+)/);
  if (single) {
    const val = Number.parseInt(single[1], 10);
    return {
      runs: Number.isFinite(val) ? Math.max(0, val) : 0,
      wicketNumber: null,
    };
  }
  return { runs: 0, wicketNumber: null };
}

export function parseScoreRuns(scoreStr: string): number {
  return parseFowScoreParts(scoreStr).runs;
}

export function sortFallOfWicketsEntries(
  entries: MatchFallOfWicketEntry[]
): MatchFallOfWicketEntry[] {
  if (!entries || entries.length <= 1) return [...(entries ?? [])];
  return entries
    .map((entry, idx) => {
      const { runs, wicketNumber } = parseFowScoreParts(entry.score);
      const rawOver = (entry.over ?? "").trim();
      const hasOver = Boolean(rawOver && rawOver !== "-" && rawOver !== "0.0");
      const overBalls = hasOver ? parseOverToBalls(rawOver) : -1;
      return {
        entry: {
          player: (entry.player ?? "").trim(),
          score: (entry.score ?? "").trim(),
          over: rawOver,
        },
        idx,
        runs,
        wicketNumber,
        overBalls,
      };
    })
    .sort((a, b) => {
      // Chronology by valid FOW over first when both have overs
      if (a.overBalls >= 0 && b.overBalls >= 0 && a.overBalls !== b.overBalls) {
        return a.overBalls - b.overBalls;
      }
      // Then strict wicket number (1, 2, 3, 4...)
      const aWkt = a.wicketNumber ?? Number.MAX_SAFE_INTEGER;
      const bWkt = b.wicketNumber ?? Number.MAX_SAFE_INTEGER;
      if (aWkt !== bWkt) {
        return aWkt - bWkt;
      }
      // Then cumulative runs
      if (a.runs !== b.runs) {
        return a.runs - b.runs;
      }
      return a.idx - b.idx;
    })
    .map((item) => item.entry);
}

export function formatPowerplayOversRange(oversStr: string): string {
  const cleaned = (oversStr ?? "").trim();
  if (!cleaned) return "0.1 - 10.0";
  const m = cleaned.match(/^(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)$/);
  if (!m) return cleaned;
  const startRaw = m[1].trim();
  const endRaw = m[2].trim();
  const startFmt =
    startRaw === "0"
      ? "0.1"
      : startRaw.includes(".")
        ? startRaw
        : `${startRaw}.0`;
  const endFmt = endRaw.includes(".") ? endRaw : `${endRaw}.0`;
  return `${startFmt} - ${endFmt}`;
}

export function getMaxInningsOvers(
  format?: CricketFormat | string,
  oversPerInnings?: number
): number {
  const upper = (format ?? "").trim().toUpperCase();
  if (upper === "ODI") return 50;
  if (upper === "T20" || upper === "T20I" || upper === "IPL") return 20;
  if (upper === "TEST") {
    return oversPerInnings && oversPerInnings > 0 ? oversPerInnings : 0;
  }
  return oversPerInnings && oversPerInnings > 0 ? oversPerInnings : 20;
}

export function getFormatProjectionConfig(
  format: CricketFormat | string,
  oversPerInnings?: number
): {
  maxOvers: number;
  stretchRates: number[];
} {
  const upper = (format ?? "").trim().toUpperCase();
  if (upper === "ODI") {
    return { maxOvers: 50, stretchRates: [10, 12] };
  }
  if (upper === "T20" || upper === "T20I" || upper === "IPL") {
    return { maxOvers: 20, stretchRates: [10, 12, 15] };
  }
  if (oversPerInnings && oversPerInnings > 0) {
    return { maxOvers: oversPerInnings, stretchRates: [10, 12] };
  }
  return { maxOvers: 0, stretchRates: [] };
}

export interface ProjectedScoreRow {
  key: string;
  label: string;
  rateLabel: string;
  rate: number;
  projectedScore: number;
  isCrr: boolean;
}

export interface ProjectedScoreLadder {
  crr: number;
  crrFormatted: string;
  nearestWhole: number;
  completedOvers: number;
  completedBalls: number;
  remainingOvers: number;
  remainingBalls: number;
  isComplete: boolean;
  primaryRows: ProjectedScoreRow[];
  stretchRows: ProjectedScoreRow[];
}

export function buildProjectedScoreLadder(params: {
  runs: number;
  oversStr: string;
  maxOvers: number;
  stretchRates?: number[];
}): ProjectedScoreLadder {
  const safeRuns = Math.max(0, Math.round(Number(params.runs) || 0));
  const completedBalls = oversStringToTotalBalls(params.oversStr ?? "0.0");
  const completedOvers = formatOversToDecimal(params.oversStr ?? "0.0");
  const maxBalls = Math.max(0, Math.round((Number(params.maxOvers) || 0) * 6));
  const remainingBalls = Math.max(0, maxBalls - completedBalls);
  const remainingOvers = remainingBalls / 6;

  const crr =
    remainingBalls > 0 && completedOvers > 0 ? safeRuns / completedOvers : 0;
  const nearestWhole = Math.max(1, Math.ceil(crr));

  const primaryRates: Array<{
    key: string;
    label: string;
    rate: number;
    isCrr: boolean;
  }> = [
    { key: "crr", label: "CRR", rate: crr, isCrr: true },
    { key: "w0", label: `${nearestWhole}`, rate: nearestWhole, isCrr: false },
    {
      key: "w1",
      label: `${nearestWhole + 1}`,
      rate: nearestWhole + 1,
      isCrr: false,
    },
    {
      key: "w2",
      label: `${nearestWhole + 2}`,
      rate: nearestWhole + 2,
      isCrr: false,
    },
  ];

  const primaryRows: ProjectedScoreRow[] = primaryRates.map((item) => ({
    key: item.key,
    label: item.label,
    rateLabel: item.rate.toFixed(2),
    rate: item.rate,
    projectedScore: Math.round(safeRuns + remainingOvers * item.rate),
    isCrr: item.isCrr,
  }));

  const uniqueStretch = Array.from(
    new Set(
      (params.stretchRates ?? [])
        .map((r) => Math.round(Number(r) || 0))
        .filter((r) => r > nearestWhole + 2)
    )
  ).sort((a, b) => a - b);

  const stretchRows: ProjectedScoreRow[] = uniqueStretch.map((rate) => ({
    key: `stretch-${rate}`,
    label: `${rate}`,
    rateLabel: `${rate}.00`,
    rate,
    projectedScore: Math.round(safeRuns + remainingOvers * rate),
    isCrr: false,
  }));

  return {
    crr,
    crrFormatted: crr.toFixed(2),
    nearestWhole,
    completedOvers,
    completedBalls,
    remainingOvers,
    remainingBalls,
    isComplete: remainingBalls <= 0,
    primaryRows,
    stretchRows,
  };
}

export interface SecondInningsChaseMetrics {
  target: number;
  runsNeeded: number;
  ballsRemaining: number;
  legalBallsBowled: number;
  maxBalls: number;
  crr: number;
  crrFormatted: string;
  rrr: number | null;
  rrrFormatted: string | null;
  equationText: string;
}

export function computeSecondInningsChaseMetrics(params: {
  innings: MatchInningsSnapshot[];
  inningsIndex: number;
  format?: CricketFormat | string;
  oversPerInnings?: number;
  isMatchCompleted?: boolean;
  targetOverride?: number;
}): SecondInningsChaseMetrics | null {
  if (params.inningsIndex !== 1 || params.isMatchCompleted) {
    return null;
  }
  const inn0 = params.innings[0];
  const inn1 = params.innings[1];
  if (!inn1) return null;

  const target = inn0
    ? Math.max(1, Math.round(inn0.runs || 0) + 1)
    : params.targetOverride && params.targetOverride > 0
      ? Math.round(params.targetOverride)
      : 0;
  if (target <= 0) return null;

  const maxInningsOvers = getMaxInningsOvers(
    params.format,
    params.oversPerInnings
  );
  const maxBalls = maxInningsOvers > 0 ? maxInningsOvers * 6 : 0;
  const legalBallsBowled = oversStringToTotalBalls(inn1.overs);
  const runsNeeded = Math.max(0, target - Math.round(inn1.runs || 0));
  const ballsRemaining =
    maxBalls > 0 ? Math.max(0, maxBalls - legalBallsBowled) : 0;
  const crr =
    legalBallsBowled > 0
      ? (Math.round(inn1.runs || 0) * 6) / legalBallsBowled
      : 0;
  const rrr =
    ballsRemaining > 0 ? (runsNeeded * 6) / ballsRemaining : null;

  return {
    target,
    runsNeeded,
    ballsRemaining,
    legalBallsBowled,
    maxBalls,
    crr,
    crrFormatted: crr.toFixed(2),
    rrr,
    rrrFormatted: rrr !== null ? rrr.toFixed(2) : null,
    equationText: `${runsNeeded} needed off ${ballsRemaining} ball${ballsRemaining === 1 ? "" : "s"}`,
  };
}

export function deriveInningsExtrasTotal(extras?: MatchExtras): number {
  if (!extras) return 0;
  return (
    Math.max(0, Math.round(Number(extras.byes) || 0)) +
    Math.max(0, Math.round(Number(extras.legByes) || 0)) +
    Math.max(0, Math.round(Number(extras.wides) || 0)) +
    Math.max(0, Math.round(Number(extras.noBalls) || 0)) +
    Math.max(0, Math.round(Number(extras.penalty) || 0))
  );
}

function isBatterDismissedForDerived(b: MatchBatterLine): boolean {
  if (b.dismissalType) {
    return b.dismissalType !== "not_out" && b.dismissalType !== "retired_hurt";
  }
  const st = (b.dismissalText ?? b.status ?? "").trim().toLowerCase();
  if (
    !st ||
    st === "not out" ||
    st === "retired hurt" ||
    st === "batting" ||
    st === "dnb"
  ) {
    return false;
  }
  return true;
}

export function deriveFallOfWicketsFromInnings(
  innings: MatchInningsSnapshot,
  fallbackOvers?: string
): MatchFallOfWicketEntry[] {
  const batting = innings.batting ?? [];
  const existingEntries = extractFowEntriesFromInningsList(innings);
  if (batting.length === 0) return existingEntries;

  const extrasTotal =
    typeof innings.extras?.total === "number" && innings.extras.total >= 0
      ? Math.max(
          deriveInningsExtrasTotal(innings.extras),
          Math.round(innings.extras.total)
        )
      : deriveInningsExtrasTotal(innings.extras);

  // Collect existing FOW entries matched by cricketer name (never overwrite valid historical FOW scores/overs)
  const matchedExisting: Array<{
    batter: MatchBatterLine;
    existing: MatchFallOfWicketEntry | null;
  }> = [];
  const usedExistingIndices = new Set<number>();

  for (const b of batting) {
    const name = b.name.trim();
    if (!name || !isBatterDismissedForDerived(b)) continue;
    let foundIdx = existingEntries.findIndex(
      (f, idx) =>
        !usedExistingIndices.has(idx) &&
        f.player.trim().toLowerCase() === name.toLowerCase()
    );
    if (foundIdx < 0) {
      foundIdx = existingEntries.findIndex(
        (f, idx) => !usedExistingIndices.has(idx) && isSameCricketer(f.player, name)
      );
    }
    const existing = foundIdx >= 0 ? existingEntries[foundIdx] : null;
    if (foundIdx >= 0) usedExistingIndices.add(foundIdx);
    matchedExisting.push({ batter: b, existing });
  }

  // If every dismissed batter already has a valid existing entry, sort strictly by over/wicket
  const hasExistingForAll =
    matchedExisting.length > 0 &&
    matchedExisting.every(
      (m) => m.existing && m.existing.score.trim().length > 0
    );

  if (hasExistingForAll) {
    const sorted = sortFallOfWicketsEntries(
      matchedExisting.map((m) => ({
        player: m.batter.name.trim(),
        score: m.existing!.score,
        over:
          m.existing!.over?.trim() ||
          (fallbackOvers ?? "").trim() ||
          (innings.overs ?? "").trim() ||
          "0.0",
      }))
    );
    // Keep cumulative runs aligned while ensuring strict 1, 2, 3, 4... wicket numbering
    let lastRuns = 0;
    return sorted.map((entry, idx) => {
      const parsed = parseFowScoreParts(entry.score);
      const runs = Math.max(lastRuns, parsed.runs);
      lastRuns = runs;
      return {
        player: entry.player,
        score: `${runs}-${idx + 1}`,
        over: entry.over,
      };
    });
  }

  // Mixed / fresh derivation: keep existing sorted entries first, then append newly dismissed batters cleanly
  const sortedExisting = sortFallOfWicketsEntries(
    matchedExisting
      .filter((m) => Boolean(m.existing?.score?.trim()))
      .map((m) => ({
        player: m.batter.name.trim(),
        score: m.existing!.score,
        over:
          m.existing!.over?.trim() ||
          (fallbackOvers ?? "").trim() ||
          (innings.overs ?? "").trim() ||
          "0.0",
      }))
  );

  let lastRuns =
    sortedExisting.length > 0
      ? parseScoreRuns(sortedExisting[sortedExisting.length - 1].score)
      : 0;
  const derived: MatchFallOfWicketEntry[] = sortedExisting.map((entry, idx) => {
    const runs = Math.max(lastRuns, parseScoreRuns(entry.score));
    lastRuns = runs;
    return {
      player: entry.player,
      score: `${runs}-${idx + 1}`,
      over: entry.over,
    };
  });

  const missingBatters = matchedExisting.filter(
    (m) => !m.existing || !m.existing.score.trim()
  );
  if (missingBatters.length > 0) {
    const totalBatRuns = batting.reduce(
      (sum, b) => sum + Math.max(0, Math.round(Number(b.runs) || 0)),
      0
    );
    const totalInnRuns =
      innings.runs > 0
        ? Math.round(innings.runs)
        : totalBatRuns + extrasTotal;
    const defaultOver =
      (fallbackOvers ?? "").trim() || (innings.overs ?? "").trim() || "0.0";

    if (sortedExisting.length === 0) {
      let runningBatSum = 0;
      for (const b of batting) {
        const name = b.name.trim();
        if (!name) continue;
        runningBatSum += Math.max(0, Math.round(Number(b.runs) || 0));
        if (isBatterDismissedForDerived(b)) {
          const wicketNum = derived.length + 1;
          const prev = matchedExisting.find((m) => m.batter === b)?.existing;
          const cumRuns = Math.min(totalInnRuns, runningBatSum + extrasTotal);
          derived.push({
            player: name,
            score: `${cumRuns}-${wicketNum}`,
            over: prev?.over?.trim() || defaultOver,
          });
        }
      }
      return sortFallOfWicketsEntries(derived).map((entry, idx) => ({
        ...entry,
        score: `${parseScoreRuns(entry.score)}-${idx + 1}`,
      }));
    }

    for (const m of missingBatters) {
      const wicketNum = derived.length + 1;
      const nextRuns = Math.max(lastRuns, totalInnRuns);
      lastRuns = nextRuns;
      derived.push({
        player: m.batter.name.trim(),
        score: `${nextRuns}-${wicketNum}`,
        over: m.existing?.over?.trim() || defaultOver,
      });
    }
  }

  return sortFallOfWicketsEntries(derived).map((entry, idx) => ({
    ...entry,
    score: `${parseScoreRuns(entry.score)}-${idx + 1}`,
  }));
}

export function derivePowerplaysFromInnings(
  innings: MatchInningsSnapshot,
  checkpoints?: MatchCheckpoint[]
): MatchPowerplayEntry[] {
  const innIdx = Math.max(0, (innings.inningsNumber || 1) - 1);
  const matchingCps = (checkpoints ?? [])
    .filter((cp) => cp.inningsIndex === innIdx)
    .sort((a, b) => a.over - b.over);

  const cp10 = matchingCps.find((cp) => Math.abs(cp.over - 10) < 0.01);
  const oversDec = oversStringToDecimal(innings.overs ?? "0.0");
  const batSum = (innings.batting ?? []).reduce(
    (sum, b) => sum + Math.max(0, Math.round(Number(b.runs) || 0)),
    0
  );
  const extrasTotal = deriveInningsExtrasTotal(innings.extras);
  const effectiveRuns =
    innings.runs > 0 ? Math.round(innings.runs) : batSum + extrasTotal;

  let mandatoryRuns: number | null = null;
  if (cp10) {
    const parsed = Number.parseInt(cp10.teamScore.split(/[/-]/)[0] ?? "", 10);
    if (Number.isFinite(parsed)) {
      mandatoryRuns = Math.max(0, parsed);
    }
  } else if (oversDec > 0 && oversDec <= 10) {
    mandatoryRuns = Math.max(0, effectiveRuns);
  } else if (oversDec > 10 && effectiveRuns > 0) {
    const existingMandatory = (innings.powerplays ?? []).find((pp) =>
      pp.label.toLowerCase().includes("mandatory")
    );
    const looksStalePlaceholder =
      existingMandatory &&
      existingMandatory.runs <= 10 &&
      effectiveRuns > 40;
    if (existingMandatory && !looksStalePlaceholder && existingMandatory.runs > 0) {
      mandatoryRuns = existingMandatory.runs;
    } else {
      mandatoryRuns = Math.max(0, Math.round((effectiveRuns / oversDec) * 10));
    }
  }

  const otherPowerplays = (innings.powerplays ?? [])
    .filter((pp) => !pp.label.toLowerCase().includes("mandatory"))
    .map((pp) => ({
      ...pp,
      overs: formatPowerplayOversRange(pp.overs),
    }));

  if (mandatoryRuns === null) {
    return otherPowerplays;
  }

  return [
    {
      label: "Mandatory",
      overs: "0.1 - 10.0",
      runs: mandatoryRuns,
    },
    ...otherPowerplays,
  ];
}

export interface DerivePartnershipsOptions {
  preservePerStandExtras?: MatchPartnershipEntry[];
  activePairBeforeWicket?: [string, string];
  activeStrikerName?: string;
  activeNonStrikerName?: string;
  activeStandExtraDelta?: {
    wides?: number;
    noBalls?: number;
    byes?: number;
    legByes?: number;
    penalty?: number;
  };
}

export interface PartnershipIntegrityCheck {
  hasAnomaly: boolean;
  warnings: string[];
}

export function validatePartnershipsIntegrity(
  partnerships: MatchPartnershipEntry[] | undefined,
  innings: MatchInningsSnapshot
): PartnershipIntegrityCheck {
  const list = partnerships ?? [];
  if (list.length === 0) {
    return { hasAnomaly: false, warnings: [] };
  }

  const warnings: string[] = [];
  const batting = innings.batting ?? [];
  const fowList = extractFowEntriesFromInningsList(innings);

  list.forEach((pt, idx) => {
    const batSum =
      (Number(pt.batter1Runs) || 0) + (Number(pt.batter2Runs) || 0);
    const totalRuns = Number(pt.totalRuns) || 0;
    const extras = Number(pt.extrasIncluded) || 0;

    if (
      pt.batter1Runs === 0 &&
      pt.batter1Balls === 0 &&
      pt.batter2Runs === 0 &&
      pt.batter2Balls === 0 &&
      totalRuns - extras >= 20
    ) {
      warnings.push(
        `Stand #${idx + 1} (${pt.batter1Name} & ${pt.batter2Name}) has 0 batter runs/balls but shows ${totalRuns} runs.`
      );
    }

    // Check closed wicket stands where one batter was out on 0 runs / 0 balls
    if (idx < fowList.length) {
      const prevScore = idx > 0 ? parseScoreRuns(fowList[idx - 1].score) : 0;
      const currScore = parseScoreRuns(fowList[idx].score);
      const fowStandDelta = Math.max(0, currScore - prevScore);
      const outBat = batting.find((b) =>
        isSameCricketer(b.name, fowList[idx].player)
      );
      const outIsZeroBallDuck =
        outBat &&
        isBatterDismissedForDerived(outBat) &&
        outBat.runs === 0 &&
        outBat.balls === 0;

      if (
        outIsZeroBallDuck &&
        totalRuns >= 20 &&
        fowStandDelta < 20 &&
        batSum < 20
      ) {
        warnings.push(
          `Stand #${idx + 1} (${pt.batter1Name} & ${pt.batter2Name}) has a 0-ball duck (${outBat.name}) and FOW delta ${fowStandDelta}, yet shows ${totalRuns} runs.`
        );
      } else if (
        outIsZeroBallDuck &&
        currScore === prevScore &&
        totalRuns >= 20
      ) {
        warnings.push(
          `Stand #${idx + 1} (${pt.batter1Name} & ${pt.batter2Name}) occurred with no score advance (${currScore}), yet shows ${totalRuns} runs.`
        );
      }
    }
  });

  return {
    hasAnomaly: warnings.length > 0,
    warnings,
  };
}

function extractFowEntriesFromInningsList(
  innings: MatchInningsSnapshot
): MatchFallOfWicketEntry[] {
  if (innings.fallOfWicketsList && innings.fallOfWicketsList.length > 0) {
    return sortFallOfWicketsEntries(
      innings.fallOfWicketsList
        .filter((f) => f.player?.trim() || f.score?.trim())
        .map((f) => ({
          player: (f.player ?? "").trim(),
          score: (f.score ?? "").trim(),
          over: (f.over ?? "").trim(),
        }))
    );
  }
  const parsed: MatchFallOfWicketEntry[] = [];
  for (const raw of innings.fallOfWickets ?? []) {
    const m = raw.match(/^\s*([^\s(]+)\s*\(([^,)]+),\s*([^)]+)\)/);
    if (m) {
      parsed.push({
        score: m[1].trim(),
        player: m[2].trim(),
        over: m[3].trim(),
      });
    }
  }
  return sortFallOfWicketsEntries(parsed);
}

export function normalizePartnershipEntry(
  pt: MatchPartnershipEntry,
  recomputeTotal = true
): MatchPartnershipEntry {
  const b1R = Math.max(0, Math.round(Number(pt.batter1Runs) || 0));
  const b1B = Math.max(0, Math.round(Number(pt.batter1Balls) || 0));
  const b2R = Math.max(0, Math.round(Number(pt.batter2Runs) || 0));
  const b2B = Math.max(0, Math.round(Number(pt.batter2Balls) || 0));
  const batterRuns = b1R + b2R;
  const wides = Math.max(0, Math.round(Number(pt.wides) || 0));
  const noBalls = Math.max(0, Math.round(Number(pt.noBalls) || 0));
  const byes = Math.max(0, Math.round(Number(pt.byes) || 0));
  const legByes = Math.max(0, Math.round(Number(pt.legByes) || 0));
  const penalty = Math.max(0, Math.round(Number(pt.penalty) || 0));
  const compSum = wides + noBalls + byes + legByes + penalty;
  const rawTotal = Math.max(0, Math.round(Number(pt.totalRuns) || 0));
  const extrasIncluded =
    compSum > 0
      ? compSum
      : typeof pt.extrasIncluded === "number" && pt.extrasIncluded > 0
        ? Math.round(pt.extrasIncluded)
        : !recomputeTotal && rawTotal > batterRuns
          ? rawTotal - batterRuns
          : 0;
  const totalRuns = recomputeTotal
    ? batterRuns + extrasIncluded
    : rawTotal > 0
      ? rawTotal
      : batterRuns + extrasIncluded;

  return {
    batter1Name: pt.batter1Name.trim(),
    batter1Runs: b1R,
    batter1Balls: b1B,
    totalRuns,
    totalBalls: Math.max(0, Math.round(Number(pt.totalBalls) || 0)) || b1B + b2B,
    batter2Name: pt.batter2Name.trim(),
    batter2Runs: b2R,
    batter2Balls: b2B,
    batterRuns,
    wides,
    noBalls,
    byes,
    legByes,
    penalty,
    extrasIncluded,
  };
}

export function derivePartnershipsFromInnings(
  innings: MatchInningsSnapshot,
  extrasOverride?: MatchExtras,
  options?: DerivePartnershipsOptions
): MatchPartnershipEntry[] {
  const batting = (innings.batting ?? []).filter((b) => b.name.trim().length > 0);
  if (batting.length < 2) return [];

  const fowList = extractFowEntriesFromInningsList(innings);
  const fowOrder = new Map<string, number>();
  fowList.forEach((f, idx) => {
    const key = f.player.trim().toLowerCase();
    if (key && !fowOrder.has(key)) {
      fowOrder.set(key, idx);
    }
  });

  const remRuns = batting.map((b) => Math.max(0, Math.round(Number(b.runs) || 0)));
  const remBalls = batting.map((b) =>
    Math.max(0, Math.round(Number(b.balls) || 0))
  );
  const isOutFlags = batting.map((b) => isBatterDismissedForDerived(b));
  const isRetiredHurtFlags = batting.map(
    (b) =>
      b.dismissalType === "retired_hurt" ||
      (b.dismissalText ?? b.status ?? "").trim().toLowerCase().includes("retired hurt")
  );

  const pairKey = (a: string, b: string) =>
    [a.trim().toLowerCase(), b.trim().toLowerCase()].sort().join("|");

  const preservedList =
    options?.preservePerStandExtras ?? innings.partnerships ?? [];
  const usedPreservedIndices = new Set<number>();

  const findPreservedExtrasForStand = (
    standIndex: number,
    name1: string,
    name2: string
  ) => {
    const targetKey = pairKey(name1, name2);
    let matchPrev: MatchPartnershipEntry | undefined;

    if (
      standIndex < preservedList.length &&
      !usedPreservedIndices.has(standIndex) &&
      pairKey(
        preservedList[standIndex].batter1Name,
        preservedList[standIndex].batter2Name
      ) === targetKey
    ) {
      usedPreservedIndices.add(standIndex);
      matchPrev = preservedList[standIndex];
    } else {
      const foundIdx = preservedList.findIndex(
        (p, pi) =>
          !usedPreservedIndices.has(pi) &&
          pairKey(p.batter1Name, p.batter2Name) === targetKey
      );
      if (foundIdx >= 0) {
        usedPreservedIndices.add(foundIdx);
        matchPrev = preservedList[foundIdx];
      }
    }

    const wides = matchPrev
      ? Math.max(0, Math.round(Number(matchPrev.wides) || 0))
      : 0;
    const noBalls = matchPrev
      ? Math.max(0, Math.round(Number(matchPrev.noBalls) || 0))
      : 0;
    const byes = matchPrev
      ? Math.max(0, Math.round(Number(matchPrev.byes) || 0))
      : 0;
    const legByes = matchPrev
      ? Math.max(0, Math.round(Number(matchPrev.legByes) || 0))
      : 0;
    const penalty = matchPrev
      ? Math.max(0, Math.round(Number(matchPrev.penalty) || 0))
      : 0;

    return {
      wides,
      noBalls,
      byes,
      legByes,
      penalty,
      total: wides + noBalls + byes + legByes + penalty,
    };
  };

  const findBatterIndexByName = (name: string): number => {
    const clean = name.trim();
    if (!clean) return -1;
    const exactIdx = batting.findIndex(
      (b) => b.name.trim().toLowerCase() === clean.toLowerCase()
    );
    if (exactIdx >= 0) return exactIdx;
    return batting.findIndex((b) => isSameCricketer(b.name, clean));
  };

  const partnerships: MatchPartnershipEntry[] = [];
  const usedIndices = new Set<number>([0, 1]);
  let i1 = 0;
  let i2 = 1;
  let prevFowScore = 0;
  let prevFowBalls = 0;

  const pickNextIncomingIndex = (preferredName?: string): number => {
    if (preferredName) {
      const prefIdx = findBatterIndexByName(preferredName);
      if (prefIdx >= 0 && !usedIndices.has(prefIdx)) {
        return prefIdx;
      }
    }
    for (let idx = 0; idx < batting.length; idx++) {
      if (!usedIndices.has(idx)) {
        return idx;
      }
    }
    return -1;
  };

  const chooseDismissedSlot = (idxA: number, idxB: number): "A" | "B" | null => {
    const outA = isOutFlags[idxA];
    const outB = isOutFlags[idxB];
    if (!outA && !outB) return null;
    if (outA && !outB) return "A";
    if (!outA && outB) return "B";

    const ordA = fowOrder.get(batting[idxA].name.trim().toLowerCase());
    const ordB = fowOrder.get(batting[idxB].name.trim().toLowerCase());
    if (typeof ordA === "number" && typeof ordB === "number") {
      return ordA <= ordB ? "A" : "B";
    }
    return idxA <= idxB ? "A" : "B";
  };

  // Anchor closed stands strictly by FOW wicket sequence w = 0, 1, 2, ...
  for (let w = 0; w < fowList.length; w++) {
    const fow = fowList[w];
    const standIdx = partnerships.length;

    // Handle any retired-hurt batter at the crease before this wicket if a replacement entered
    if (
      isRetiredHurtFlags[i1] &&
      !isSameCricketer(batting[i1].name, fow.player) &&
      usedIndices.size < batting.length
    ) {
      const repIdx = pickNextIncomingIndex(fow.player);
      if (repIdx >= 0) {
        usedIndices.add(repIdx);
        i1 = repIdx;
      }
    } else if (
      isRetiredHurtFlags[i2] &&
      !isSameCricketer(batting[i2].name, fow.player) &&
      usedIndices.size < batting.length
    ) {
      const repIdx = pickNextIncomingIndex(fow.player);
      if (repIdx >= 0) {
        usedIndices.add(repIdx);
        i2 = repIdx;
      }
    }

    let outSlot: "A" | "B" | null = null;
    if (isSameCricketer(batting[i1].name, fow.player)) {
      outSlot = "A";
    } else if (isSameCricketer(batting[i2].name, fow.player)) {
      outSlot = "B";
    } else {
      const fowIdx = findBatterIndexByName(fow.player);
      if (fowIdx >= 0 && isOutFlags[fowIdx]) {
        // Reconcile crease if batting rows were reordered
        usedIndices.add(fowIdx);
        if (isOutFlags[i1] && !isOutFlags[i2]) {
          i1 = fowIdx;
          outSlot = "A";
        } else {
          i2 = fowIdx;
          outSlot = "B";
        }
      } else {
        outSlot = chooseDismissedSlot(i1, i2);
      }
    }

    if (!outSlot) break;

    const outIdx = outSlot === "A" ? i1 : i2;
    const stayIdx = outSlot === "A" ? i2 : i1;
    const outRuns = remRuns[outIdx];
    const outBalls = remBalls[outIdx];

    const fowScore = parseScoreRuns(fow.score);
    const standTeamRuns = Math.max(0, fowScore - prevFowScore);
    prevFowScore = Math.max(prevFowScore, fowScore);

    const fowBalls = oversStringToTotalBalls(fow.over);
    const hasValidFowOver = Boolean(fow.over?.trim()) && fowBalls >= prevFowBalls;
    const intervalBalls = hasValidFowOver ? fowBalls - prevFowBalls : -1;
    if (hasValidFowOver) {
      prevFowBalls = Math.max(prevFowBalls, fowBalls);
    }

    const prevStandExtRaw = findPreservedExtrasForStand(
      standIdx,
      batting[i1].name,
      batting[i2].name
    );

    const prevStandExt =
      standTeamRuns === 0
        ? { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0, total: 0 }
        : prevStandExtRaw.total > standTeamRuns
          ? { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0, total: 0 }
          : prevStandExtRaw;

    const liveDeltaMatchesThisStand =
      Boolean(options?.activeStandExtraDelta) &&
      Boolean(options?.activePairBeforeWicket) &&
      pairKey(batting[i1].name, batting[i2].name) ===
        pairKey(
          options!.activePairBeforeWicket![0],
          options!.activePairBeforeWicket![1]
        ) &&
      w === fowList.length - 1;

    const liveDeltaTotal = liveDeltaMatchesThisStand
      ? Math.max(0, options!.activeStandExtraDelta!.wides ?? 0) +
        Math.max(0, options!.activeStandExtraDelta!.noBalls ?? 0) +
        Math.max(0, options!.activeStandExtraDelta!.byes ?? 0) +
        Math.max(0, options!.activeStandExtraDelta!.legByes ?? 0) +
        Math.max(0, options!.activeStandExtraDelta!.penalty ?? 0)
      : 0;

    const standExtrasKnown = prevStandExt.total + liveDeltaTotal;
    const targetBatterRunsInStand = Math.max(0, standTeamRuns - standExtrasKnown);
    const stayRuns = Math.min(
      remRuns[stayIdx],
      Math.max(0, targetBatterRunsInStand - outRuns)
    );

    let stayBalls = 0;
    if (standTeamRuns === 0 && outRuns === 0 && intervalBalls >= 0) {
      stayBalls = Math.min(remBalls[stayIdx], Math.max(0, intervalBalls - outBalls));
    } else if (intervalBalls >= outBalls && intervalBalls >= 0) {
      stayBalls = Math.min(remBalls[stayIdx], Math.max(0, intervalBalls - outBalls));
    } else if (remRuns[stayIdx] > 0) {
      const runShare = stayRuns / remRuns[stayIdx];
      stayBalls = Math.min(
        remBalls[stayIdx],
        Math.round(remBalls[stayIdx] * runShare)
      );
    }

    remRuns[outIdx] = 0;
    remBalls[outIdx] = 0;
    remRuns[stayIdx] = Math.max(0, remRuns[stayIdx] - stayRuns);
    remBalls[stayIdx] = Math.max(0, remBalls[stayIdx] - stayBalls);

    const b1Runs = outSlot === "A" ? outRuns : stayRuns;
    const b1Balls = outSlot === "A" ? outBalls : stayBalls;
    const b2Runs = outSlot === "B" ? outRuns : stayRuns;
    const b2Balls = outSlot === "B" ? outBalls : stayBalls;

    partnerships.push({
      batter1Name: batting[i1].name.trim(),
      batter1Runs: b1Runs,
      batter1Balls: b1Balls,
      totalRuns: b1Runs + b2Runs + prevStandExt.total,
      totalBalls: b1Balls + b2Balls,
      batter2Name: batting[i2].name.trim(),
      batter2Runs: b2Runs,
      batter2Balls: b2Balls,
      batterRuns: b1Runs + b2Runs,
      wides: prevStandExt.wides,
      noBalls: prevStandExt.noBalls,
      byes: prevStandExt.byes,
      legByes: prevStandExt.legByes,
      penalty: prevStandExt.penalty,
      extrasIncluded: prevStandExt.total,
    });

    const nextFowPlayer = fowList[w + 1]?.player;
    const nextBatterIdx = pickNextIncomingIndex(nextFowPlayer);
    if (nextBatterIdx < 0) {
      // No incoming batter recorded yet after this wicket
      if (outSlot === "A") {
        i1 = -1;
      } else {
        i2 = -1;
      }
      break;
    }

    usedIndices.add(nextBatterIdx);
    if (outSlot === "A") {
      i1 = nextBatterIdx;
    } else {
      i2 = nextBatterIdx;
    }
  }

  // Fallback for any dismissed batters when FOW entries were absent/incomplete
  while (i1 >= 0 && i2 >= 0) {
    const outSlot = chooseDismissedSlot(i1, i2);
    if (!outSlot) break;

    const outIdx = outSlot === "A" ? i1 : i2;
    const stayIdx = outSlot === "A" ? i2 : i1;
    const outRuns = remRuns[outIdx];
    const outBalls = remBalls[outIdx];

    const stayIsDismissedLater = isOutFlags[stayIdx];
    const nextIncoming = pickNextIncomingIndex();
    let stayRuns = 0;
    let stayBalls = 0;

    if (!stayIsDismissedLater && nextIncoming < 0) {
      stayRuns = remRuns[stayIdx];
      stayBalls = remBalls[stayIdx];
    } else {
      const ratio = remRuns[stayIdx] > 0 ? 0.5 : 0;
      stayRuns = Math.min(
        remRuns[stayIdx],
        Math.round(remRuns[stayIdx] * ratio)
      );
      if (remRuns[stayIdx] > 0) {
        stayBalls = Math.min(
          remBalls[stayIdx],
          Math.round(remBalls[stayIdx] * (stayRuns / remRuns[stayIdx]))
        );
      }
    }

    remRuns[outIdx] = 0;
    remBalls[outIdx] = 0;
    remRuns[stayIdx] = Math.max(0, remRuns[stayIdx] - stayRuns);
    remBalls[stayIdx] = Math.max(0, remBalls[stayIdx] - stayBalls);

    const b1Runs = outSlot === "A" ? outRuns : stayRuns;
    const b1Balls = outSlot === "A" ? outBalls : stayBalls;
    const b2Runs = outSlot === "B" ? outRuns : stayRuns;
    const b2Balls = outSlot === "B" ? outBalls : stayBalls;
    const prevExt = findPreservedExtrasForStand(
      partnerships.length,
      batting[i1].name,
      batting[i2].name
    );

    partnerships.push({
      batter1Name: batting[i1].name.trim(),
      batter1Runs: b1Runs,
      batter1Balls: b1Balls,
      totalRuns: b1Runs + b2Runs + prevExt.total,
      totalBalls: b1Balls + b2Balls,
      batter2Name: batting[i2].name.trim(),
      batter2Runs: b2Runs,
      batter2Balls: b2Balls,
      batterRuns: b1Runs + b2Runs,
      wides: prevExt.wides,
      noBalls: prevExt.noBalls,
      byes: prevExt.byes,
      legByes: prevExt.legByes,
      penalty: prevExt.penalty,
      extrasIncluded: prevExt.total,
    });

    if (nextIncoming < 0) {
      if (outSlot === "A") {
        i1 = -1;
      } else {
        i2 = -1;
      }
      break;
    }
    usedIndices.add(nextIncoming);
    if (outSlot === "A") {
      i1 = nextIncoming;
    } else {
      i2 = nextIncoming;
    }
  }

  // Final unbroken active partnership (verify against current striker / nonStriker when supplied)
  let act1 = i1;
  let act2 = i2;
  if (options?.activeStrikerName && options?.activeNonStrikerName) {
    const sIdx = findBatterIndexByName(options.activeStrikerName);
    const nsIdx = findBatterIndexByName(options.activeNonStrikerName);
    if (
      sIdx >= 0 &&
      nsIdx >= 0 &&
      sIdx !== nsIdx &&
      !isOutFlags[sIdx] &&
      !isOutFlags[nsIdx]
    ) {
      act1 = sIdx;
      act2 = nsIdx;
    }
  }

  let hasActiveUnbrokenStand = false;
  if (
    act1 >= 0 &&
    act2 >= 0 &&
    act1 !== act2 &&
    !isOutFlags[act1] &&
    !isOutFlags[act2]
  ) {
    const b1R = remRuns[act1];
    const b1B = remBalls[act1];
    const b2R = remRuns[act2];
    const b2B = remBalls[act2];
    const prevExt = findPreservedExtrasForStand(
      partnerships.length,
      batting[act1].name,
      batting[act2].name
    );
    hasActiveUnbrokenStand = true;
    partnerships.push({
      batter1Name: batting[act1].name.trim(),
      batter1Runs: b1R,
      batter1Balls: b1B,
      totalRuns: b1R + b2R + prevExt.total,
      totalBalls: b1B + b2B,
      batter2Name: batting[act2].name.trim(),
      batter2Runs: b2R,
      batter2Balls: b2B,
      batterRuns: b1R + b2R,
      wides: prevExt.wides,
      noBalls: prevExt.noBalls,
      byes: prevExt.byes,
      legByes: prevExt.legByes,
      penalty: prevExt.penalty,
      extrasIncluded: prevExt.total,
    });
  }

  if (partnerships.length === 0) return partnerships;

  // Apply live ball extra delta onto the stand active during this ball
  const delta = options?.activeStandExtraDelta;
  if (delta) {
    const targetKey = options?.activePairBeforeWicket
      ? pairKey(
          options.activePairBeforeWicket[0],
          options.activePairBeforeWicket[1]
        )
      : "";
    let targetStand: MatchPartnershipEntry | undefined;
    if (targetKey) {
      // Search backwards so we attach to the most recent matching stand
      for (let pi = partnerships.length - 1; pi >= 0; pi--) {
        if (
          pairKey(
            partnerships[pi].batter1Name,
            partnerships[pi].batter2Name
          ) === targetKey
        ) {
          targetStand = partnerships[pi];
          break;
        }
      }
    }
    if (!targetStand) {
      targetStand = partnerships[partnerships.length - 1];
    }

    targetStand.wides =
      (targetStand.wides ?? 0) + Math.max(0, delta.wides ?? 0);
    targetStand.noBalls =
      (targetStand.noBalls ?? 0) + Math.max(0, delta.noBalls ?? 0);
    targetStand.byes =
      (targetStand.byes ?? 0) + Math.max(0, delta.byes ?? 0);
    targetStand.legByes =
      (targetStand.legByes ?? 0) + Math.max(0, delta.legByes ?? 0);
    targetStand.penalty =
      (targetStand.penalty ?? 0) + Math.max(0, delta.penalty ?? 0);
  }

  // Attribute any unallocated innings-level extras delta cleanly to the active/latest stand
  const effectiveExtras = extrasOverride ?? innings.extras;
  const innW = Math.max(0, Math.round(Number(effectiveExtras?.wides) || 0));
  const innNb = Math.max(0, Math.round(Number(effectiveExtras?.noBalls) || 0));
  const innB = Math.max(0, Math.round(Number(effectiveExtras?.byes) || 0));
  const innLb = Math.max(0, Math.round(Number(effectiveExtras?.legByes) || 0));
  const innPen = Math.max(0, Math.round(Number(effectiveExtras?.penalty) || 0));

  const sumW = partnerships.reduce((s, p) => s + (p.wides ?? 0), 0);
  const sumNb = partnerships.reduce((s, p) => s + (p.noBalls ?? 0), 0);
  const sumB = partnerships.reduce((s, p) => s + (p.byes ?? 0), 0);
  const sumLb = partnerships.reduce((s, p) => s + (p.legByes ?? 0), 0);
  const sumPen = partnerships.reduce((s, p) => s + (p.penalty ?? 0), 0);

  const latestStand = partnerships[partnerships.length - 1];
  // Only allocate unattributed extras onto the active unbroken stand (or when no active stand exists yet, latest stand)
  if (hasActiveUnbrokenStand || partnerships.length === 1) {
    if (innW > sumW) latestStand.wides = (latestStand.wides ?? 0) + (innW - sumW);
    if (innNb > sumNb)
      latestStand.noBalls = (latestStand.noBalls ?? 0) + (innNb - sumNb);
    if (innB > sumB) latestStand.byes = (latestStand.byes ?? 0) + (innB - sumB);
    if (innLb > sumLb)
      latestStand.legByes = (latestStand.legByes ?? 0) + (innLb - sumLb);
    if (innPen > sumPen)
      latestStand.penalty = (latestStand.penalty ?? 0) + (innPen - sumPen);
  }

  const compGrandTotal = partnerships.reduce(
    (s, p) =>
      s +
      (p.wides ?? 0) +
      (p.noBalls ?? 0) +
      (p.byes ?? 0) +
      (p.legByes ?? 0) +
      (p.penalty ?? 0),
    0
  );
  const rawExtrasTotal = Math.max(
    0,
    Math.round(Number(effectiveExtras?.total) || 0)
  );
  const uncategorizedDelta =
    hasActiveUnbrokenStand || partnerships.length === 1
      ? Math.max(0, rawExtrasTotal - compGrandTotal)
      : 0;

  const finalPartnerships = partnerships.map((pt, idx) => {
    const compSum =
      (pt.wides ?? 0) +
      (pt.noBalls ?? 0) +
      (pt.byes ?? 0) +
      (pt.legByes ?? 0) +
      (pt.penalty ?? 0);
    const extraAdd = idx === partnerships.length - 1 ? uncategorizedDelta : 0;
    const extrasIncluded = compSum + extraAdd;
    const batterRuns = pt.batter1Runs + pt.batter2Runs;
    return {
      ...pt,
      batterRuns,
      extrasIncluded,
      totalRuns: batterRuns + extrasIncluded,
    };
  });

  if (process.env.NODE_ENV !== "production") {
    const integrity = validatePartnershipsIntegrity(finalPartnerships, innings);
    if (integrity.hasAnomaly) {
      console.warn(
        "[PartnershipIntegrity]",
        integrity.warnings.join(" | ")
      );
    }
  }

  return finalPartnerships;
}

export function formatIstDisplayFromIso(isoInput: string): {
  startTimeIso: string;
  startTimeMs: number;
  startTimeDisplayIst: string;
} {
  const trimmed = isoInput.trim();
  const normalizedIso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(
    trimmed
  )
    ? `${trimmed}${trimmed.length === 16 ? ":00" : ""}+05:30`
    : trimmed;

  const parsedMs = Date.parse(normalizedIso);
  if (Number.isNaN(parsedMs)) {
    return {
      startTimeIso: trimmed,
      startTimeMs: 0,
      startTimeDisplayIst: trimmed || "TBD (IST)",
    };
  }

  const formatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(parsedMs));

  return {
    startTimeIso: normalizedIso,
    startTimeMs: parsedMs,
    startTimeDisplayIst: `${formatted} IST`,
  };
}

function sq(
  prefix: string,
  idx: number,
  name: string,
  role: string,
  opts?: { isCaptain?: boolean; isViceCaptain?: boolean; isWicketkeeper?: boolean }
): MatchSquadMember {
  return {
    id: `${prefix}-${idx + 1}`,
    name,
    role,
    isCaptain: Boolean(opts?.isCaptain),
    isViceCaptain: Boolean(opts?.isViceCaptain),
    isWicketkeeper: Boolean(opts?.isWicketkeeper),
    isPlayingXI: false,
  };
}

export const INDIA_ODI_SQUAD_TEMPLATE: MatchSquadMember[] = [
  sq("ind-odi", 0, "Shubman Gill", "Batter", { isCaptain: true }),
  sq("ind-odi", 1, "KL Rahul", "Wicketkeeper", {
    isViceCaptain: true,
    isWicketkeeper: true,
  }),
  sq("ind-odi", 2, "Rohit Sharma", "Batter"),
  sq("ind-odi", 3, "Virat Kohli", "Batter"),
  sq("ind-odi", 4, "Shreyas Iyer", "Batter"),
  sq("ind-odi", 5, "Ishan Kishan", "Wicketkeeper", { isWicketkeeper: true }),
  sq("ind-odi", 6, "Ruturaj Gaikwad", "Batter"),
  sq("ind-odi", 7, "Washington Sundar", "All-Rounder"),
  sq("ind-odi", 8, "Ravindra Jadeja", "All-Rounder"),
  sq("ind-odi", 9, "Nitish Kumar Reddy", "All-Rounder"),
  sq("ind-odi", 10, "Kuldeep Yadav", "Bowler"),
  sq("ind-odi", 11, "Jasprit Bumrah", "Bowler"),
  sq("ind-odi", 12, "Arshdeep Singh", "Bowler"),
  sq("ind-odi", 13, "Gurnoor Brar", "Bowler"),
  sq("ind-odi", 14, "Mohammed Siraj", "Bowler"),
];

export const INDIA_T20I_SQUAD_TEMPLATE: MatchSquadMember[] = [
  sq("ind-t20i", 0, "Shreyas Iyer", "Batter", { isCaptain: true }),
  sq("ind-t20i", 1, "Tilak Varma", "Batter", { isViceCaptain: true }),
  sq("ind-t20i", 2, "Abhishek Sharma", "All-Rounder"),
  sq("ind-t20i", 3, "Vaibhav Sooryavanshi", "Batter"),
  sq("ind-t20i", 4, "Axar Patel", "All-Rounder"),
  sq("ind-t20i", 5, "Shahbaz Ahmed", "All-Rounder"),
  sq("ind-t20i", 6, "Naman Dhir", "All-Rounder"),
  sq("ind-t20i", 7, "Shivam Dube", "All-Rounder"),
  sq("ind-t20i", 8, "Ishan Kishan", "Wicketkeeper", { isWicketkeeper: true }),
  sq("ind-t20i", 9, "Prabhsimran Singh", "Wicketkeeper", {
    isWicketkeeper: true,
  }),
  sq("ind-t20i", 10, "Varun Chakaravarthy", "Bowler"),
  sq("ind-t20i", 11, "Arshdeep Singh", "Bowler"),
  sq("ind-t20i", 12, "Prince Yadav", "Bowler"),
  sq("ind-t20i", 13, "Mohammed Siraj", "Bowler"),
  sq("ind-t20i", 14, "Gurnoor Brar", "Bowler"),
];

export const SL_ODI_SQUAD_2026: MatchSquadMember[] = [
  sq("sl-odi", 0, "Kusal Mendis", "Wicketkeeper", {
    isCaptain: true,
    isWicketkeeper: true,
  }),
  sq("sl-odi", 1, "Pathum Nissanka", "Batter"),
  sq("sl-odi", 2, "Avishka Fernando", "Batter"),
  sq("sl-odi", 3, "Pavan Rathnayake", "Batter"),
  sq("sl-odi", 4, "Kamindu Mendis", "All-Rounder"),
  sq("sl-odi", 5, "Janith Liyanage", "All-Rounder"),
  sq("sl-odi", 6, "Sonal Dinusha", "All-Rounder"),
  sq("sl-odi", 7, "Dasun Shanaka", "All-Rounder"),
  sq("sl-odi", 8, "Wanindu Hasaranga", "All-Rounder"),
  sq("sl-odi", 9, "Dunith Wellalage", "All-Rounder"),
  sq("sl-odi", 10, "Maheesh Theekshana", "Bowler"),
  sq("sl-odi", 11, "Dushmantha Chameera", "Bowler"),
  sq("sl-odi", 12, "Asitha Fernando", "Bowler"),
  sq("sl-odi", 13, "Dilshan Madushanka", "Bowler"),
  sq("sl-odi", 14, "Eshan Malinga", "Bowler"),
];

export const SL_T20I_SQUAD_2026: MatchSquadMember[] = [
  sq("sl-t20i", 0, "Kusal Mendis", "Wicketkeeper", {
    isCaptain: true,
    isWicketkeeper: true,
  }),
  sq("sl-t20i", 1, "Pathum Nissanka", "Batter"),
  sq("sl-t20i", 2, "Lahiru Udara", "Wicketkeeper", { isWicketkeeper: true }),
  sq("sl-t20i", 3, "Sineth Jayawardena", "Batter"),
  sq("sl-t20i", 4, "Kamindu Mendis", "All-Rounder"),
  sq("sl-t20i", 5, "Chamindu Wickramasinghe", "All-Rounder"),
  sq("sl-t20i", 6, "Dasun Shanaka", "All-Rounder"),
  sq("sl-t20i", 7, "Janith Liyanage", "All-Rounder"),
  sq("sl-t20i", 8, "Vijayakanth Viyaskanth", "Bowler"),
  sq("sl-t20i", 9, "Tharindu Rathnayake", "Bowler"),
  sq("sl-t20i", 10, "Maheesh Theekshana", "Bowler"),
  sq("sl-t20i", 11, "Dushmantha Chameera", "Bowler"),
  sq("sl-t20i", 12, "Binura Fernando", "Bowler"),
  sq("sl-t20i", 13, "Nuwan Thushara", "Bowler"),
  sq("sl-t20i", 14, "Eshan Malinga", "Bowler"),
];

export const IND_W_ODI_SQUAD: MatchSquadMember[] = [
  sq("ind-w-odi", 0, "Harmanpreet Kaur", "All-Rounder", { isCaptain: true }),
  sq("ind-w-odi", 1, "Smriti Mandhana", "Batter", { isViceCaptain: true }),
  sq("ind-w-odi", 2, "Pratika Rawal", "Batter"),
  sq("ind-w-odi", 3, "Shafali Verma", "Batter"),
  sq("ind-w-odi", 4, "Jemimah Rodrigues", "Batter"),
  sq("ind-w-odi", 5, "Richa Ghosh", "Wicketkeeper", { isWicketkeeper: true }),
  sq("ind-w-odi", 6, "Deepti Sharma", "All-Rounder"),
  sq("ind-w-odi", 7, "Sayali Satghare", "All-Rounder"),
  sq("ind-w-odi", 8, "Kranti Gaud", "Bowler"),
  sq("ind-w-odi", 9, "Prema Rawat", "Bowler"),
  sq("ind-w-odi", 10, "Renuka Singh Thakur", "Bowler"),
  sq("ind-w-odi", 11, "Jintimani Kalita", "All-Rounder"),
  sq("ind-w-odi", 12, "Arundhati Reddy", "All-Rounder"),
  sq("ind-w-odi", 13, "Sneh Rana", "All-Rounder"),
  sq("ind-w-odi", 14, "Yastika Bhatia", "Wicketkeeper", { isWicketkeeper: true }),
  sq("ind-w-odi", 15, "Radha Yadav", "Bowler"),
];

export const IND_W_T20I_SQUAD: MatchSquadMember[] = [
  sq("ind-w-t20i", 0, "Harmanpreet Kaur", "All-Rounder", { isCaptain: true }),
  sq("ind-w-t20i", 1, "Smriti Mandhana", "Batter", { isViceCaptain: true }),
  sq("ind-w-t20i", 2, "Shafali Verma", "Batter"),
  sq("ind-w-t20i", 3, "Jemimah Rodrigues", "Batter"),
  sq("ind-w-t20i", 4, "Richa Ghosh", "Wicketkeeper", { isWicketkeeper: true }),
  sq("ind-w-t20i", 5, "Deepti Sharma", "All-Rounder"),
  sq("ind-w-t20i", 6, "Sayali Satghare", "All-Rounder"),
  sq("ind-w-t20i", 7, "Renuka Singh Thakur", "Bowler"),
  sq("ind-w-t20i", 8, "Arundhati Reddy", "All-Rounder"),
  sq("ind-w-t20i", 9, "Sneh Rana", "All-Rounder"),
  sq("ind-w-t20i", 10, "Yastika Bhatia", "Wicketkeeper", { isWicketkeeper: true }),
  sq("ind-w-t20i", 11, "Radha Yadav", "Bowler"),
  sq("ind-w-t20i", 12, "Kranti Gaud", "Bowler"),
  sq("ind-w-t20i", 13, "Prema Rawat", "Bowler"),
  sq("ind-w-t20i", 14, "Jintimani Kalita", "All-Rounder"),
];

export const SA_W_ODI_SQUAD: MatchSquadMember[] = [
  sq("sa-w-odi", 0, "Laura Wolvaardt", "Batter", { isCaptain: true }),
  sq("sa-w-odi", 1, "Tazmin Brits", "Batter"),
  sq("sa-w-odi", 2, "Anneke Bosch", "All-Rounder"),
  sq("sa-w-odi", 3, "Sune Luus", "All-Rounder"),
  sq("sa-w-odi", 4, "Marizanne Kapp", "All-Rounder"),
  sq("sa-w-odi", 5, "Sinalo Jafta", "Wicketkeeper", { isWicketkeeper: true }),
  sq("sa-w-odi", 6, "Yasmeen Khan", "Wicketkeeper", { isWicketkeeper: true }),
  sq("sa-w-odi", 7, "Annerie Dercksen", "All-Rounder"),
  sq("sa-w-odi", 8, "Nadine de Klerk", "All-Rounder"),
  sq("sa-w-odi", 9, "Wyngaard", "Bowler"),
  sq("sa-w-odi", 10, "Ayabonga Khaka", "Bowler"),
  sq("sa-w-odi", 11, "Nonkululeko Mlaba", "Bowler"),
  sq("sa-w-odi", 12, "Chloe Tryon", "All-Rounder"),
  sq("sa-w-odi", 13, "Masabata Klaas", "Bowler"),
  sq("sa-w-odi", 14, "Tumi Sekhukhune", "Bowler"),
  sq("sa-w-odi", 15, "Mieke de Ridder", "Wicketkeeper", { isWicketkeeper: true }),
];

// Backward-compatible aliases
export const IND_W_SA_SQUAD_2026: MatchSquadMember[] = IND_W_ODI_SQUAD;
export const SA_W_SQUAD_2026: MatchSquadMember[] = SA_W_ODI_SQUAD;

const ZIM_IND_2027_IND_BASE: MatchSquadMember[] = [
  sq("zim27-ind", 0, "Shreyas Iyer", "Batter", { isCaptain: true }),
  sq("zim27-ind", 1, "Ishan Kishan", "Wicketkeeper", {
    isViceCaptain: true,
    isWicketkeeper: true,
  }),
  sq("zim27-ind", 2, "Virat Kohli", "Batter"),
  sq("zim27-ind", 3, "Rohit Sharma", "Batter"),
  sq("zim27-ind", 4, "Ruturaj Gaikwad", "Batter"),
  sq("zim27-ind", 5, "Tilak Varma", "Batter"),
  sq("zim27-ind", 6, "Naman Dhir", "Batter"),
  sq("zim27-ind", 7, "Kumar Kushagra", "Wicketkeeper", { isWicketkeeper: true }),
  sq("zim27-ind", 8, "Axar Patel", "All-Rounder"),
  sq("zim27-ind", 9, "Nitish Kumar Reddy", "All-Rounder"),
  sq("zim27-ind", 10, "Prasidh Krishna", "Bowler"),
  sq("zim27-ind", 11, "Arshdeep Singh", "Bowler"),
  sq("zim27-ind", 12, "Mohammed Siraj", "Bowler"),
  sq("zim27-ind", 13, "Kuldeep Yadav", "Bowler"),
  sq("zim27-ind", 14, "Gurnoor Brar", "Bowler"),
];

const ZIM_IND_2027_IND_ODI3: MatchSquadMember[] = [
  ...ZIM_IND_2027_IND_BASE.filter(
    (p) => p.name !== "Kuldeep Yadav" && p.name !== "Mohammed Siraj"
  ),
  sq("zim27-ind3", 12, "Harsh Dubey", "All-Rounder"),
  sq("zim27-ind3", 13, "Anshul Kamboj", "Bowler"),
];

const ZIM_IND_2027_ZIM_ODI: MatchSquadMember[] = [
  sq("zim27-zim", 0, "Sikandar Raza", "All-Rounder", { isCaptain: true }),
  sq("zim27-zim", 1, "Tadiwanashe Marumani", "Wicketkeeper", {
    isWicketkeeper: true,
  }),
  sq("zim27-zim", 2, "Tafadzwa Tsiga", "Wicketkeeper", { isWicketkeeper: true }),
  sq("zim27-zim", 3, "Brian Bennett", "All-Rounder"),
  sq("zim27-zim", 4, "Ryan Burl", "All-Rounder"),
  sq("zim27-zim", 5, "Ben Curran", "Batter"),
  sq("zim27-zim", 6, "Brad Evans", "Bowler"),
  sq("zim27-zim", 7, "Innocent Kaia", "Batter"),
  sq("zim27-zim", 8, "Wessly Madhevere", "All-Rounder"),
  sq("zim27-zim", 9, "Wellington Masakadza", "Bowler"),
  sq("zim27-zim", 10, "Ernest Masuku", "Bowler"),
  sq("zim27-zim", 11, "Blessing Muzarabani", "Bowler"),
  sq("zim27-zim", 12, "Antum Naqvi", "All-Rounder"),
  sq("zim27-zim", 13, "Newman Nyamhuri", "Bowler"),
  sq("zim27-zim", 14, "Brendan Taylor", "Batter"),
];

export const ZIM_IN_IND_2027_ODI_SQUADS = {
  indiaOdi1And2: ZIM_IND_2027_IND_BASE,
  indiaOdi3: ZIM_IND_2027_IND_ODI3,
  zimbabweOdi: ZIM_IND_2027_ZIM_ODI,
  odi3ReplacementNote:
    "Harsh Dubey and Anshul Kamboj replace Kuldeep Yadav and Mohammed Siraj (BGT preparatory camp at BCCI Centre of Excellence, Bengaluru).",
};

function bat(
  id: string,
  name: string,
  status: string,
  runs: number,
  balls: number,
  fours = 0,
  sixes = 0
): MatchBatterLine {
  return { id, name, status, runs, balls, fours, sixes };
}

function bowl(
  id: string,
  name: string,
  overs: string,
  runs: number,
  wickets: number,
  maidens = 0,
  noBalls = 0,
  wides = 0
): MatchBowlerLine {
  return { id, name, overs, maidens, runs, wickets, noBalls, wides };
}

export function resolveTeamXINames(
  match: CricketMatchDoc,
  side: "A" | "B"
): string[] {
  const pool =
    side === "A"
      ? match.teamASquadPool && match.teamASquadPool.length > 0
        ? match.teamASquadPool
        : match.teamASquad
      : match.teamBSquadPool && match.teamBSquadPool.length > 0
        ? match.teamBSquadPool
        : match.teamBSquad;
  const xiRaw = side === "A" ? match.playingXIA : match.playingXIB;

  if (xiRaw && xiRaw.length > 0) {
    const byId = new Map(pool.map((p) => [p.id, p.name]));
    return xiRaw
      .map((val) => byId.get(val) ?? val)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  return pool
    .filter((p) => p.isPlayingXI)
    .map((p) => p.name.trim())
    .filter(Boolean);
}

export interface PlayingXIChanges {
  inA: string[];
  outA: string[];
  inB: string[];
  outB: string[];
  hasPreviousMatch: boolean;
}

export function computePlayingXIChanges(
  currentMatch: CricketMatchDoc,
  previousMatchInSeries: CricketMatchDoc | null | undefined
): PlayingXIChanges {
  if (!previousMatchInSeries) {
    return {
      inA: [],
      outA: [],
      inB: [],
      outB: [],
      hasPreviousMatch: false,
    };
  }

  const diffSide = (side: "A" | "B") => {
    const currNames = resolveTeamXINames(currentMatch, side);
    const prevNames = resolveTeamXINames(previousMatchInSeries, side);
    if (currNames.length === 0 || prevNames.length === 0) {
      return { inList: [] as string[], outList: [] as string[] };
    }
    const currSet = new Set(currNames.map((n) => n.toLowerCase()));
    const prevSet = new Set(prevNames.map((n) => n.toLowerCase()));
    return {
      inList: currNames.filter((n) => !prevSet.has(n.toLowerCase())),
      outList: prevNames.filter((n) => !currSet.has(n.toLowerCase())),
    };
  };

  const diffA = diffSide("A");
  const diffB = diffSide("B");

  return {
    inA: diffA.inList,
    outA: diffA.outList,
    inB: diffB.inList,
    outB: diffB.outList,
    hasPreviousMatch: true,
  };
}

function makeSeedMatch(params: {
  id: string;
  seriesName: string;
  seriesSlug: string;
  gender: CricketGender;
  matchTitle: string;
  format: CricketFormat;
  teamACode: string;
  teamAName: string;
  teamBCode: string;
  teamBName: string;
  venue: string;
  startTimeIsoInput: string;
  status: CricketMatchStatus;
  isIndiaMatch?: boolean;
  liveNote?: string;
  resultSummary?: string;
  tossSummary?: string;
  playerOfTheMatch?: string;
  manOfTheMatch?: MatchAwardDetails | null;
  playerOfTheSeries?: string;
  manOfTheSeries?: MatchAwardDetails | null;
  innings?: MatchInningsSnapshot[];
  squadDeclared?: boolean;
  teamASquad?: MatchSquadMember[];
  teamBSquad?: MatchSquadMember[];
  playingXIA?: string[];
  playingXIB?: string[];
  playingXICaptainA?: string;
  playingXIKeeperA?: string;
  playingXICaptainB?: string;
  playingXIKeeperB?: string;
  matchNumber?: number;
  seriesLength?: number;
  isSeriesFinale?: boolean;
  isLocked?: boolean;
  checkpoints?: MatchCheckpoint[];
}): CricketMatchDoc {
  const { startTimeIso, startTimeMs, startTimeDisplayIst } =
    formatIstDisplayFromIso(params.startTimeIsoInput);
  const poolA = (params.teamASquad ?? []).map((m) => ({ ...m }));
  const poolB = (params.teamBSquad ?? []).map((m) => ({ ...m }));
  const completedAt =
    params.status === "COMPLETED" && startTimeMs > 0
      ? startTimeMs + 7 * 60 * 60 * 1000
      : undefined;

  return {
    id: params.id,
    seriesName: params.seriesName,
    seriesSlug: params.seriesSlug,
    gender: params.gender,
    matchTitle: params.matchTitle,
    format: params.format,
    teamACode: params.teamACode,
    teamAName: params.teamAName,
    teamBCode: params.teamBCode,
    teamBName: params.teamBName,
    venue: params.venue,
    startTimeIso,
    startTimeMs,
    startTimeDisplayIst,
    status: params.status,
    isIndiaMatch: params.isIndiaMatch ?? true,
    ...(params.liveNote ? { liveNote: params.liveNote } : {}),
    ...(params.resultSummary ? { resultSummary: params.resultSummary } : {}),
    ...(params.tossSummary ? { tossSummary: params.tossSummary } : {}),
    ...(params.playerOfTheMatch
      ? { playerOfTheMatch: params.playerOfTheMatch }
      : {}),
    ...(params.manOfTheMatch ? { manOfTheMatch: params.manOfTheMatch } : {}),
    ...(params.playerOfTheSeries
      ? { playerOfTheSeries: params.playerOfTheSeries }
      : {}),
    ...(params.manOfTheSeries
      ? { manOfTheSeries: params.manOfTheSeries }
      : {}),
    ...(typeof params.matchNumber === "number"
      ? { matchNumber: params.matchNumber }
      : {}),
    ...(typeof params.seriesLength === "number"
      ? { seriesLength: params.seriesLength }
      : {}),
    ...(typeof params.isSeriesFinale === "boolean"
      ? { isSeriesFinale: params.isSeriesFinale }
      : {}),
    ...(typeof params.isLocked === "boolean"
      ? { isLocked: params.isLocked }
      : {}),
    ...(params.checkpoints ? { checkpoints: params.checkpoints } : {}),
    ...(completedAt ? { completedAt } : {}),
    innings: params.innings ?? [],
    squadDeclared: Boolean(params.squadDeclared),
    teamASquad: poolA,
    teamBSquad: poolB,
    teamASquadPool: poolA,
    teamBSquadPool: poolB,
    playingXIA: params.playingXIA ?? [],
    playingXIB: params.playingXIB ?? [],
    ...(params.playingXICaptainA
      ? { playingXICaptainA: params.playingXICaptainA }
      : {}),
    ...(params.playingXIKeeperA
      ? { playingXIKeeperA: params.playingXIKeeperA }
      : {}),
    ...(params.playingXICaptainB
      ? { playingXICaptainB: params.playingXICaptainB }
      : {}),
    ...(params.playingXIKeeperB
      ? { playingXIKeeperB: params.playingXIKeeperB }
      : {}),
    createdAt: startTimeMs || 1765500000000,
    updatedAt: startTimeMs || 1765500000000,
  };
}

export const OFFICIAL_SEEDED_CRICKET_MATCHES: CricketMatchDoc[] = [
  // 1. Sri Lanka in India 2026 — 1st ODI (Dec 13, Visakhapatnam)
  makeSeedMatch({
    id: "sl-ind-2026-odi-1",
    seriesName: "Sri Lanka in India 2026",
    seriesSlug: "sl-in-ind-2026",
    gender: "MEN",
    matchTitle: "1st ODI",
    format: "ODI",
    teamACode: "IND",
    teamAName: "India",
    teamBCode: "SL",
    teamBName: "Sri Lanka",
    venue: "ACA-VDCA Cricket Stadium, Visakhapatnam",
    startTimeIsoInput: "2026-12-13T13:30:00+05:30",
    status: "COMPLETED",
    matchNumber: 1,
    seriesLength: 3,
    isSeriesFinale: false,
    resultSummary: "Sri Lanka won by 6 wickets",
    playerOfTheMatch: "Kusal Mendis",
    squadDeclared: true,
    teamASquad: INDIA_ODI_SQUAD_TEMPLATE,
    teamBSquad: SL_ODI_SQUAD_2026,
    playingXIA: [
      "Rohit Sharma",
      "Shubman Gill",
      "Virat Kohli",
      "Ishan Kishan",
      "KL Rahul",
      "Ravindra Jadeja",
      "Nitish Kumar Reddy",
      "Gurnoor Brar",
      "Arshdeep Singh",
      "Kuldeep Yadav",
      "Jasprit Bumrah",
    ],
    playingXIB: [
      "Pathum Nissanka",
      "Avishka Fernando",
      "Kusal Mendis",
      "Pavan Rathnayake",
      "Janith Liyanage",
      "Dasun Shanaka",
      "Wanindu Hasaranga",
      "Dunith Wellalage",
      "Dushmantha Chameera",
      "Asitha Fernando",
      "Dilshan Madushanka",
    ],
    playingXICaptainA: "Shubman Gill",
    playingXIKeeperA: "KL Rahul",
    playingXICaptainB: "Kusal Mendis",
    playingXIKeeperB: "Kusal Mendis",
    innings: [
      {
        id: "sl-ind-odi1-inn1",
        inningsNumber: 1,
        battingTeamCode: "IND",
        battingTeamName: "India",
        runs: 340,
        wickets: 10,
        overs: "49.5",
        note: "1st Innings",
        batting: [
          bat("o1-b1", "Rohit Sharma", "out", 116, 108),
          bat("o1-b2", "Shubman Gill", "out", 2, 7),
          bat("o1-b3", "Virat Kohli", "out", 136, 96),
          bat("o1-b4", "Ishan Kishan", "out", 26, 27),
          bat("o1-b5", "KL Rahul", "out", 14, 16),
          bat("o1-b6", "Ravindra Jadeja", "out", 25, 28),
          bat("o1-b7", "Nitish Kumar Reddy", "out", 2, 4),
          bat("o1-b8", "Gurnoor Brar", "out", 11, 6),
          bat("o1-b9", "Arshdeep Singh", "out", 0, 6),
          bat("o1-b10", "Kuldeep Yadav", "not out", 1, 1),
          bat("o1-b11", "Jasprit Bumrah", "out", 0, 1),
        ],
        bowling: [
          bowl("o1-bw1", "Asitha Fernando", "10.0", 72, 4),
          bowl("o1-bw2", "Dilshan Madushanka", "10.0", 74, 2),
          bowl("o1-bw3", "Dushmantha Chameera", "9.5", 61, 2),
          bowl("o1-bw4", "Dunith Wellalage", "10.0", 64, 1),
          bowl("o1-bw5", "Wanindu Hasaranga", "10.0", 58, 1),
        ],
      },
      {
        id: "sl-ind-odi1-inn2",
        inningsNumber: 2,
        battingTeamCode: "SL",
        battingTeamName: "Sri Lanka",
        runs: 345,
        wickets: 4,
        overs: "42.1",
        note: "Target 341",
        fallOfWickets: ["1-44", "2-51", "3-294", "4-298"],
        batting: [
          bat("o1-s1", "Pathum Nissanka", "out", 9, 14),
          bat("o1-s2", "Avishka Fernando", "out", 39, 26),
          bat("o1-s3", "Kusal Mendis", "out", 123, 95),
          bat("o1-s4", "Pavan Rathnayake", "out", 119, 87),
          bat("o1-s5", "Janith Liyanage", "not out", 23, 18),
          bat("o1-s6", "Dasun Shanaka", "not out", 26, 13),
        ],
        bowling: [
          bowl("o1-ib1", "Jasprit Bumrah", "8.0", 49, 1),
          bowl("o1-ib2", "Gurnoor Brar", "8.1", 80, 2),
          bowl("o1-ib3", "Arshdeep Singh", "8.0", 65, 0),
          bowl("o1-ib4", "Kuldeep Yadav", "9.0", 79, 0),
          bowl("o1-ib5", "Ravindra Jadeja", "5.0", 37, 0),
          bowl("o1-ib6", "Nitish Kumar Reddy", "4.0", 34, 0),
        ],
      },
    ],
  }),

  // 2. Sri Lanka in India 2026 — 2nd ODI (Dec 16, Bengaluru)
  makeSeedMatch({
    id: "sl-ind-2026-odi-2",
    seriesName: "Sri Lanka in India 2026",
    seriesSlug: "sl-in-ind-2026",
    gender: "MEN",
    matchTitle: "2nd ODI",
    format: "ODI",
    teamACode: "IND",
    teamAName: "India",
    teamBCode: "SL",
    teamBName: "Sri Lanka",
    venue: "M. Chinnaswamy Stadium, Bengaluru",
    startTimeIsoInput: "2026-12-16T13:30:00+05:30",
    status: "COMPLETED",
    matchNumber: 2,
    seriesLength: 3,
    isSeriesFinale: false,
    resultSummary: "India won by 96 runs",
    playerOfTheMatch: "Rohit Sharma",
    squadDeclared: true,
    teamASquad: INDIA_ODI_SQUAD_TEMPLATE,
    teamBSquad: SL_ODI_SQUAD_2026,
    playingXIA: [
      "Rohit Sharma",
      "Shubman Gill",
      "Virat Kohli",
      "Ishan Kishan",
      "KL Rahul",
      "Washington Sundar",
      "Nitish Kumar Reddy",
      "Ravindra Jadeja",
      "Gurnoor Brar",
      "Mohammed Siraj",
      "Jasprit Bumrah",
    ],
    playingXIB: [
      "Pathum Nissanka",
      "Avishka Fernando",
      "Kusal Mendis",
      "Pavan Rathnayake",
      "Janith Liyanage",
      "Dasun Shanaka",
      "Wanindu Hasaranga",
      "Dunith Wellalage",
      "Dushmantha Chameera",
      "Asitha Fernando",
      "Dilshan Madushanka",
    ],
    playingXICaptainA: "Shubman Gill",
    playingXIKeeperA: "KL Rahul",
    playingXICaptainB: "Kusal Mendis",
    playingXIKeeperB: "Kusal Mendis",
    innings: [
      {
        id: "sl-ind-odi2-inn1",
        inningsNumber: 1,
        battingTeamCode: "IND",
        battingTeamName: "India",
        runs: 397,
        wickets: 8,
        overs: "50",
        note: "1st Innings",
        extras: {
          byes: 0,
          legByes: 2,
          wides: 8,
          noBalls: 0,
          penalty: 0,
          total: 10,
        },
        didNotBat: ["Jasprit Bumrah"],
        fallOfWickets: [
          "143-1 (Shubman Gill, 19.1)",
          "187-2 (Virat Kohli, 24.5)",
          "287-3 (Rohit Sharma, 35.4)",
          "320-4 (Ishan Kishan, 39.3)",
          "340-5 (Washington Sundar, 41.5)",
          "385-6 (KL Rahul, 47.2)",
          "396-7 (Nitish Kumar Reddy, 49.2)",
          "396-8 (Gurnoor Brar, 49.5)",
        ],
        fallOfWicketsList: [
          { player: "Shubman Gill", score: "143-1", over: "19.1" },
          { player: "Virat Kohli", score: "187-2", over: "24.5" },
          { player: "Rohit Sharma", score: "287-3", over: "35.4" },
          { player: "Ishan Kishan", score: "320-4", over: "39.3" },
          { player: "Washington Sundar", score: "340-5", over: "41.5" },
          { player: "KL Rahul", score: "385-6", over: "47.2" },
          { player: "Nitish Kumar Reddy", score: "396-7", over: "49.2" },
          { player: "Gurnoor Brar", score: "396-8", over: "49.5" },
        ],
        powerplays: [{ label: "Mandatory", overs: "0.1 - 10.0", runs: 73 }],
        partnerships: [
          {
            batter1Name: "Rohit Sharma",
            batter1Runs: 90,
            batter1Balls: 65,
            totalRuns: 143,
            totalBalls: 115,
            batter2Name: "Shubman Gill",
            batter2Runs: 52,
            batter2Balls: 50,
          },
          {
            batter1Name: "Rohit Sharma",
            batter1Runs: 32,
            batter1Balls: 22,
            totalRuns: 44,
            totalBalls: 34,
            batter2Name: "Virat Kohli",
            batter2Runs: 11,
            batter2Balls: 12,
          },
          {
            batter1Name: "Rohit Sharma",
            batter1Runs: 57,
            batter1Balls: 35,
            totalRuns: 100,
            totalBalls: 65,
            batter2Name: "Ishan Kishan",
            batter2Runs: 36,
            batter2Balls: 30,
          },
          {
            batter1Name: "KL Rahul",
            batter1Runs: 5,
            batter1Balls: 7,
            totalRuns: 33,
            totalBalls: 23,
            batter2Name: "Ishan Kishan",
            batter2Runs: 28,
            batter2Balls: 16,
          },
          {
            batter1Name: "KL Rahul",
            batter1Runs: 8,
            batter1Balls: 5,
            totalRuns: 20,
            totalBalls: 14,
            batter2Name: "Washington Sundar",
            batter2Runs: 12,
            batter2Balls: 9,
          },
          {
            batter1Name: "KL Rahul",
            batter1Runs: 21,
            batter1Balls: 15,
            totalRuns: 45,
            totalBalls: 33,
            batter2Name: "Nitish Reddy",
            batter2Runs: 24,
            batter2Balls: 18,
          },
          {
            batter1Name: "Ravindra Jadeja",
            batter1Runs: 6,
            batter1Balls: 6,
            totalRuns: 11,
            totalBalls: 12,
            batter2Name: "Nitish Reddy",
            batter2Runs: 5,
            batter2Balls: 6,
          },
          {
            batter1Name: "Ravindra Jadeja",
            batter1Runs: 0,
            batter1Balls: 0,
            totalRuns: 0,
            totalBalls: 3,
            batter2Name: "Gurnoor Brar",
            batter2Runs: 0,
            batter2Balls: 3,
          },
          {
            batter1Name: "Ravindra Jadeja",
            batter1Runs: 0,
            batter1Balls: 0,
            totalRuns: 1,
            totalBalls: 1,
            batter2Name: "Mohammed Siraj",
            batter2Runs: 0,
            batter2Balls: 1,
          },
        ],
        batting: [
          bat(
            "o2-b1",
            "Rohit Sharma",
            "c Pavan Rathnayake b Dushmantha Chameera",
            179,
            122,
            16,
            11
          ),
          bat(
            "o2-b2",
            "Shubman Gill",
            "c Wanindu Hasaranga b Dunith Wellalage",
            52,
            50,
            6,
            1
          ),
          bat(
            "o2-b3",
            "Virat Kohli",
            "c Dunith Wellalage b Dilshan Madushanka",
            11,
            12,
            1,
            0
          ),
          bat(
            "o2-b4",
            "Ishan Kishan",
            "c Dasun Shanaka b Dilshan Madushanka",
            64,
            46,
            8,
            2
          ),
          bat("o2-b5", "KL Rahul", "b Asitha Fernando", 34, 27, 2, 1),
          bat(
            "o2-b6",
            "Washington Sundar",
            "c Pathum Nissanka b Asitha Fernando",
            12,
            9,
            2,
            0
          ),
          bat(
            "o2-b7",
            "Nitish Kumar Reddy",
            "c Dilshan Madushanka b Dasun Shanaka",
            29,
            24,
            0,
            1
          ),
          bat("o2-b8", "Ravindra Jadeja", "not out", 6, 6, 0, 0),
          bat("o2-b9", "Gurnoor Brar", "b Dasun Shanaka", 0, 3, 0, 0),
          bat("o2-b10", "Mohammed Siraj", "not out", 0, 1, 0, 0),
        ],
        bowling: [
          bowl("o2-bw1", "Asitha Fernando", "10", 73, 2, 0, 0, 5),
          bowl("o2-bw2", "Dilshan Madushanka", "10", 78, 2, 0, 0, 3),
          bowl("o2-bw3", "Dunith Wellalage", "5", 38, 1, 0, 0, 0),
          bowl("o2-bw4", "Dushmantha Chameera", "10", 86, 1, 0, 0, 0),
          bowl("o2-bw5", "Wanindu Hasaranga", "9", 79, 0, 0, 0, 0),
          bowl("o2-bw6", "Dasun Shanaka", "6", 41, 2, 1, 0, 0),
        ],
      },
      {
        id: "sl-ind-odi2-inn2",
        inningsNumber: 2,
        battingTeamCode: "SL",
        battingTeamName: "Sri Lanka",
        runs: 301,
        wickets: 10,
        overs: "39.4",
        note: "Target 398",
        extras: {
          byes: 0,
          legByes: 0,
          wides: 15,
          noBalls: 1,
          penalty: 0,
          total: 16,
        },
        fallOfWickets: [
          "49-1 (Pathum Nissanka)",
          "75-2 (Avishka Fernando)",
          "84-3 (Kusal Mendis)",
          "93-4 (Pavan Rathnayake)",
          "136-5 (Janith Liyanage)",
          "140-6 (Dasun Shanaka)",
          "282-7 (Wanindu Hasaranga)",
          "282-8 (Dushmantha Chameera)",
          "301-9 (Dunith Wellalage)",
          "301-10 (Asitha Fernando)",
        ],
        fallOfWicketsList: [
          { player: "Pathum Nissanka", score: "1-49", over: "-" },
          { player: "Avishka Fernando", score: "2-75", over: "-" },
          { player: "Kusal Mendis", score: "3-84", over: "-" },
          { player: "Pavan Rathnayake", score: "4-93", over: "-" },
          { player: "Janith Liyanage", score: "5-136", over: "-" },
          { player: "Dasun Shanaka", score: "6-140", over: "-" },
          { player: "Wanindu Hasaranga", score: "7-282", over: "-" },
          { player: "Dushmantha Chameera", score: "8-282", over: "-" },
          { player: "Dunith Wellalage", score: "9-301", over: "-" },
          { player: "Asitha Fernando", score: "10-301", over: "-" },
        ],
        batting: [
          bat("o2-s1", "Pathum Nissanka", "c R Jadeja b GS Brar", 43, 36),
          bat("o2-s2", "Avishka Fernando", "c I Kishan b M Siraj", 23, 22),
          bat("o2-s3", "Kusal Mendis", "lbw b GS Brar", 10, 15),
          bat("o2-s4", "Pavan Rathnayake", "c KL Rahul b N K Reddy", 8, 7),
          bat("o2-s5", "Janith Liyanage", "c KL Rahul b J Bumrah", 29, 23),
          bat("o2-s6", "Dasun Shanaka", "c I Kishan b R Jadeja", 20, 28),
          bat("o2-s7", "Wanindu Hasaranga", "c R Jadeja b M Siraj", 58, 39),
          bat("o2-s8", "Dunith Wellalage", "c KL Rahul b J Bumrah", 94, 65),
          bat(
            "o2-s9",
            "Dushmantha Chameera",
            "hit wicket b M Siraj",
            0,
            1
          ),
          bat("o2-s10", "Asitha Fernando", "c & b N K Reddy", 0, 3),
          bat("o2-s11", "Dilshan Madushanka", "not out", 0, 0),
        ],
        bowling: [
          bowl("o2-ib1", "Jasprit Bumrah", "8.4", 37, 2, 0, 0, 0),
          bowl("o2-ib2", "Mohammed Siraj", "9", 83, 3, 0, 0, 0),
          bowl("o2-ib3", "Gurnoor Brar", "6", 65, 2, 0, 0, 0),
          bowl("o2-ib4", "Ravindra Jadeja", "7", 44, 1, 0, 0, 0),
          bowl("o2-ib5", "Nitish Kumar Reddy", "7", 51, 2, 0, 0, 0),
          bowl("o2-ib6", "Washington Sundar", "2", 21, 0, 0, 0, 0),
        ],
      },
    ],
  }),

  // 3. Sri Lanka in India 2026 — 3rd ODI (Dec 19, Ahmedabad)
  makeSeedMatch({
    id: "sl-ind-2026-odi-3",
    seriesName: "Sri Lanka in India 2026",
    seriesSlug: "sl-in-ind-2026",
    gender: "MEN",
    matchTitle: "3rd ODI",
    format: "ODI",
    teamACode: "IND",
    teamAName: "India",
    teamBCode: "SL",
    teamBName: "Sri Lanka",
    venue: "Narendra Modi Stadium, Ahmedabad",
    startTimeIsoInput: "2026-12-19T14:00:00+05:30",
    status: "COMPLETED",
    isLocked: true,
    resultSummary: "India won by 9 wickets (series 2-1)",
    playerOfTheMatch: "Shubman Gill",
    manOfTheMatch: {
      name: "Shubman Gill",
      teamCode: "IND",
      matchContribution: "172* off 157",
    },
    playerOfTheSeries: "Rohit Sharma",
    manOfTheSeries: {
      name: "Rohit Sharma",
      teamCode: "IND",
      seriesContribution: "320 runs in series",
    },
    matchNumber: 3,
    seriesLength: 3,
    isSeriesFinale: true,
    squadDeclared: true,
    teamASquad: INDIA_ODI_SQUAD_TEMPLATE,
    teamBSquad: SL_ODI_SQUAD_2026,
    playingXICaptainA: "Shubman Gill",
    playingXIKeeperA: "KL Rahul",
    playingXICaptainB: "Kusal Mendis",
    playingXIKeeperB: "Kusal Mendis",
    checkpoints: [
      {
        over: 10,
        inningsIndex: 0,
        teamScore: "63/0",
        wickets: 0,
        runRate: "6.30",
        note: "Powerplay 1 (0.1 - 10.0)",
        updatedAt: "2026-12-19T14:45:00+05:30",
      },
      {
        over: 40,
        inningsIndex: 0,
        teamScore: "198/4",
        wickets: 4,
        runRate: "4.95",
        note: "Middle Overs (10.1 - 40.0)",
        updatedAt: "2026-12-19T16:45:00+05:30",
      },
      {
        over: 50,
        inningsIndex: 0,
        teamScore: "311/5",
        wickets: 5,
        runRate: "6.22",
        note: "Death Overs (40.1 - 50.0)",
        updatedAt: "2026-12-19T17:30:00+05:30",
      },
    ],
    innings: [
      {
        id: "sl-ind-odi3-inn1",
        inningsNumber: 1,
        battingTeamCode: "SL",
        battingTeamName: "Sri Lanka",
        runs: 311,
        wickets: 5,
        overs: "50.0",
        note: "Innings Complete",
        extras: {
          byes: 0,
          legByes: 6,
          wides: 8,
          noBalls: 1,
          penalty: 0,
          total: 15,
        },
        fallOfWickets: [
          "70-1 (Kamindu Mendis, 12.2)",
          "95-2 (Pathum Nissanka, 18.3)",
          "95-3 (Pavan Rathnayake, 18.6)",
          "140-4 (Janith Liyanage, 27.6)",
          "289-5 (Kusal Mendis, 48.3)",
        ],
        fallOfWicketsList: [
          { player: "Kamindu Mendis", score: "70-1", over: "12.2" },
          { player: "Pathum Nissanka", score: "95-2", over: "18.3" },
          { player: "Pavan Rathnayake", score: "95-3", over: "18.6" },
          { player: "Janith Liyanage", score: "140-4", over: "27.6" },
          { player: "Kusal Mendis", score: "289-5", over: "48.3" },
        ],
        didNotBat: [
          "Dunith Wellalage",
          "Dushmantha Chameera",
          "Asitha Fernando",
          "Dilshan Madushanka",
        ],
        powerplays: [
          { label: "Mandatory", overs: "0.1 - 10.0", runs: 63 },
          { label: "Middle Overs", overs: "10.1 - 40.0", runs: 135 },
          { label: "Death Overs", overs: "40.1 - 50.0", runs: 113 },
        ],
        partnerships: [
          {
            batter1Name: "Pathum Nissanka",
            batter1Runs: 45,
            batter1Balls: 52,
            totalRuns: 70,
            totalBalls: 74,
            batter2Name: "Kamindu Mendis",
            batter2Runs: 20,
            batter2Balls: 22,
          },
          {
            batter1Name: "Pathum Nissanka",
            batter1Runs: 18,
            batter1Balls: 20,
            totalRuns: 25,
            totalBalls: 37,
            batter2Name: "Kusal Mendis",
            batter2Runs: 7,
            batter2Balls: 17,
          },
          {
            batter1Name: "Kusal Mendis",
            batter1Runs: 0,
            batter1Balls: 0,
            totalRuns: 0,
            totalBalls: 3,
            batter2Name: "Pavan Rathnayake",
            batter2Runs: 0,
            batter2Balls: 3,
          },
          {
            batter1Name: "Kusal Mendis",
            batter1Runs: 31,
            batter1Balls: 31,
            totalRuns: 45,
            totalBalls: 54,
            batter2Name: "Janith Liyanage",
            batter2Runs: 14,
            batter2Balls: 23,
          },
          {
            batter1Name: "Kusal Mendis",
            batter1Runs: 70,
            batter1Balls: 65,
            totalRuns: 149,
            totalBalls: 123,
            batter2Name: "Dasun Shanaka",
            batter2Runs: 71,
            batter2Balls: 58,
          },
          {
            batter1Name: "Dasun Shanaka",
            batter1Runs: 8,
            batter1Balls: 3,
            totalRuns: 22,
            totalBalls: 10,
            batter2Name: "Wanindu Hasaranga",
            batter2Runs: 12,
            batter2Balls: 7,
          },
        ],
        batting: [
          bat("o3-s1", "Pathum Nissanka", "c Gurnoor Brar b Jasprit Bumrah", 63, 72, 8, 0),
          bat("o3-s2", "Kamindu Mendis", "c & b Ravindra Jadeja", 20, 22, 0, 1),
          bat("o3-s3", "Kusal Mendis", "c Washington Sundar b Nitish Kumar Reddy", 108, 113, 8, 2),
          bat("o3-s4", "Pavan Rathnayake", "c Shubman Gill b Jasprit Bumrah", 0, 3, 0, 0),
          bat("o3-s5", "Janith Liyanage", "b Washington Sundar", 14, 23, 0, 1),
          bat("o3-s6", "Dasun Shanaka", "not out", 79, 61, 5, 4),
          bat("o3-s7", "Wanindu Hasaranga", "not out", 12, 7, 2, 0),
        ],
        bowling: [
          bowl("o3-ib1", "Jasprit Bumrah", "10.0", 63, 2, 1, 0, 0),
          bowl("o3-ib2", "Mohammed Siraj", "10.0", 87, 0, 0, 0, 0),
          bowl("o3-ib3", "Ravindra Jadeja", "10.0", 30, 1, 1, 0, 0),
          bowl("o3-ib4", "Washington Sundar", "9.0", 46, 1, 0, 0, 0),
          bowl("o3-ib5", "Gurnoor Brar", "9.0", 61, 0, 0, 0, 0),
          bowl("o3-ib6", "Nitish Kumar Reddy", "2.0", 18, 1, 0, 0, 0),
        ],
      },
      {
        id: "sl-ind-odi3-inn2",
        inningsNumber: 2,
        battingTeamCode: "IND",
        battingTeamName: "India",
        runs: 314,
        wickets: 1,
        overs: "47.2",
        note: "Target 312",
        extras: {
          byes: 8,
          legByes: 0,
          wides: 2,
          noBalls: 0,
          penalty: 0,
          total: 10,
        },
        fallOfWickets: ["41-1 (Rohit Sharma, 4.1)"],
        fallOfWicketsList: [
          { player: "Rohit Sharma", score: "41-1", over: "4.1" },
        ],
        batting: [
          bat("o3-i1", "Rohit Sharma", "b Asitha Fernando", 25, 16, 5, 0),
          bat("o3-i2", "Shubman Gill", "not out", 172, 157, 22, 3),
          bat("o3-i3", "Virat Kohli", "not out", 107, 111, 9, 0),
        ],
        bowling: [
          bowl("o3-sb1", "Asitha Fernando", "7", 54, 1, 0, 0, 0),
          bowl("o3-sb2", "Dilshan Madushanka", "5", 40, 0, 0, 0, 0),
          bowl("o3-sb3", "Dunith Wellalage", "10", 62, 0, 0, 0, 0),
          bowl("o3-sb4", "Dushmantha Chameera", "8.2", 42, 0, 0, 0, 0),
          bowl("o3-sb5", "Wanindu Hasaranga", "10", 64, 0, 0, 0, 0),
          bowl("o3-sb6", "Dasun Shanaka", "3", 14, 0, 0, 0, 0),
          bowl("o3-sb7", "Janith Liyanage", "4", 30, 0, 0, 0, 0),
        ],
      },
    ],
  }),

  // 3B. India Women in South Africa 2026 — Only Test (Women's Test No. 154)
  makeSeedMatch({
    id: "sa-w-ind-w-2026-test-1",
    seriesName: "India Women tour of South Africa (2026/27)",
    seriesSlug: "ind-w-in-sa-2026",
    gender: "WOMEN",
    matchTitle: "Only Test (Women's Test No. 154)",
    format: "Test",
    teamACode: "IND-W",
    teamAName: "India Women",
    teamBCode: "SA-W",
    teamBName: "South Africa Women",
    venue: "St George's Park, Gqeberha",
    startTimeIsoInput: "2026-12-09T13:30:00+05:30",
    status: "COMPLETED",
    isLocked: true,
    tossSummary: "South Africa Women elected to bat first",
    resultSummary: "Match drawn",
    playerOfTheMatch: "Harmanpreet Kaur",
    manOfTheMatch: {
      name: "Harmanpreet Kaur",
      teamCode: "IND-W",
      matchContribution: "131 (209) & 11* (40)",
    },
    matchNumber: 1,
    seriesLength: 1,
    isSeriesFinale: true,
    squadDeclared: true,
    teamASquad: IND_W_ODI_SQUAD,
    teamBSquad: SA_W_ODI_SQUAD,
    innings: [
      {
        id: "indw-saw-test-inn1",
        inningsNumber: 1,
        battingTeamCode: "SA-W",
        battingTeamName: "South Africa Women",
        runs: 276,
        wickets: 10,
        overs: "98.5",
        note: "1st Innings",
        extras: { byes: 8, legByes: 6, wides: 0, noBalls: 1, penalty: 0, total: 15 },
        fallOfWickets: [
          "38-1 (L Wolvaardt, 10.1)",
          "38-2 (N Shangase, 10.3)",
          "101-3 (AC Candler, 35.6)",
          "139-4 (S Luus, 48.2)",
          "197-5 (M Kapp, 76.1)",
          "228-6 (A Dercksen, 83.3)",
          "229-7 (K Meso, 83.6)",
          "230-8 (E Marx, 85.5)",
          "246-9 (C Wyngaard, 90.3)",
          "276-10 (N Mlaba, 98.5)",
        ],
        fallOfWicketsList: [
          { player: "L Wolvaardt", score: "38-1", over: "10.1" },
          { player: "N Shangase", score: "38-2", over: "10.3" },
          { player: "AC Candler", score: "101-3", over: "35.6" },
          { player: "S Luus", score: "139-4", over: "48.2" },
          { player: "M Kapp", score: "197-5", over: "76.1" },
          { player: "A Dercksen", score: "228-6", over: "83.3" },
          { player: "K Meso", score: "229-7", over: "83.6" },
          { player: "E Marx", score: "230-8", over: "85.5" },
          { player: "C Wyngaard", score: "246-9", over: "90.3" },
          { player: "N Mlaba", score: "276-10", over: "98.5" },
        ],
        batting: [
          bat("wt-i1-b1", "L Wolvaardt", "c Sharma b Rana", 23, 32, 5, 0),
          bat("wt-i1-b2", "AC Candler", "lbw b Satghare", 41, 102, 7, 0),
          bat("wt-i1-b3", "N Shangase", "c Shafali Verma b Rana", 0, 2, 0, 0),
          bat("wt-i1-b4", "S Luus", "c Shafali Verma b Sharma", 51, 120, 6, 0),
          bat("wt-i1-b5", "M Kapp", "c Gaud b Satghare", 60, 133, 7, 1),
          bat("wt-i1-b6", "A Dercksen", "lbw b Kalita", 29, 90, 2, 1),
          bat("wt-i1-b7", "K Meso", "b Satghare", 10, 24, 2, 0),
          bat("wt-i1-b8", "E Marx", "c & b Satghare", 1, 12, 0, 0),
          bat("wt-i1-b9", "C Wyngaard", "b Rana", 13, 16, 1, 0),
          bat("wt-i1-b10", "O Siyo", "not out", 14, 31, 1, 0),
          bat("wt-i1-b11", "N Mlaba", "c Ghosh b Sharma", 19, 32, 1, 0),
        ],
        bowling: [
          bowl("wt-i1-bw1", "SG Satghare", "18.0", 52, 4, 4, 0, 0),
          bowl("wt-i1-bw2", "K Gaud", "19.0", 53, 0, 3, 0, 0),
          bowl("wt-i1-bw3", "S Rana", "29.0", 75, 3, 6, 0, 0),
          bowl("wt-i1-bw4", "JN Kalita", "14.0", 36, 1, 3, 1, 0),
          bowl("wt-i1-bw5", "DB Sharma", "17.5", 46, 2, 5, 0, 0),
          bowl("wt-i1-bw6", "Shafali Verma", "1.0", 0, 0, 1, 0, 0),
        ],
      },
      {
        id: "indw-saw-test-inn2",
        inningsNumber: 2,
        battingTeamCode: "IND-W",
        battingTeamName: "India Women",
        runs: 457,
        wickets: 10,
        overs: "117.0",
        note: "1st Innings",
        extras: { byes: 15, legByes: 3, wides: 3, noBalls: 3, penalty: 0, total: 24 },
        fallOfWickets: [
          "9-1 (Shafali Verma, 4.3)",
          "109-2 (YH Bhatia, 29.2)",
          "129-3 (JI Rodrigues, 33.4)",
          "185-4 (S Mandhana, 50.2)",
          "204-5 (DB Sharma, 55.6)",
          "364-6 (H Kaur, 91.5)",
          "389-7 (S Rana, 95.3)",
          "402-8 (RM Ghosh, 101.4)",
          "452-9 (JN Kalita, 115.1)",
          "457-10 (K Gaud, 116.6)",
        ],
        fallOfWicketsList: [
          { player: "Shafali Verma", score: "9-1", over: "4.3" },
          { player: "YH Bhatia", score: "109-2", over: "29.2" },
          { player: "JI Rodrigues", score: "129-3", over: "33.4" },
          { player: "S Mandhana", score: "185-4", over: "50.2" },
          { player: "DB Sharma", score: "204-5", over: "55.6" },
          { player: "H Kaur", score: "364-6", over: "91.5" },
          { player: "S Rana", score: "389-7", over: "95.3" },
          { player: "RM Ghosh", score: "402-8", over: "101.4" },
          { player: "JN Kalita", score: "452-9", over: "115.1" },
          { player: "K Gaud", score: "457-10", over: "116.6" },
        ],
        batting: [
          bat("wt-i2-b1", "S Mandhana", "b Luus", 95, 145, 15, 0),
          bat("wt-i2-b2", "Shafali Verma", "lbw b Kapp", 7, 12, 1, 0),
          bat("wt-i2-b3", "YH Bhatia", "lbw b Wyngaard", 46, 80, 7, 0),
          bat("wt-i2-b4", "JI Rodrigues", "c Meso b Wyngaard", 1, 12, 0, 0),
          bat("wt-i2-b5", "H Kaur", "lbw b Wyngaard", 131, 209, 16, 1),
          bat("wt-i2-b6", "DB Sharma", "lbw b Wyngaard", 5, 13, 0, 0),
          bat("wt-i2-b7", "RM Ghosh", "c Wolvaardt b Dercksen", 88, 110, 15, 0),
          bat("wt-i2-b8", "S Rana", "lbw b Wyngaard", 3, 13, 0, 0),
          bat("wt-i2-b9", "SG Satghare", "not out", 35, 66, 6, 0),
          bat("wt-i2-b10", "JN Kalita", "c Wolvaardt b Luus", 20, 40, 3, 0),
          bat("wt-i2-b11", "K Gaud", "st Meso b Mlaba", 2, 5, 0, 0),
        ],
        bowling: [
          bowl("wt-i2-bw1", "M Kapp", "16.0", 36, 1, 4, 0, 0),
          bowl("wt-i2-bw2", "E Marx", "5.1", 14, 0, 1, 0, 0),
          bowl("wt-i2-bw3", "C Wyngaard", "25.0", 77, 5, 7, 1, 0),
          bowl("wt-i2-bw4", "O Siyo", "10.5", 51, 0, 1, 0, 2),
          bowl("wt-i2-bw5", "N Mlaba", "28.0", 112, 1, 2, 0, 1),
          bowl("wt-i2-bw6", "A Dercksen", "9.0", 51, 1, 1, 2, 0),
          bowl("wt-i2-bw7", "AC Candler", "7.0", 31, 0, 1, 0, 0),
          bowl("wt-i2-bw8", "S Luus", "11.0", 45, 2, 0, 0, 0),
          bowl("wt-i2-bw9", "N Shangase", "5.0", 22, 0, 1, 0, 0),
        ],
      },
      {
        id: "indw-saw-test-inn3",
        inningsNumber: 3,
        battingTeamCode: "SA-W",
        battingTeamName: "South Africa Women",
        runs: 358,
        wickets: 6,
        overs: "142.0",
        note: "2nd Innings (declared)",
        extras: { byes: 1, legByes: 6, wides: 1, noBalls: 2, penalty: 0, total: 10 },
        didNotBat: ["E Marx", "O Siyo", "N Mlaba"],
        fallOfWickets: [
          "119-1 (L Wolvaardt, 43.3)",
          "132-2 (AC Candler, 53.2)",
          "192-3 (N Shangase, 78.1)",
          "223-4 (S Luus, 88.2)",
          "288-5 (M Kapp, 114.4)",
          "352-6 (A Dercksen, 139.1)",
        ],
        fallOfWicketsList: [
          { player: "L Wolvaardt", score: "119-1", over: "43.3" },
          { player: "AC Candler", score: "132-2", over: "53.2" },
          { player: "N Shangase", score: "192-3", over: "78.1" },
          { player: "S Luus", score: "223-4", over: "88.2" },
          { player: "M Kapp", score: "288-5", over: "114.4" },
          { player: "A Dercksen", score: "352-6", over: "139.1" },
        ],
        batting: [
          bat("wt-i3-b1", "L Wolvaardt", "c Bhatia b Sharma", 70, 140, 13, 0),
          bat("wt-i3-b2", "AC Candler", "c sub (NSS Sharma) b Rana", 54, 145, 6, 0),
          bat("wt-i3-b3", "N Shangase", "lbw b Gaud", 37, 121, 5, 0),
          bat("wt-i3-b4", "S Luus", "lbw b Kalita", 71, 167, 9, 0),
          bat("wt-i3-b5", "M Kapp", "lbw b Satghare", 20, 34, 3, 0),
          bat("wt-i3-b6", "A Dercksen", "lbw b Sharma", 60, 161, 4, 1),
          bat("wt-i3-b7", "K Meso", "not out", 34, 75, 5, 0),
          bat("wt-i3-b8", "C Wyngaard", "not out", 2, 11, 0, 0),
        ],
        bowling: [
          bowl("wt-i3-bw1", "S Rana", "45.0", 112, 1, 9, 1, 0),
          bowl("wt-i3-bw2", "K Gaud", "15.0", 61, 1, 1, 0, 0),
          bowl("wt-i3-bw3", "SG Satghare", "21.0", 50, 1, 3, 0, 0),
          bowl("wt-i3-bw4", "JN Kalita", "18.0", 49, 1, 5, 1, 1),
          bowl("wt-i3-bw5", "DB Sharma", "41.0", 26, 2, 11, 1, 0),
          bowl("wt-i3-bw6", "Shafali Verma", "2.0", 11, 0, 0, 0, 0),
        ],
      },
      {
        id: "indw-saw-test-inn4",
        inningsNumber: 4,
        battingTeamCode: "IND-W",
        battingTeamName: "India Women",
        runs: 103,
        wickets: 6,
        overs: "27.3",
        note: "Target 178",
        extras: { byes: 1, legByes: 0, wides: 1, noBalls: 0, penalty: 0, total: 2 },
        didNotBat: ["SG Satghare", "JN Kalita", "K Gaud"],
        fallOfWickets: [
          "23-1 (Shafali Verma, 2.6)",
          "66-2 (S Mandhana, 11.2)",
          "80-3 (RM Ghosh, 13.4)",
          "81-4 (JI Rodrigues, 14.1)",
          "85-5 (YH Bhatia, 15.4)",
          "88-6 (DB Sharma, 19.2)",
        ],
        fallOfWicketsList: [
          { player: "Shafali Verma", score: "23-1", over: "2.6" },
          { player: "S Mandhana", score: "66-2", over: "11.2" },
          { player: "RM Ghosh", score: "80-3", over: "13.4" },
          { player: "JI Rodrigues", score: "81-4", over: "14.1" },
          { player: "YH Bhatia", score: "85-5", over: "15.4" },
          { player: "DB Sharma", score: "88-6", over: "19.2" },
        ],
        batting: [
          bat("wt-i4-b1", "S Mandhana", "c & b Mlaba", 34, 36, 3, 1),
          bat("wt-i4-b2", "Shafali Verma", "c Meso b Kapp", 8, 7, 0, 0),
          bat("wt-i4-b3", "YH Bhatia", "c Dercksen b Wyngaard", 27, 32, 4, 1),
          bat("wt-i4-b4", "RM Ghosh", "c Siyo b Mlaba", 10, 9, 2, 0),
          bat("wt-i4-b5", "JI Rodrigues", "c Meso b Siyo", 1, 2, 0, 0),
          bat("wt-i4-b6", "H Kaur", "not out", 11, 40, 1, 0),
          bat("wt-i4-b7", "DB Sharma", "c Candler b Mlaba", 0, 12, 0, 0),
          bat("wt-i4-b8", "S Rana", "not out", 10, 27, 2, 0),
        ],
        bowling: [
          bowl("wt-i4-bw1", "M Kapp", "5.0", 27, 1, 1, 0, 0),
          bowl("wt-i4-bw2", "C Wyngaard", "10.0", 35, 1, 1, 0, 0),
          bowl("wt-i4-bw3", "O Siyo", "5.0", 24, 1, 0, 0, 1),
          bowl("wt-i4-bw4", "N Mlaba", "7.3", 16, 3, 3, 0, 0),
        ],
      },
    ],
  }),
  makeSeedMatch({
    id: "sa-w-ind-w-2026-odi-1",
    seriesName: "India Women in South Africa 2026",
    seriesSlug: "ind-w-in-sa-2026",
    gender: "WOMEN",
    matchTitle: "1st ODI",
    format: "ODI",
    teamACode: "IND-W",
    teamAName: "India Women",
    teamBCode: "SA-W",
    teamBName: "South Africa Women",
    venue: "Boland Park, Paarl",
    startTimeIsoInput: "2026-12-16T13:30:00+05:30",
    status: "COMPLETED",
    isLocked: true,
    resultSummary: "India Women won by 80 runs",
    playerOfTheMatch: "Harmanpreet Kaur",
    manOfTheMatch: {
      name: "Harmanpreet Kaur",
      teamCode: "IND-W",
      matchContribution: "110 off 103",
    },
    matchNumber: 1,
    seriesLength: 3,
    isSeriesFinale: false,
    squadDeclared: true,
    teamASquad: IND_W_ODI_SQUAD,
    teamBSquad: SA_W_ODI_SQUAD,
    innings: [
      {
        id: "indw-saw-odi1-inn1",
        inningsNumber: 1,
        battingTeamCode: "IND-W",
        battingTeamName: "India Women",
        runs: 286,
        wickets: 10,
        overs: "48.2",
        note: "Innings Complete",
        extras: {
          byes: 0,
          legByes: 2,
          wides: 8,
          noBalls: 1,
          penalty: 0,
          total: 11,
        },
        fallOfWickets: [
          "0-1 (Pratika Rawal, 0.1)",
          "69-2 (Shafali Verma, 11.5)",
          "75-3 (Smriti Mandhana, 14.1)",
          "149-4 (Jemimah Rodrigues, 25.2)",
          "227-5 (Harmanpreet Kaur, 40.5)",
          "251-6 (Richa Ghosh, 44.4)",
          "254-7 (Prema Rawat, 45.2)",
          "270-8 (Sayali Satghare, 46.2)",
          "275-9 (Shree Charani, 46.6)",
          "286-10 (Deepti Sharma, 48.2)",
        ],
        fallOfWicketsList: [
          { player: "Pratika Rawal", score: "0-1", over: "0.1" },
          { player: "Shafali Verma", score: "69-2", over: "11.5" },
          { player: "Smriti Mandhana", score: "75-3", over: "14.1" },
          { player: "Jemimah Rodrigues", score: "149-4", over: "25.2" },
          { player: "Harmanpreet Kaur", score: "227-5", over: "40.5" },
          { player: "Richa Ghosh", score: "251-6", over: "44.4" },
          { player: "Prema Rawat", score: "254-7", over: "45.2" },
          { player: "Sayali Satghare", score: "270-8", over: "46.2" },
          { player: "Shree Charani", score: "275-9", over: "46.6" },
          { player: "Deepti Sharma", score: "286-10", over: "48.2" },
        ],
        batting: [
          bat("iw-o1-b1", "Pratika Rawal", "b Marizanne Kapp", 0, 1, 0, 0),
          bat("iw-o1-b2", "Smriti Mandhana", "c Anneke Bosch b Caitlin Wyngaard", 40, 40, 7, 0),
          bat("iw-o1-b3", "Shafali Verma", "b Ayabonga Khaka", 31, 36, 6, 0),
          bat("iw-o1-b4", "Harmanpreet Kaur", "c Annerie Dercksen b Nadine de Klerk", 110, 103, 9, 2),
          bat("iw-o1-b5", "Jemimah Rodrigues", "c Sinalo Jafta b Sune Luus", 48, 45, 6, 0),
          bat("iw-o1-b6", "Deepti Sharma", "b Caitlin Wyngaard", 32, 48, 3, 0),
          bat("iw-o1-b7", "Richa Ghosh", "c Anneke Bosch b Marizanne Kapp", 3, 8, 0, 0),
          bat("iw-o1-b8", "Prema Rawat", "b Nadine de Klerk", 1, 2, 0, 0),
          bat("iw-o1-b9", "Sayali Satghare", "run out (Marizanne Kapp)", 5, 4, 1, 0),
          bat("iw-o1-b10", "Shree Charani", "c Annerie Dercksen b Marizanne Kapp", 4, 3, 1, 0),
          bat("iw-o1-b11", "Kranti Gaud", "not out", 1, 1, 0, 0),
        ],
        bowling: [
          bowl("sw-o1-bw1", "Marizanne Kapp", "10.0", 46, 3, 2, 0, 0),
          bowl("sw-o1-bw2", "Caitlin Wyngaard", "9.0", 42, 2, 0, 0, 0),
          bowl("sw-o1-bw3", "Ayabonga Khaka", "7.0", 47, 1, 0, 0, 0),
          bowl("sw-o1-bw4", "Nonkululeko Mlaba", "6.0", 48, 0, 0, 0, 0),
          bowl("sw-o1-bw5", "Nadine de Klerk", "6.2", 47, 2, 0, 0, 0),
          bowl("sw-o1-bw6", "Sune Luus", "6.0", 34, 1, 0, 0, 0),
          bowl("sw-o1-bw7", "Anneke Bosch", "4.0", 20, 0, 0, 0, 0),
        ],
      },
      {
        id: "indw-saw-odi1-inn2",
        inningsNumber: 2,
        battingTeamCode: "SA-W",
        battingTeamName: "South Africa Women",
        runs: 206,
        wickets: 10,
        overs: "44.5",
        note: "Target 287",
        extras: {
          byes: 0,
          legByes: 2,
          wides: 6,
          noBalls: 0,
          penalty: 0,
          total: 8,
        },
        fallOfWickets: [
          "8-1 (Laura Wolvaardt, 0.6)",
          "57-2 (Tazmin Brits, 11.2)",
          "76-3 (Anneke Bosch, 15.2)",
          "83-4 (Marizanne Kapp, 16.4)",
          "102-5 (Sinalo Jafta, 20.6)",
          "103-6 (Annerie Dercksen, 21.4)",
          "112-7 (Nadine de Klerk, 22.6)",
          "179-8 (Caitlin Wyngaard, 37.5)",
          "201-9 (Sune Luus, 43.3)",
          "206-10 (Nonkululeko Mlaba, 44.5)",
        ],
        fallOfWicketsList: [
          { player: "Laura Wolvaardt", score: "8-1", over: "0.6" },
          { player: "Tazmin Brits", score: "57-2", over: "11.2" },
          { player: "Anneke Bosch", score: "76-3", over: "15.2" },
          { player: "Marizanne Kapp", score: "83-4", over: "16.4" },
          { player: "Sinalo Jafta", score: "102-5", over: "20.6" },
          { player: "Annerie Dercksen", score: "103-6", over: "21.4" },
          { player: "Nadine de Klerk", score: "112-7", over: "22.6" },
          { player: "Caitlin Wyngaard", score: "179-8", over: "37.5" },
          { player: "Sune Luus", score: "201-9", over: "43.3" },
          { player: "Nonkululeko Mlaba", score: "206-10", over: "44.5" },
        ],
        batting: [
          bat("sw-o1-b1", "Laura Wolvaardt", "b Sayali Satghare", 8, 6, 2, 0),
          bat("sw-o1-b2", "Tazmin Brits", "lbw b Shree Charani", 15, 28, 2, 0),
          bat("sw-o1-b3", "Anneke Bosch", "lbw b Shree Charani", 42, 45, 5, 2),
          bat("sw-o1-b4", "Sune Luus", "c Kranti Gaud b Shafali Verma", 55, 62, 4, 1),
          bat("sw-o1-b5", "Marizanne Kapp", "c Harleen Deol b Kranti Gaud", 7, 8, 0, 1),
          bat("sw-o1-b6", "Sinalo Jafta", "c Harmanpreet Kaur b Sayali Satghare", 9, 17, 1, 0),
          bat("sw-o1-b7", "Annerie Dercksen", "c Harleen Deol b Prema Rawat", 0, 3, 0, 0),
          bat("sw-o1-b8", "Nadine de Klerk", "b Sayali Satghare", 4, 4, 0, 0),
          bat("sw-o1-b9", "Caitlin Wyngaard", "c Kranti Gaud b Shree Charani", 44, 68, 7, 0),
          bat("sw-o1-b10", "Ayabonga Khaka", "not out", 10, 21, 1, 0),
          bat("sw-o1-b11", "Nonkululeko Mlaba", "run out (Sayali Satghare)", 4, 7, 1, 0),
        ],
        bowling: [
          bowl("iw-o1-bw1", "Sayali Satghare", "10.0", 52, 3, 0, 0, 0),
          bowl("iw-o1-bw2", "Kranti Gaud", "9.0", 44, 1, 0, 0, 0),
          bowl("iw-o1-bw3", "Shree Charani", "9.0", 27, 3, 2, 0, 0),
          bowl("iw-o1-bw4", "Deepti Sharma", "5.0", 37, 0, 0, 0, 0),
          bowl("iw-o1-bw5", "Prema Rawat", "8.5", 30, 1, 0, 0, 0),
          bowl("iw-o1-bw6", "Shafali Verma", "3.0", 14, 1, 0, 0, 0),
        ],
      },
    ],
  }),
  makeSeedMatch({
    id: "sa-w-ind-w-2026-odi-2",
    seriesName: "India Women in South Africa 2026",
    seriesSlug: "ind-w-in-sa-2026",
    gender: "WOMEN",
    matchTitle: "2nd ODI",
    format: "ODI",
    teamACode: "IND-W",
    teamAName: "India Women",
    teamBCode: "SA-W",
    teamBName: "South Africa Women",
    venue: "Newlands, Cape Town",
    startTimeIsoInput: "2026-12-19T13:30:00+05:30",
    status: "COMPLETED",
    isLocked: true,
    resultSummary: "India Women won by 130 runs",
    playerOfTheMatch: "Sayali Satghare",
    manOfTheMatch: {
      name: "Sayali Satghare",
      teamCode: "IND-W",
      matchContribution: "4/43",
    },
    matchNumber: 2,
    seriesLength: 3,
    isSeriesFinale: false,
    squadDeclared: true,
    teamASquad: IND_W_ODI_SQUAD,
    teamBSquad: SA_W_ODI_SQUAD,
    playingXIA: [
      "Pratika Rawal",
      "Smriti Mandhana",
      "Shafali Verma",
      "Harmanpreet Kaur",
      "Jemimah Rodrigues",
      "Richa Ghosh",
      "Deepti Sharma",
      "Sayali Satghare",
      "Kranti Gaud",
      "Prema Rawat",
      "Renuka Singh Thakur",
    ],
    playingXIB: [
      "Laura Wolvaardt",
      "Tazmin Brits",
      "Anneke Bosch",
      "Sune Luus",
      "Marizanne Kapp",
      "Sinalo Jafta",
      "Annerie Dercksen",
      "Nadine de Klerk",
      "Wyngaard",
      "Ayabonga Khaka",
      "Nonkululeko Mlaba",
    ],
    playingXICaptainA: "Harmanpreet Kaur",
    playingXIKeeperA: "Richa Ghosh",
    playingXICaptainB: "Laura Wolvaardt",
    playingXIKeeperB: "Sinalo Jafta",
    innings: [
      {
        id: "indw-saw-odi2-inn1",
        inningsNumber: 1,
        battingTeamCode: "IND-W",
        battingTeamName: "India Women",
        runs: 366,
        wickets: 5,
        overs: "50.0",
        note: "Innings Complete",
        extras: {
          byes: 0,
          legByes: 0,
          wides: 14,
          noBalls: 0,
          penalty: 0,
          total: 14,
        },
        fallOfWickets: [
          "98-1 (Pratika Rawal, 13.5)",
          "107-2 (Smriti Mandhana, 15.3)",
          "229-3 (Shafali Verma, 33.4)",
          "242-4 (Jemimah Rodrigues, 36.2)",
          "357-5 (Harmanpreet Kaur, 48.6)",
        ],
        fallOfWicketsList: [
          { player: "Pratika Rawal", score: "98-1", over: "13.5" },
          { player: "Smriti Mandhana", score: "107-2", over: "15.3" },
          { player: "Shafali Verma", score: "229-3", over: "33.4" },
          { player: "Jemimah Rodrigues", score: "242-4", over: "36.2" },
          { player: "Harmanpreet Kaur", score: "357-5", over: "48.6" },
        ],
        didNotBat: [
          "Prema Rawat",
          "Sayali Satghare",
          "Shree Charani",
          "Kranti Gaud",
        ],
        batting: [
          bat("iw-o2-b1", "Pratika Rawal", "c Sinalo Jafta b Nonkululeko Mlaba", 24, 41, 2, 0),
          bat("iw-o2-b2", "Smriti Mandhana", "c Tazmin Brits b Nonkululeko Mlaba", 66, 46, 12, 1),
          bat("iw-o2-b3", "Shafali Verma", "b Nonkululeko Mlaba", 75, 56, 5, 4),
          bat("iw-o2-b4", "Harmanpreet Kaur", "c & b Marizanne Kapp", 98, 98, 8, 0),
          bat("iw-o2-b5", "Jemimah Rodrigues", "c Marizanne Kapp b Caitlin Wyngaard", 9, 11, 1, 0),
          bat("iw-o2-b6", "Richa Ghosh", "not out", 79, 47, 7, 5),
          bat("iw-o2-b7", "Deepti Sharma", "not out", 1, 1, 0, 0),
        ],
        bowling: [
          bowl("sw-o2-bw1", "Marizanne Kapp", "9.0", 67, 1, 1, 0, 0),
          bowl("sw-o2-bw2", "Caitlin Wyngaard", "8.0", 58, 1, 0, 0, 0),
          bowl("sw-o2-bw3", "Ayabonga Khaka", "7.0", 62, 0, 0, 0, 0),
          bowl("sw-o2-bw4", "Nonkululeko Mlaba", "10.0", 54, 3, 0, 0, 0),
          bowl("sw-o2-bw5", "Nadine de Klerk", "7.0", 55, 0, 0, 0, 0),
          bowl("sw-o2-bw6", "Annerie Dercksen", "6.0", 47, 0, 0, 0, 0),
          bowl("sw-o2-bw7", "Sune Luus", "3.0", 23, 0, 0, 0, 0),
        ],
      },
      {
        id: "indw-saw-odi2-inn2",
        inningsNumber: 2,
        battingTeamCode: "SA-W",
        battingTeamName: "South Africa Women",
        runs: 236,
        wickets: 10,
        overs: "46.0",
        note: "Target 367",
        extras: {
          byes: 0,
          legByes: 4,
          wides: 5,
          noBalls: 0,
          penalty: 0,
          total: 9,
        },
        fallOfWickets: [
          "0-1 (Laura Wolvaardt, 0.1)",
          "16-2 (Tazmin Brits, 2.5)",
          "29-3 (Anneke Bosch, 6.5)",
          "65-4 (Marizanne Kapp, 12.5)",
          "97-5 (Sinalo Jafta, 16.6)",
          "113-6 (Sune Luus, 21.4)",
          "171-7 (Annerie Dercksen, 31.6)",
          "185-8 (Caitlin Wyngaard, 34.5)",
          "225-9 (Nadine de Klerk, 44.3)",
          "236-10 (Nonkululeko Mlaba, 45.6)",
        ],
        fallOfWicketsList: [
          { player: "Laura Wolvaardt", score: "0-1", over: "0.1" },
          { player: "Tazmin Brits", score: "16-2", over: "2.5" },
          { player: "Anneke Bosch", score: "29-3", over: "6.5" },
          { player: "Marizanne Kapp", score: "65-4", over: "12.5" },
          { player: "Sinalo Jafta", score: "97-5", over: "16.6" },
          { player: "Sune Luus", score: "113-6", over: "21.4" },
          { player: "Annerie Dercksen", score: "171-7", over: "31.6" },
          { player: "Caitlin Wyngaard", score: "185-8", over: "34.5" },
          { player: "Nadine de Klerk", score: "225-9", over: "44.3" },
          { player: "Nonkululeko Mlaba", score: "236-10", over: "45.6" },
        ],
        batting: [
          bat("sw-o2-b1", "Laura Wolvaardt", "st Richa Ghosh b Sayali Satghare", 0, 1, 0, 0),
          bat("sw-o2-b2", "Tazmin Brits", "b Sayali Satghare", 9, 10, 1, 0),
          bat("sw-o2-b3", "Anneke Bosch", "b Sayali Satghare", 10, 16, 2, 0),
          bat("sw-o2-b4", "Sune Luus", "b Kranti Gaud", 33, 51, 4, 0),
          bat("sw-o2-b5", "Marizanne Kapp", "lbw b Prema Rawat", 21, 19, 2, 1),
          bat("sw-o2-b6", "Sinalo Jafta", "c Prema Rawat b Sayali Satghare", 22, 15, 2, 2),
          bat("sw-o2-b7", "Annerie Dercksen", "c Kranti Gaud b Shafali Verma", 43, 48, 4, 1),
          bat("sw-o2-b8", "Nadine de Klerk", "b Kranti Gaud", 56, 68, 7, 1),
          bat("sw-o2-b9", "Caitlin Wyngaard", "run out (Prema Rawat)", 6, 8, 0, 0),
          bat("sw-o2-b10", "Ayabonga Khaka", "not out", 18, 33, 3, 0),
          bat("sw-o2-b11", "Nonkululeko Mlaba", "c Kranti Gaud b Deepti Sharma", 9, 7, 2, 0),
        ],
        bowling: [
          bowl("iw-o2-bw1", "Sayali Satghare", "10.0", 43, 4, 1, 0, 0),
          bowl("iw-o2-bw2", "Kranti Gaud", "8.0", 53, 2, 0, 0, 0),
          bowl("iw-o2-bw3", "Shree Charani", "8.0", 48, 0, 1, 0, 0),
          bowl("iw-o2-bw4", "Prema Rawat", "10.0", 35, 1, 1, 0, 0),
          bowl("iw-o2-bw5", "Deepti Sharma", "8.0", 43, 1, 0, 0, 0),
          bowl("iw-o2-bw6", "Shafali Verma", "2.0", 10, 1, 0, 0, 0),
        ],
      },
    ],
  }),
  makeSeedMatch({
    id: "sa-w-ind-w-2026-odi-3",
    seriesName: "India Women in South Africa 2026",
    seriesSlug: "ind-w-in-sa-2026",
    gender: "WOMEN",
    matchTitle: "3rd ODI",
    format: "ODI",
    teamACode: "IND-W",
    teamAName: "India Women",
    teamBCode: "SA-W",
    teamBName: "South Africa Women",
    venue: "Mangaung Oval, Bloemfontein",
    startTimeIsoInput: "2026-12-22T13:30:00+05:30",
    status: "LIVE",
    matchNumber: 3,
    seriesLength: 3,
    isSeriesFinale: true,
    squadDeclared: true,
    teamASquad: IND_W_ODI_SQUAD,
    teamBSquad: SA_W_ODI_SQUAD,
    playingXIA: [
      "Pratika Rawal",
      "Smriti Mandhana",
      "Shafali Verma",
      "Harmanpreet Kaur",
      "Jemimah Rodrigues",
      "Richa Ghosh",
      "Deepti Sharma",
      "Sayali Satghare",
      "Jintimani Kalita",
      "Prema Rawat",
      "Renuka Singh Thakur",
    ],
    playingXIB: [
      "Laura Wolvaardt",
      "Tazmin Brits",
      "Anneke Bosch",
      "Sune Luus",
      "Marizanne Kapp",
      "Yasmeen Khan",
      "Annerie Dercksen",
      "Nadine de Klerk",
      "Wyngaard",
      "Ayabonga Khaka",
      "Nonkululeko Mlaba",
    ],
    playingXICaptainA: "Harmanpreet Kaur",
    playingXIKeeperA: "Richa Ghosh",
    playingXICaptainB: "Laura Wolvaardt",
    playingXIKeeperB: "Yasmeen Khan",
  }),
  makeSeedMatch({
    id: "sa-w-ind-w-2026-t20i-1",
    seriesName: "India Women in South Africa 2026",
    seriesSlug: "ind-w-in-sa-2026",
    gender: "WOMEN",
    matchTitle: "1st T20I",
    format: "T20I",
    teamACode: "IND-W",
    teamAName: "India Women",
    teamBCode: "SA-W",
    teamBName: "South Africa Women",
    venue: "SuperSport Park, Centurion",
    startTimeIsoInput: "2026-12-26T18:30:00+05:30",
    status: "UPCOMING",
    matchNumber: 1,
    seriesLength: 3,
    isSeriesFinale: false,
    squadDeclared: true,
    teamASquad: IND_W_T20I_SQUAD,
    teamBSquad: SA_W_ODI_SQUAD,
  }),
  makeSeedMatch({
    id: "sa-w-ind-w-2026-t20i-2",
    seriesName: "India Women in South Africa 2026",
    seriesSlug: "ind-w-in-sa-2026",
    gender: "WOMEN",
    matchTitle: "2nd T20I",
    format: "T20I",
    teamACode: "IND-W",
    teamAName: "India Women",
    teamBCode: "SA-W",
    teamBName: "South Africa Women",
    venue: "Wanderers Stadium, Johannesburg",
    startTimeIsoInput: "2026-12-29T18:30:00+05:30",
    status: "UPCOMING",
    matchNumber: 2,
    seriesLength: 3,
    isSeriesFinale: false,
    squadDeclared: true,
    teamASquad: IND_W_T20I_SQUAD,
    teamBSquad: SA_W_ODI_SQUAD,
  }),
  makeSeedMatch({
    id: "sa-w-ind-w-2026-t20i-3",
    seriesName: "India Women in South Africa 2026",
    seriesSlug: "ind-w-in-sa-2026",
    gender: "WOMEN",
    matchTitle: "3rd T20I",
    format: "T20I",
    teamACode: "IND-W",
    teamAName: "India Women",
    teamBCode: "SA-W",
    teamBName: "South Africa Women",
    venue: "Willowmoore Park, Benoni",
    startTimeIsoInput: "2026-12-30T18:30:00+05:30",
    status: "UPCOMING",
    matchNumber: 3,
    seriesLength: 3,
    isSeriesFinale: true,
    squadDeclared: true,
    teamASquad: IND_W_T20I_SQUAD,
    teamBSquad: SA_W_ODI_SQUAD,
  }),

  // 4-6. Sri Lanka in India 2026 — Remaining T20Is
  makeSeedMatch({
    id: "sl-ind-2026-t20i-1",
    seriesName: "Sri Lanka in India 2026",
    seriesSlug: "sl-in-ind-2026",
    gender: "MEN",
    matchTitle: "1st T20I",
    format: "T20I",
    teamACode: "IND",
    teamAName: "India",
    teamBCode: "SL",
    teamBName: "Sri Lanka",
    venue: "Saurashtra Cricket Association Stadium, Rajkot",
    startTimeIsoInput: "2026-12-22T19:00:00+05:30",
    status: "UPCOMING",
    squadDeclared: true,
    teamASquad: INDIA_T20I_SQUAD_TEMPLATE,
    teamBSquad: SL_T20I_SQUAD_2026,
    playingXICaptainA: "Shreyas Iyer",
    playingXIKeeperA: "Ishan Kishan",
    playingXICaptainB: "Kusal Mendis",
    playingXIKeeperB: "Kusal Mendis",
  }),
  makeSeedMatch({
    id: "sl-ind-2026-t20i-2",
    seriesName: "Sri Lanka in India 2026",
    seriesSlug: "sl-in-ind-2026",
    gender: "MEN",
    matchTitle: "2nd T20I",
    format: "T20I",
    teamACode: "IND",
    teamAName: "India",
    teamBCode: "SL",
    teamBName: "Sri Lanka",
    venue: "Barabati Stadium, Cuttack",
    startTimeIsoInput: "2026-12-24T19:00:00+05:30",
    status: "UPCOMING",
    squadDeclared: true,
    teamASquad: INDIA_T20I_SQUAD_TEMPLATE,
    teamBSquad: SL_T20I_SQUAD_2026,
    playingXICaptainA: "Shreyas Iyer",
    playingXIKeeperA: "Ishan Kishan",
    playingXICaptainB: "Kusal Mendis",
    playingXIKeeperB: "Kusal Mendis",
  }),
  makeSeedMatch({
    id: "sl-ind-2026-t20i-3",
    seriesName: "Sri Lanka in India 2026",
    seriesSlug: "sl-in-ind-2026",
    gender: "MEN",
    matchTitle: "3rd T20I",
    format: "T20I",
    teamACode: "IND",
    teamAName: "India",
    teamBCode: "SL",
    teamBName: "Sri Lanka",
    venue: "Maharashtra Cricket Association Stadium, Pune",
    startTimeIsoInput: "2026-12-27T19:00:00+05:30",
    status: "UPCOMING",
    squadDeclared: true,
    teamASquad: INDIA_T20I_SQUAD_TEMPLATE,
    teamBSquad: SL_T20I_SQUAD_2026,
    playingXICaptainA: "Shreyas Iyer",
    playingXIKeeperA: "Ishan Kishan",
    playingXICaptainB: "Kusal Mendis",
    playingXIKeeperB: "Kusal Mendis",
  }),

  // 7-9. Zimbabwe in India 2027 (3 ODIs)
  makeSeedMatch({
    id: "zim-ind-2027-odi-1",
    seriesName: "Zimbabwe in India 2027",
    seriesSlug: "zim-in-ind-2027",
    gender: "MEN",
    matchTitle: "1st ODI",
    format: "ODI",
    teamACode: "IND",
    teamAName: "India",
    teamBCode: "ZIM",
    teamBName: "Zimbabwe",
    venue: "Eden Gardens, Kolkata",
    startTimeIsoInput: "2027-01-03T14:00:00+05:30",
    status: "UPCOMING",
    squadDeclared: true,
    teamASquad: ZIM_IN_IND_2027_ODI_SQUADS.indiaOdi1And2,
    teamBSquad: ZIM_IN_IND_2027_ODI_SQUADS.zimbabweOdi,
    playingXICaptainA: "Shreyas Iyer",
    playingXIKeeperA: "Ishan Kishan",
    playingXICaptainB: "Sikandar Raza",
    playingXIKeeperB: "Tadiwanashe Marumani",
  }),
  makeSeedMatch({
    id: "zim-ind-2027-odi-2",
    seriesName: "Zimbabwe in India 2027",
    seriesSlug: "zim-in-ind-2027",
    gender: "MEN",
    matchTitle: "2nd ODI",
    format: "ODI",
    teamACode: "IND",
    teamAName: "India",
    teamBCode: "ZIM",
    teamBName: "Zimbabwe",
    venue: "Rajiv Gandhi International Cricket Stadium, Hyderabad",
    startTimeIsoInput: "2027-01-06T14:00:00+05:30",
    status: "UPCOMING",
    squadDeclared: true,
    teamASquad: ZIM_IN_IND_2027_ODI_SQUADS.indiaOdi1And2,
    teamBSquad: ZIM_IN_IND_2027_ODI_SQUADS.zimbabweOdi,
    playingXICaptainA: "Shreyas Iyer",
    playingXIKeeperA: "Ishan Kishan",
    playingXICaptainB: "Sikandar Raza",
    playingXIKeeperB: "Tadiwanashe Marumani",
  }),
  makeSeedMatch({
    id: "zim-ind-2027-odi-3",
    seriesName: "Zimbabwe in India 2027",
    seriesSlug: "zim-in-ind-2027",
    gender: "MEN",
    matchTitle: "3rd ODI",
    format: "ODI",
    teamACode: "IND",
    teamAName: "India",
    teamBCode: "ZIM",
    teamBName: "Zimbabwe",
    venue: "Wankhede Stadium, Mumbai",
    startTimeIsoInput: "2027-01-09T14:00:00+05:30",
    status: "UPCOMING",
    squadDeclared: true,
    teamASquad: ZIM_IN_IND_2027_ODI_SQUADS.indiaOdi3,
    teamBSquad: ZIM_IN_IND_2027_ODI_SQUADS.zimbabweOdi,
    playingXICaptainA: "Shreyas Iyer",
    playingXIKeeperA: "Ishan Kishan",
    playingXICaptainB: "Sikandar Raza",
    playingXIKeeperB: "Tadiwanashe Marumani",
  }),

  // 10-14. Border-Gavaskar Trophy 2027 (5 Tests)
  makeSeedMatch({
    id: "bgt-2027-test-1",
    seriesName: "Australia in India — Border-Gavaskar Trophy 2027",
    seriesSlug: "bgt-2027",
    gender: "MEN",
    matchTitle: "1st Test",
    format: "Test",
    teamACode: "IND",
    teamAName: "India",
    teamBCode: "AUS",
    teamBName: "Australia",
    venue: "VCA Stadium, Nagpur",
    startTimeIsoInput: "2027-01-21T09:30:00+05:30",
    status: "UPCOMING",
  }),
  makeSeedMatch({
    id: "bgt-2027-test-2",
    seriesName: "Australia in India — Border-Gavaskar Trophy 2027",
    seriesSlug: "bgt-2027",
    gender: "MEN",
    matchTitle: "2nd Test",
    format: "Test",
    teamACode: "IND",
    teamAName: "India",
    teamBCode: "AUS",
    teamBName: "Australia",
    venue: "M. A. Chidambaram Stadium, Chennai",
    startTimeIsoInput: "2027-01-29T09:30:00+05:30",
    status: "UPCOMING",
  }),
  makeSeedMatch({
    id: "bgt-2027-test-3",
    seriesName: "Australia in India — Border-Gavaskar Trophy 2027",
    seriesSlug: "bgt-2027",
    gender: "MEN",
    matchTitle: "3rd Test",
    format: "Test",
    teamACode: "IND",
    teamAName: "India",
    teamBCode: "AUS",
    teamBName: "Australia",
    venue: "ACA Stadium, Guwahati",
    startTimeIsoInput: "2027-02-11T09:30:00+05:30",
    status: "UPCOMING",
  }),
  makeSeedMatch({
    id: "bgt-2027-test-4",
    seriesName: "Australia in India — Border-Gavaskar Trophy 2027",
    seriesSlug: "bgt-2027",
    gender: "MEN",
    matchTitle: "4th Test",
    format: "Test",
    teamACode: "IND",
    teamAName: "India",
    teamBCode: "AUS",
    teamBName: "Australia",
    venue: "JSCA Stadium, Ranchi",
    startTimeIsoInput: "2027-02-19T09:30:00+05:30",
    status: "UPCOMING",
  }),
  makeSeedMatch({
    id: "bgt-2027-test-5",
    seriesName: "Australia in India — Border-Gavaskar Trophy 2027",
    seriesSlug: "bgt-2027",
    gender: "MEN",
    matchTitle: "5th Test",
    format: "Test",
    teamACode: "IND",
    teamAName: "India",
    teamBCode: "AUS",
    teamBName: "Australia",
    venue: "Narendra Modi Stadium, Ahmedabad",
    startTimeIsoInput: "2027-02-27T09:30:00+05:30",
    status: "UPCOMING",
  }),

  // 15-19. ICC Women's Champions Trophy 2027
  makeSeedMatch({
    id: "wct-2027-1",
    seriesName: "ICC Women's Champions Trophy 2027",
    seriesSlug: "womens-ct-2027",
    gender: "WOMEN",
    matchTitle: "Group Match — IND-W vs ENG-W",
    format: "T20I",
    teamACode: "IND-W",
    teamAName: "India Women",
    teamBCode: "ENG-W",
    teamBName: "England Women",
    venue: "Brabourne Stadium, Mumbai",
    startTimeIsoInput: "2027-02-14T19:00:00+05:30",
    status: "UPCOMING",
  }),
  makeSeedMatch({
    id: "wct-2027-2",
    seriesName: "ICC Women's Champions Trophy 2027",
    seriesSlug: "womens-ct-2027",
    gender: "WOMEN",
    matchTitle: "Group Match — IND-W vs NZ-W",
    format: "T20I",
    teamACode: "IND-W",
    teamAName: "India Women",
    teamBCode: "NZ-W",
    teamBName: "New Zealand Women",
    venue: "Brabourne Stadium, Mumbai",
    startTimeIsoInput: "2027-02-16T19:00:00+05:30",
    status: "UPCOMING",
  }),
  makeSeedMatch({
    id: "wct-2027-3",
    seriesName: "ICC Women's Champions Trophy 2027",
    seriesSlug: "womens-ct-2027",
    gender: "WOMEN",
    matchTitle: "Group Match — IND-W vs SA-W",
    format: "T20I",
    teamACode: "IND-W",
    teamAName: "India Women",
    teamBCode: "SA-W",
    teamBName: "South Africa Women",
    venue: "BCA Stadium, Vadodara",
    startTimeIsoInput: "2027-02-20T19:00:00+05:30",
    status: "UPCOMING",
  }),
  makeSeedMatch({
    id: "wct-2027-4",
    seriesName: "ICC Women's Champions Trophy 2027",
    seriesSlug: "womens-ct-2027",
    gender: "WOMEN",
    matchTitle: "Group Match — IND-W vs AUS-W",
    format: "T20I",
    teamACode: "IND-W",
    teamAName: "India Women",
    teamBCode: "AUS-W",
    teamBName: "Australia Women",
    venue: "Brabourne Stadium, Mumbai",
    startTimeIsoInput: "2027-02-23T19:00:00+05:30",
    status: "UPCOMING",
  }),
  makeSeedMatch({
    id: "wct-2027-5",
    seriesName: "ICC Women's Champions Trophy 2027",
    seriesSlug: "womens-ct-2027",
    gender: "WOMEN",
    matchTitle: "Group Match — IND-W vs SL-W",
    format: "T20I",
    teamACode: "IND-W",
    teamAName: "India Women",
    teamBCode: "SL-W",
    teamBName: "Sri Lanka Women",
    venue: "Brabourne Stadium, Mumbai",
    startTimeIsoInput: "2027-02-25T19:00:00+05:30",
    status: "UPCOMING",
  }),

  // 20-25. India Women in Ireland 2027 (3 ODIs + 3 T20Is)
  makeSeedMatch({
    id: "indw-ire-2027-odi-1",
    seriesName: "India Women in Ireland 2027",
    seriesSlug: "ind-w-in-ire-2027",
    gender: "WOMEN",
    matchTitle: "1st ODI",
    format: "ODI",
    teamACode: "IRE-W",
    teamAName: "Ireland Women",
    teamBCode: "IND-W",
    teamBName: "India Women",
    venue: "TBA",
    startTimeIsoInput: "2027-07-19T15:15:00+05:30",
    status: "UPCOMING",
    squadDeclared: false,
  }),
  makeSeedMatch({
    id: "indw-ire-2027-odi-2",
    seriesName: "India Women in Ireland 2027",
    seriesSlug: "ind-w-in-ire-2027",
    gender: "WOMEN",
    matchTitle: "2nd ODI",
    format: "ODI",
    teamACode: "IRE-W",
    teamAName: "Ireland Women",
    teamBCode: "IND-W",
    teamBName: "India Women",
    venue: "TBA",
    startTimeIsoInput: "2027-07-21T15:15:00+05:30",
    status: "UPCOMING",
    squadDeclared: false,
  }),
  makeSeedMatch({
    id: "indw-ire-2027-odi-3",
    seriesName: "India Women in Ireland 2027",
    seriesSlug: "ind-w-in-ire-2027",
    gender: "WOMEN",
    matchTitle: "3rd ODI",
    format: "ODI",
    teamACode: "IRE-W",
    teamAName: "Ireland Women",
    teamBCode: "IND-W",
    teamBName: "India Women",
    venue: "TBA",
    startTimeIsoInput: "2027-07-24T15:15:00+05:30",
    status: "UPCOMING",
    squadDeclared: false,
  }),
  makeSeedMatch({
    id: "indw-ire-2027-t20i-1",
    seriesName: "India Women in Ireland 2027",
    seriesSlug: "ind-w-in-ire-2027",
    gender: "WOMEN",
    matchTitle: "1st T20I",
    format: "T20I",
    teamACode: "IRE-W",
    teamAName: "Ireland Women",
    teamBCode: "IND-W",
    teamBName: "India Women",
    venue: "TBA",
    startTimeIsoInput: "2027-07-27T20:30:00+05:30",
    status: "UPCOMING",
    squadDeclared: false,
  }),
  makeSeedMatch({
    id: "indw-ire-2027-t20i-2",
    seriesName: "India Women in Ireland 2027",
    seriesSlug: "ind-w-in-ire-2027",
    gender: "WOMEN",
    matchTitle: "2nd T20I",
    format: "T20I",
    teamACode: "IRE-W",
    teamAName: "Ireland Women",
    teamBCode: "IND-W",
    teamBName: "India Women",
    venue: "TBA",
    startTimeIsoInput: "2027-07-29T20:30:00+05:30",
    status: "UPCOMING",
    squadDeclared: false,
  }),
  makeSeedMatch({
    id: "indw-ire-2027-t20i-3",
    seriesName: "India Women in Ireland 2027",
    seriesSlug: "ind-w-in-ire-2027",
    gender: "WOMEN",
    matchTitle: "3rd T20I",
    format: "T20I",
    teamACode: "IRE-W",
    teamAName: "Ireland Women",
    teamBCode: "IND-W",
    teamBName: "India Women",
    venue: "TBA",
    startTimeIsoInput: "2027-07-31T20:30:00+05:30",
    status: "UPCOMING",
    squadDeclared: false,
  }),

  // 26-30. ICC Cricket World Cup 2027 (Group Stage)
  makeSeedMatch({
    id: "cwc-2027-1",
    seriesName: "ICC Cricket World Cup 2027",
    seriesSlug: "cwc-2027",
    gender: "MEN",
    matchTitle: "Group Stage — IND vs AUS",
    format: "ODI",
    teamACode: "IND",
    teamAName: "India",
    teamBCode: "AUS",
    teamBName: "Australia",
    venue: "Newlands, Cape Town",
    startTimeIsoInput: "2027-10-07T14:00:00+05:30",
    status: "UPCOMING",
  }),
  makeSeedMatch({
    id: "cwc-2027-2",
    seriesName: "ICC Cricket World Cup 2027",
    seriesSlug: "cwc-2027",
    gender: "MEN",
    matchTitle: "Group Stage — IND vs PAK",
    format: "ODI",
    teamACode: "IND",
    teamAName: "India",
    teamBCode: "PAK",
    teamBName: "Pakistan",
    venue: "Wanderers, Johannesburg",
    startTimeIsoInput: "2027-10-10T14:00:00+05:30",
    status: "UPCOMING",
  }),
  makeSeedMatch({
    id: "cwc-2027-3",
    seriesName: "ICC Cricket World Cup 2027",
    seriesSlug: "cwc-2027",
    gender: "MEN",
    matchTitle: "Group Stage — IND vs AFG",
    format: "ODI",
    teamACode: "IND",
    teamAName: "India",
    teamBCode: "AFG",
    teamBName: "Afghanistan",
    venue: "SuperSport Park, Centurion",
    startTimeIsoInput: "2027-10-14T14:00:00+05:30",
    status: "UPCOMING",
  }),
  makeSeedMatch({
    id: "cwc-2027-4",
    seriesName: "ICC Cricket World Cup 2027",
    seriesSlug: "cwc-2027",
    gender: "MEN",
    matchTitle: "Group Stage — IND vs Qualifier A",
    format: "ODI",
    teamACode: "IND",
    teamAName: "India",
    teamBCode: "Q1",
    teamBName: "Qualifier A",
    venue: "Mangaung Oval, Bloemfontein",
    startTimeIsoInput: "2027-10-17T14:00:00+05:30",
    status: "UPCOMING",
  }),
  makeSeedMatch({
    id: "cwc-2027-5",
    seriesName: "ICC Cricket World Cup 2027",
    seriesSlug: "cwc-2027",
    gender: "MEN",
    matchTitle: "Group Stage — IND vs ZIM",
    format: "ODI",
    teamACode: "IND",
    teamAName: "India",
    teamBCode: "ZIM",
    teamBName: "Zimbabwe",
    venue: "Mosi-oa-Tunya Int'l Cricket Stadium",
    startTimeIsoInput: "2027-10-24T14:00:00+05:30",
    status: "UPCOMING",
  }),
];

/**
 * Idempotent, non-destructive seed helper: writes missing deterministic match IDs
 * AND attaches SL_ODI_SQUAD_2026 / SL_T20I_SQUAD_2026 to the 6 SL vs IND 2026
 * matches whenever `teamBSquadPool` is empty, without touching existing innings,
 * scorecards, or manual edits.
 */
export async function syncOfficialCricketSchedules(
  db: Firestore
): Promise<{
  createdCount: number;
  updatedSquadsCount: number;
  skippedCount: number;
}> {
  const existingSnap = await getDocs(collection(db, "cricket_matches"));
  const existingMap = new Map<string, CricketMatchDoc>();
  for (const d of existingSnap.docs) {
    existingMap.set(d.id, d.data() as CricketMatchDoc);
  }

  const missing = OFFICIAL_SEEDED_CRICKET_MATCHES.filter(
    (m) => !existingMap.has(m.id)
  );

  const CHUNK = 400;
  for (let i = 0; i < missing.length; i += CHUNK) {
    const slice = missing.slice(i, i + CHUNK);
    const batch = writeBatch(db);
    for (const match of slice) {
      batch.set(doc(db, "cricket_matches", match.id), match);
    }
    await batch.commit();
  }

  const slBackfillIds = new Set([
    "sl-ind-2026-odi-1",
    "sl-ind-2026-odi-2",
    "sl-ind-2026-odi-3",
    "sl-ind-2026-t20i-1",
    "sl-ind-2026-t20i-2",
    "sl-ind-2026-t20i-3",
  ]);
  let updatedSquadsCount = 0;
  const backfillBatch = writeBatch(db);
  let backfillOps = 0;

  // Backfill tourKey and tourLabel on all existing Firestore docs without wiping scores or squads
  for (const [docId, existing] of existingMap.entries()) {
    const canonical = resolveCanonicalTour(existing);
    if (
      existing.tourKey !== canonical.tourKey ||
      existing.tourLabel !== canonical.tourLabel
    ) {
      backfillBatch.update(doc(db, "cricket_matches", docId), {
        tourKey: canonical.tourKey,
        tourLabel: canonical.tourLabel,
      });
      backfillOps += 1;
    }
  }

  for (const seed of OFFICIAL_SEEDED_CRICKET_MATCHES) {
    if (!slBackfillIds.has(seed.id)) continue;
    const existing = existingMap.get(seed.id);
    if (!existing) continue;

    const poolBEmpty =
      (!existing.teamBSquadPool || existing.teamBSquadPool.length === 0) &&
      (!existing.teamBSquad || existing.teamBSquad.length === 0);
    if (poolBEmpty && (seed.teamBSquadPool?.length ?? 0) > 0) {
      const clonedB = (seed.teamBSquadPool ?? []).map((m) => ({ ...m }));
      backfillBatch.update(doc(db, "cricket_matches", seed.id), {
        squadDeclared: true,
        teamBSquadPool: clonedB,
        teamBSquad: clonedB,
        ...(existing.playingXICaptainB
          ? {}
          : seed.playingXICaptainB
            ? { playingXICaptainB: seed.playingXICaptainB }
            : {}),
        ...(existing.playingXIKeeperB
          ? {}
          : seed.playingXIKeeperB
            ? { playingXIKeeperB: seed.playingXIKeeperB }
            : {}),
        updatedAt: Date.now(),
      });
      updatedSquadsCount++;
    }
  }

  if (updatedSquadsCount > 0 || backfillOps > 0) {
    await backfillBatch.commit();
  }

  return {
    createdCount: missing.length,
    updatedSquadsCount,
    skippedCount:
      OFFICIAL_SEEDED_CRICKET_MATCHES.length -
      missing.length -
      updatedSquadsCount,
  };
}

/**
 * Force-applies updated squad pool(s) onto an existing match document in
 * Firestore without touching `innings`, scorecards, checkpoints, or status.
 */
export async function forceRefreshMatchSquadPreset(
  db: Firestore,
  matchId: string,
  params: {
    side: "A" | "B";
    presetSquad: MatchSquadMember[];
  }
): Promise<MatchSquadMember[]> {
  const cloned = params.presetSquad.map((m, idx) => ({
    ...m,
    id: `${params.side.toLowerCase()}-preset-${m.id || idx}-${Date.now()}`,
    isPlayingXI: false,
  }));
  const capId = cloned.find((m) => m.isCaptain)?.id ?? "";
  const wkId = cloned.find((m) => m.isWicketkeeper)?.id ?? "";

  if (params.side === "A") {
    await updateDoc(doc(db, "cricket_matches", matchId), {
      squadDeclared: true,
      teamASquadPool: cloned,
      teamASquad: cloned,
      playingXICaptainA: capId,
      playingXIKeeperA: wkId,
      updatedAt: Date.now(),
    });
  } else {
    await updateDoc(doc(db, "cricket_matches", matchId), {
      squadDeclared: true,
      teamBSquadPool: cloned,
      teamBSquad: cloned,
      playingXICaptainB: capId,
      playingXIKeeperB: wkId,
      updatedAt: Date.now(),
    });
  }

  return cloned;
}

/**
 * Force-writes the 6 official SL in IND 2026 fixtures (scorecards + both teams'
 * squads & Playing XIs) to Firestore so stale partial snapshots are replaced,
 * while preserving any team logos already uploaded on those documents.
 */
export async function setMatchVisibility(
  db: Firestore,
  matchId: string,
  hidden: boolean
): Promise<void> {
  await updateDoc(doc(db, "cricket_matches", matchId), {
    isHidden: hidden,
    archived: hidden,
    updatedAt: Date.now(),
  });
}

export async function forceReseedSl2026Matches(
  db: Firestore,
  options?: { forceOverwriteCompleted?: boolean }
): Promise<{ updatedCount: number; skippedCompletedCount: number }> {
  const slMatches = OFFICIAL_SEEDED_CRICKET_MATCHES.filter(
    (m) => m.seriesSlug === "sl-in-ind-2026"
  );
  const batch = writeBatch(db);
  let updatedCount = 0;
  let skippedCompletedCount = 0;

  for (const seed of slMatches) {
    const ref = doc(db, "cricket_matches", seed.id);
    const snap = await getDoc(ref);
    const existing = snap.exists() ? (snap.data() as CricketMatchDoc) : null;
    const isExistingProtected =
      existing &&
      (String(existing.status).toUpperCase() === "COMPLETED" ||
        existing.isLocked === true);

    if (isExistingProtected && !options?.forceOverwriteCompleted) {
      skippedCompletedCount += 1;
      continue;
    }

    batch.set(ref, {
      ...seed,
      ...(existing?.teamALogoUrl ? { teamALogoUrl: existing.teamALogoUrl } : {}),
      ...(existing?.teamBLogoUrl ? { teamBLogoUrl: existing.teamBLogoUrl } : {}),
      updatedAt: Date.now(),
    });
    updatedCount += 1;
  }

  if (updatedCount > 0) {
    await batch.commit();
  }
  return { updatedCount, skippedCompletedCount };
}

export interface SaveFixtureInput {
  id?: string;
  seriesName: string;
  seriesSlug?: string;
  gender?: CricketGender;
  matchTitle: string;
  format: CricketFormat;
  teamACode: string;
  teamAName: string;
  teamALogoUrl?: string;
  teamBCode: string;
  teamBName: string;
  teamBLogoUrl?: string;
  venue: string;
  startTimeInput: string;
  status: CricketMatchStatus;
  isIndiaMatch: boolean;
  liveNote?: string;
  resultSummary?: string;
  tossSummary?: string;
  playerOfTheMatch?: string;
}

export async function saveCricketFixture(
  db: Firestore,
  input: SaveFixtureInput
): Promise<CricketMatchDoc> {
  const seriesName = input.seriesName.trim();
  const matchTitle = input.matchTitle.trim();
  const teamACode = input.teamACode.trim().toUpperCase();
  const teamAName = input.teamAName.trim();
  const teamBCode = input.teamBCode.trim().toUpperCase();
  const teamBName = input.teamBName.trim();
  const venue = input.venue.trim();

  if (!seriesName || !matchTitle || !teamACode || !teamBCode) {
    throw new Error(
      "Series name, match title, and both team codes are required."
    );
  }

  const { startTimeIso, startTimeMs, startTimeDisplayIst } =
    formatIstDisplayFromIso(input.startTimeInput);
  if (!startTimeMs) {
    throw new Error("Provide a valid kickoff date & time (IST).");
  }

  const now = Date.now();
  const docRef = input.id?.trim()
    ? doc(db, "cricket_matches", input.id.trim())
    : doc(collection(db, "cricket_matches"));

  let existing: CricketMatchDoc | null = null;
  if (input.id?.trim()) {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      existing = snap.data() as CricketMatchDoc;
    }
  }

  const autoIndia =
    input.isIndiaMatch ||
    isIndiaCricketMatch({
      isIndiaMatch: false,
      teamACode,
      teamAName: teamAName || teamACode,
      teamBCode,
      teamBName: teamBName || teamBCode,
    });

  const payload: CricketMatchDoc = {
    id: docRef.id,
    seriesName,
    seriesSlug: input.seriesSlug?.trim() || slugifySeriesName(seriesName),
    gender: input.gender ?? existing?.gender ?? "MEN",
    matchTitle,
    format: input.format,
    teamACode,
    teamAName: teamAName || teamACode,
    ...(input.teamALogoUrl?.trim()
      ? { teamALogoUrl: input.teamALogoUrl.trim() }
      : {}),
    teamBCode,
    teamBName: teamBName || teamBCode,
    ...(input.teamBLogoUrl?.trim()
      ? { teamBLogoUrl: input.teamBLogoUrl.trim() }
      : {}),
    venue: venue || "TBA",
    startTimeIso,
    startTimeMs,
    startTimeDisplayIst,
    status: input.status,
    isIndiaMatch: autoIndia,
    ...(input.liveNote?.trim() ? { liveNote: input.liveNote.trim() } : {}),
    ...(input.resultSummary?.trim()
      ? { resultSummary: input.resultSummary.trim() }
      : {}),
    ...(input.tossSummary?.trim()
      ? { tossSummary: input.tossSummary.trim() }
      : {}),
    ...(input.playerOfTheMatch?.trim()
      ? { playerOfTheMatch: input.playerOfTheMatch.trim() }
      : {}),
    ...(input.status === "COMPLETED"
      ? { completedAt: existing?.completedAt ?? now }
      : {}),
    innings: existing?.innings ?? [],
    squadDeclared: existing?.squadDeclared ?? false,
    teamASquad: existing?.teamASquad ?? [],
    teamBSquad: existing?.teamBSquad ?? [],
    teamASquadPool: existing?.teamASquadPool ?? existing?.teamASquad ?? [],
    teamBSquadPool: existing?.teamBSquadPool ?? existing?.teamBSquad ?? [],
    playingXIA: existing?.playingXIA ?? [],
    playingXIB: existing?.playingXIB ?? [],
    ...(existing?.playingXICaptainA
      ? { playingXICaptainA: existing.playingXICaptainA }
      : {}),
    ...(existing?.playingXIKeeperA
      ? { playingXIKeeperA: existing.playingXIKeeperA }
      : {}),
    ...(existing?.playingXICaptainB
      ? { playingXICaptainB: existing.playingXICaptainB }
      : {}),
    ...(existing?.playingXIKeeperB
      ? { playingXIKeeperB: existing.playingXIKeeperB }
      : {}),
    ...(existing?.supportStaffA ? { supportStaffA: existing.supportStaffA } : {}),
    ...(existing?.supportStaffB ? { supportStaffB: existing.supportStaffB } : {}),
    ...(existing?.checkpoints ? { checkpoints: existing.checkpoints } : {}),
    ...(existing?.toss ? { toss: existing.toss } : {}),
    ...(existing?.scoringMode ? { scoringMode: existing.scoringMode } : {}),
    ...(existing?.liveStrip ? { liveStrip: existing.liveStrip } : {}),
    ...(existing?.commentaryFeed ? { commentaryFeed: existing.commentaryFeed } : {}),
    ...(existing?.drsReviews ? { drsReviews: existing.drsReviews } : {}),
    ...(existing?.activeDrs !== undefined ? { activeDrs: existing.activeDrs } : {}),
    ...(existing?.drsHistory ? { drsHistory: existing.drsHistory } : {}),
    ...(existing?.activeSubstituteFielders
      ? { activeSubstituteFielders: existing.activeSubstituteFielders }
      : {}),
    ...(existing?.droppedCatches
      ? { droppedCatches: existing.droppedCatches }
      : {}),
    ...(existing?.matchOfficials ? { matchOfficials: existing.matchOfficials } : {}),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  await setDoc(docRef, payload);
  return payload;
}

export interface BatchSeriesInput {
  seriesName: string;
  format: CricketFormat;
  gender: CricketGender;
  teamACode: string;
  teamAName: string;
  teamALogoUrl?: string;
  teamBCode: string;
  teamBName: string;
  teamBLogoUrl?: string;
  startTimeInput: string;
  matchCount: number;
  intervalDays: number;
  venues: string[];
  isIndiaMatch: boolean;
  replaceExistingInSeries: boolean;
}

export async function createBatchSeriesFixtures(
  db: Firestore,
  input: BatchSeriesInput
): Promise<{ createdCount: number; deletedCount: number; seriesSlug: string }> {
  const seriesName = input.seriesName.trim();
  const teamACode = input.teamACode.trim().toUpperCase();
  const teamAName = input.teamAName.trim() || teamACode;
  const teamBCode = input.teamBCode.trim().toUpperCase();
  const teamBName = input.teamBName.trim() || teamBCode;
  const seriesSlug = slugifySeriesName(seriesName);

  if (!seriesName || !teamACode || !teamBCode) {
    throw new Error("Series name and both team codes are required.");
  }

  const count = Math.min(15, Math.max(1, Math.round(input.matchCount) || 1));
  const intervalDays = Math.max(1, Math.round(input.intervalDays) || 2);
  const { startTimeMs } = formatIstDisplayFromIso(input.startTimeInput);
  if (!startTimeMs) {
    throw new Error("Provide a valid series start date & time (IST).");
  }

  let deletedCount = 0;
  if (input.replaceExistingInSeries) {
    const snap = await getDocs(collection(db, "cricket_matches"));
    const toDelete = snap.docs.filter((d) => {
      const m = d.data() as CricketMatchDoc;
      return (
        getMatchSeriesSlug(m) === seriesSlug ||
        m.seriesName.trim().toLowerCase() === seriesName.toLowerCase()
      );
    });
    if (toDelete.length > 0) {
      const delBatch = writeBatch(db);
      for (const d of toDelete) {
        delBatch.delete(d.ref);
      }
      await delBatch.commit();
      deletedCount = toDelete.length;
    }
  }

  const now = Date.now();
  const addBatch = writeBatch(db);
  const autoIndia =
    input.isIndiaMatch ||
    isIndiaCricketMatch({
      isIndiaMatch: false,
      teamACode,
      teamAName,
      ...(input.teamALogoUrl?.trim()
        ? { teamALogoUrl: input.teamALogoUrl.trim() }
        : {}),
      teamBCode,
      teamBName,
      ...(input.teamBLogoUrl?.trim()
        ? { teamBLogoUrl: input.teamBLogoUrl.trim() }
        : {}),
    });

  for (let i = 0; i < count; i++) {
    const matchMs = startTimeMs + i * intervalDays * 24 * 60 * 60 * 1000;
    const istIso = new Date(matchMs + 5.5 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 16);
    const formatted = formatIstDisplayFromIso(istIso);
    const venue = input.venues[i]?.trim() || input.venues[0]?.trim() || "TBA";
    const docRef = doc(collection(db, "cricket_matches"));

    const matchDoc: CricketMatchDoc = {
      id: docRef.id,
      seriesName,
      seriesSlug,
      gender: input.gender,
      matchTitle: `${i + 1}${i === 0 ? "st" : i === 1 ? "nd" : i === 2 ? "rd" : "th"} ${input.format}`,
      format: input.format,
      teamACode,
      teamAName,
      ...(input.teamALogoUrl?.trim()
        ? { teamALogoUrl: input.teamALogoUrl.trim() }
        : {}),
      teamBCode,
      teamBName,
      ...(input.teamBLogoUrl?.trim()
        ? { teamBLogoUrl: input.teamBLogoUrl.trim() }
        : {}),
      venue,
      startTimeIso: formatted.startTimeIso,
      startTimeMs: formatted.startTimeMs,
      startTimeDisplayIst: formatted.startTimeDisplayIst,
      status: "UPCOMING",
      isIndiaMatch: autoIndia,
      innings: [],
      squadDeclared: false,
      teamASquad: [],
      teamBSquad: [],
      teamASquadPool: [],
      teamBSquadPool: [],
      playingXIA: [],
      playingXIB: [],
      createdAt: now,
      updatedAt: now,
    };

    addBatch.set(docRef, matchDoc);
  }

  await addBatch.commit();
  return { createdCount: count, deletedCount, seriesSlug };
}

export async function saveMatchScorecardSnapshot(
  db: Firestore,
  matchId: string,
  params: {
    status: CricketMatchStatus;
    liveNote: string;
    resultSummary: string;
    tossSummary: string;
    playerOfTheMatch: string;
    manOfTheMatch?: MatchAwardDetails | null;
    playerOfTheSeries?: string;
    manOfTheSeries?: MatchAwardDetails | null;
    matchNumber?: number;
    seriesLength?: number;
    isSeriesFinale?: boolean;
    ballByBallNotes: string;
    innings: MatchInningsSnapshot[];
    teamALogoUrl?: string;
    teamBLogoUrl?: string;
    scoringMode?: LiveScoringMode;
    checkpoints?: MatchCheckpoint[];
    autoSyncDerived?: {
      fow?: boolean;
      powerplays?: boolean;
      partnerships?: boolean;
    };
  }
): Promise<void> {
  const sanitizedInnings: MatchInningsSnapshot[] = params.innings.map(
    (inn, idx) => {
      const ex = inn.extras;
      const b = Math.max(0, Math.round(Number(ex?.byes) || 0));
      const lb = Math.max(0, Math.round(Number(ex?.legByes) || 0));
      const w = Math.max(0, Math.round(Number(ex?.wides) || 0));
      const nb = Math.max(0, Math.round(Number(ex?.noBalls) || 0));
      const p = Math.max(0, Math.round(Number(ex?.penalty) || 0));
      const computedExtrasTotal = deriveInningsExtrasTotal({
        byes: b,
        legByes: lb,
        wides: w,
        noBalls: nb,
        penalty: p,
      });
      const hasExtras = Boolean(ex);

      const cleanBatting: MatchBatterLine[] = (inn.batting ?? []).map(
        (bLine, bIdx) => {
          const validType: DismissalType | undefined = bLine.dismissalType;
          const fielder = (bLine.dismissedByFielder ?? "").trim();
          const fielderIsSub = Boolean(bLine.fielderIsSubstitute);
          const bowler = (bLine.dismissedByBowler ?? "").trim();
          const computedText = formatDismissalLine({
            dismissalType: validType,
            dismissedByFielder: fielder,
            fielderIsSubstitute: fielderIsSub,
            dismissedByBowler: bowler,
            dismissalText: bLine.dismissalText,
            status: bLine.status,
          });
          const forceCAndB =
            validType === "caught_and_bowled" ||
            (validType === "caught" &&
              fielder.length > 0 &&
              bowler.length > 0 &&
              isSameCricketer(fielder, bowler));
          const finalText = forceCAndB
            ? computedText
            : (bLine.dismissalText ?? "").trim() || computedText;
          return {
            id: bLine.id?.trim() || `bat-${idx}-${bIdx}-${Date.now()}`,
            ...(bLine.playerId?.trim() ? { playerId: bLine.playerId.trim() } : {}),
            name: bLine.name.trim(),
            status: finalText || "not out",
            ...(validType ? { dismissalType: validType } : {}),
            ...(fielder ? { dismissedByFielder: fielder } : {}),
            ...(fielderIsSub ? { fielderIsSubstitute: true } : {}),
            ...(bowler ? { dismissedByBowler: bowler } : {}),
            dismissalText: finalText || "not out",
            runs: Math.max(0, Math.round(Number(bLine.runs) || 0)),
            balls: Math.max(0, Math.round(Number(bLine.balls) || 0)),
            fours: Math.max(0, Math.round(Number(bLine.fours) || 0)),
            sixes: Math.max(0, Math.round(Number(bLine.sixes) || 0)),
          };
        }
      );

      const cleanBallLog: MatchOverBallLog[] = (inn.ballLog ?? []).map(
        (log, lIdx) => {
          const penalty = Math.max(0, Math.round(Number(log.penalty) || 0));
          const cleanBatter = (log.batterName ?? "").trim();
          return {
            id: log.id?.trim() || `ball-${idx}-${lIdx}-${Date.now()}`,
            overNumber: Math.max(1, Math.round(Number(log.overNumber) || 1)),
            bowlerName: (log.bowlerName ?? "").trim() || "Bowler",
            ...(cleanBatter ? { batterName: cleanBatter } : {}),
            deliveryKind: log.deliveryKind ?? "legal",
            isLegalBall: Boolean(log.isLegalBall),
            batRuns: Math.max(0, Math.round(Number(log.batRuns) || 0)),
            wides: Math.max(0, Math.round(Number(log.wides) || 0)),
            noBalls: Math.max(0, Math.round(Number(log.noBalls) || 0)),
            byes: Math.max(0, Math.round(Number(log.byes) || 0)),
            legByes: Math.max(0, Math.round(Number(log.legByes) || 0)),
            ...(penalty > 0 ? { penalty } : {}),
            ...(log.isWicket
              ? {
                  isWicket: true,
                  ...(log.dismissalType
                    ? { dismissalType: log.dismissalType }
                    : {}),
                }
              : {}),
          };
        }
      );

      const sanitizedBowling: MatchBowlerLine[] = (inn.bowling ?? []).map(
        (bw, bwIdx) => {
          const maidensVal = Math.max(0, Math.round(Number(bw.maidens) || 0));
          const wmVal = Math.min(
            maidensVal,
            Math.max(0, Math.round(Number(bw.wicketMaidens) || 0))
          );
          return {
            id: bw.id?.trim() || `bowl-${idx}-${bwIdx}-${Date.now()}`,
            name: bw.name.trim(),
            overs: (bw.overs ?? "").trim() || "0.0",
            maidens: maidensVal,
            wicketMaidens: wmVal,
            runs: Math.max(0, Math.round(Number(bw.runs) || 0)),
            wickets: Math.max(0, Math.round(Number(bw.wickets) || 0)),
            noBalls: Math.max(0, Math.round(Number(bw.noBalls) || 0)),
            wides: Math.max(0, Math.round(Number(bw.wides) || 0)),
          };
        }
      );

      const baseSanitized: MatchInningsSnapshot = {
        id: inn.id?.trim() || `inn-${idx + 1}-${Date.now()}`,
        inningsNumber: inn.inningsNumber || idx + 1,
        battingTeamCode: inn.battingTeamCode.trim().toUpperCase(),
        battingTeamName: inn.battingTeamName.trim(),
        runs: Math.max(0, Math.round(Number(inn.runs) || 0)),
        wickets: Math.min(10, Math.max(0, Math.round(Number(inn.wickets) || 0))),
        overs: (inn.overs ?? "").trim() || "0.0",
        note: (inn.note ?? "").trim(),
        ...(hasExtras
          ? {
              extras: {
                byes: b,
                legByes: lb,
                wides: w,
                noBalls: nb,
                penalty: p,
                total: computedExtrasTotal,
              },
            }
          : {}),
        didNotBat: (inn.didNotBat ?? []).map((n) => n.trim()).filter(Boolean),
        fallOfWickets: (inn.fallOfWickets ?? [])
          .map((f) => f.trim())
          .filter(Boolean),
        fallOfWicketsList: sortFallOfWicketsEntries(
          (inn.fallOfWicketsList ?? [])
            .filter((f) => f.player.trim() || f.score.trim())
            .map((f) => ({
              player: f.player.trim(),
              score: f.score.trim(),
              over: f.over.trim(),
            }))
        ),
        powerplays: (inn.powerplays ?? [])
          .filter((pp) => pp.label.trim() || pp.overs.trim())
          .map((pp) => ({
            label: pp.label.trim() || "Mandatory",
            overs: formatPowerplayOversRange(pp.overs),
            runs: Math.max(0, Math.round(Number(pp.runs) || 0)),
          })),
        partnerships: (inn.partnerships ?? [])
          .filter((pt) => pt.batter1Name.trim() || pt.batter2Name.trim())
          .map((pt) =>
            normalizePartnershipEntry(
              pt,
              Boolean(params.autoSyncDerived?.partnerships)
            )
          ),
        batting: cleanBatting,
        bowling: sanitizedBowling,
        ...(cleanBallLog.length > 0 ? { ballLog: cleanBallLog } : {}),
      };

      const shouldSyncFow =
        params.autoSyncDerived?.fow ??
        (baseSanitized.fallOfWicketsList?.length ?? 0) === 0;
      const shouldSyncPp =
        params.autoSyncDerived?.powerplays ??
        (baseSanitized.powerplays?.length ?? 0) === 0;
      const shouldSyncPart =
        params.autoSyncDerived?.partnerships ??
        (baseSanitized.partnerships?.length ?? 0) === 0;

      if (shouldSyncFow && baseSanitized.batting.length > 0) {
        const derivedFow = deriveFallOfWicketsFromInnings(baseSanitized);
        if (derivedFow.length > 0) {
          baseSanitized.fallOfWicketsList = derivedFow;
          baseSanitized.fallOfWickets = derivedFow.map(
            (f) => `${f.score} (${f.player}, ${f.over})`
          );
        }
      }
      if (shouldSyncPp) {
        const derivedPp = derivePowerplaysFromInnings(
          baseSanitized,
          params.checkpoints
        );
        if (derivedPp.length > 0) {
          baseSanitized.powerplays = derivedPp;
        }
      }
      if (shouldSyncPart && baseSanitized.batting.length >= 2) {
        const derivedPart = derivePartnershipsFromInnings(
          baseSanitized,
          baseSanitized.extras,
          { preservePerStandExtras: baseSanitized.partnerships }
        );
        if (derivedPart.length > 0) {
          baseSanitized.partnerships = derivedPart;
        }
      }

      return baseSanitized;
    }
  );

  const now = Date.now();
  const logoUpdates: Record<string, unknown> = {};
  if (typeof params.teamALogoUrl === "string") {
    const clean = params.teamALogoUrl.trim();
    logoUpdates.teamALogoUrl = clean ? clean : deleteField();
  }
  if (typeof params.teamBLogoUrl === "string") {
    const clean = params.teamBLogoUrl.trim();
    logoUpdates.teamBLogoUrl = clean ? clean : deleteField();
  }
  const cleanMotm = sanitizeAwardDetails(params.manOfTheMatch);
  const cleanPots = sanitizeAwardDetails(params.manOfTheSeries);
  const motmLegacyName = cleanMotm?.name || params.playerOfTheMatch.trim();
  const potsLegacyName =
    cleanPots?.name || (params.playerOfTheSeries ?? "").trim();

  await updateDoc(doc(db, "cricket_matches", matchId), {
    status: params.status,
    liveNote: params.liveNote.trim(),
    resultSummary: params.resultSummary.trim(),
    tossSummary: params.tossSummary.trim(),
    playerOfTheMatch: motmLegacyName,
    manOfTheMatch: cleanMotm ? cleanMotm : deleteField(),
    playerOfTheSeries: potsLegacyName ? potsLegacyName : deleteField(),
    manOfTheSeries: cleanPots ? cleanPots : deleteField(),
    ...(typeof params.matchNumber === "number" && params.matchNumber > 0
      ? { matchNumber: Math.round(params.matchNumber) }
      : {}),
    ...(typeof params.seriesLength === "number" && params.seriesLength > 0
      ? { seriesLength: Math.round(params.seriesLength) }
      : {}),
    ...(typeof params.isSeriesFinale === "boolean"
      ? { isSeriesFinale: params.isSeriesFinale }
      : {}),
    ballByBallNotes: params.ballByBallNotes.trim(),
    ...(params.scoringMode ? { scoringMode: params.scoringMode } : {}),
    ...logoUpdates,
    ...(params.status === "COMPLETED" ? { completedAt: now } : {}),
    innings: sanitizedInnings,
    updatedAt: now,
  });
}

export async function saveMatchSquads(
  db: Firestore,
  matchId: string,
  params: {
    squadDeclared: boolean;
    teamASquadPool: MatchSquadMember[];
    teamBSquadPool: MatchSquadMember[];
    playingXIA: string[];
    playingXIB: string[];
    playingXICaptainA: string;
    playingXIKeeperA: string;
    playingXICaptainB: string;
    playingXIKeeperB: string;
    supportStaffA?: MatchSupportStaffMember[];
    supportStaffB?: MatchSupportStaffMember[];
  }
): Promise<void> {
  const cleanPool = (
    list: MatchSquadMember[],
    prefix: string,
    xiSet: Set<string>,
    capIdOrName: string,
    wkIdOrName: string
  ) =>
    list
      .filter((m) => m.name.trim().length > 0)
      .map((m, idx) => {
        const cleanName = m.name.trim();
        const cleanId = m.id?.trim() || `${prefix}-${idx}-${Date.now()}`;
        const cleanAvatar = m.avatarUrl?.trim();
        const cleanBadge = m.roleBadge?.trim();
        const cleanJersey = m.jerseyNumber?.trim();
        return {
          id: cleanId,
          name: cleanName,
          role: m.role.trim() || "Batter",
          ...(cleanJersey ? { jerseyNumber: cleanJersey } : {}),
          ...(cleanAvatar ? { avatarUrl: cleanAvatar } : {}),
          ...(cleanBadge ? { roleBadge: cleanBadge } : {}),
          ...(m.isSubstitute ? { isSubstitute: true } : {}),
          isCaptain: capIdOrName
            ? cleanId === capIdOrName || cleanName === capIdOrName
            : Boolean(m.isCaptain),
          isViceCaptain: Boolean(m.isViceCaptain),
          isWicketkeeper: wkIdOrName
            ? cleanId === wkIdOrName || cleanName === wkIdOrName
            : Boolean(m.isWicketkeeper),
          isPlayingXI: xiSet.has(cleanId) || xiSet.has(cleanName),
        };
      });

  const cleanStaff = (list?: MatchSupportStaffMember[]) =>
    (list ?? [])
      .filter((s) => s.name.trim().length > 0 || s.role.trim().length > 0)
      .map((s) => ({
        name: s.name.trim(),
        role: s.role.trim(),
        ...(s.avatarUrl?.trim() ? { avatarUrl: s.avatarUrl.trim() } : {}),
      }));

  const cleanXiA = Array.from(
    new Set(params.playingXIA.map((n) => n.trim()).filter(Boolean))
  );
  const cleanXiB = Array.from(
    new Set(params.playingXIB.map((n) => n.trim()).filter(Boolean))
  );

  const poolA = cleanPool(
    params.teamASquadPool,
    "sq-a",
    new Set(cleanXiA),
    params.playingXICaptainA.trim(),
    params.playingXIKeeperA.trim()
  );
  const poolB = cleanPool(
    params.teamBSquadPool,
    "sq-b",
    new Set(cleanXiB),
    params.playingXICaptainB.trim(),
    params.playingXIKeeperB.trim()
  );

  await updateDoc(doc(db, "cricket_matches", matchId), {
    squadDeclared: Boolean(params.squadDeclared),
    teamASquadPool: poolA,
    teamBSquadPool: poolB,
    teamASquad: poolA,
    teamBSquad: poolB,
    playingXIA: cleanXiA,
    playingXIB: cleanXiB,
    playingXICaptainA: params.playingXICaptainA.trim(),
    playingXIKeeperA: params.playingXIKeeperA.trim(),
    playingXICaptainB: params.playingXICaptainB.trim(),
    playingXIKeeperB: params.playingXIKeeperB.trim(),
    supportStaffA: cleanStaff(params.supportStaffA),
    supportStaffB: cleanStaff(params.supportStaffB),
    updatedAt: Date.now(),
  });

  // Sync uploaded/saved player portraits into the global canonical Firestore photo registry
  await syncPlayerPhotosToRegistry(db, [...poolA, ...poolB]);
}

export async function syncPlayerPhotosToRegistry(
  db: Firestore,
  members: Array<Pick<MatchSquadMember, "name" | "avatarUrl">>
): Promise<number> {
  const withPhotos = members.filter(
    (m) => m.name?.trim() && m.avatarUrl?.trim()
  );
  if (withPhotos.length === 0) return 0;
  const batch = writeBatch(db);
  const now = Date.now();
  const seen = new Set<string>();
  let count = 0;
  for (const m of withPhotos) {
    const norm = m.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-");
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    batch.set(
      doc(db, "player_photos", norm),
      {
        name: m.name.trim(),
        normalizedName: norm,
        avatarUrl: m.avatarUrl!.trim(),
        updatedAt: now,
      },
      { merge: true }
    );
    count += 1;
  }
  if (count > 0) {
    await batch.commit();
  }
  return count;
}

export async function saveMatchCheckpoints(
  db: Firestore,
  matchId: string,
  checkpoints: MatchCheckpoint[],
  optionalLiveNote?: string
): Promise<void> {
  const sanitized: MatchCheckpoint[] = checkpoints
    .map((cp) => ({
      over: Math.max(0, Number(cp.over) || 0),
      inningsIndex: Math.max(0, Math.round(Number(cp.inningsIndex) || 0)),
      teamScore: (cp.teamScore ?? "").trim(),
      wickets: Math.min(10, Math.max(0, Math.round(Number(cp.wickets) || 0))),
      ...(cp.runRate?.trim() ? { runRate: cp.runRate.trim() } : {}),
      ...(cp.note?.trim() ? { note: cp.note.trim() } : {}),
      updatedAt: cp.updatedAt || new Date().toISOString(),
    }))
    .sort((a, b) => a.inningsIndex - b.inningsIndex || a.over - b.over);

  await updateDoc(doc(db, "cricket_matches", matchId), {
    checkpoints: sanitized,
    ...(optionalLiveNote?.trim() ? { liveNote: optionalLiveNote.trim() } : {}),
    updatedAt: Date.now(),
  });
}

export function formatTossSummaryText(
  teamAName: string,
  teamBName: string,
  winnerSide: "A" | "B",
  decision: "BAT" | "BOWL"
): string {
  const winner = winnerSide === "A" ? teamAName.trim() : teamBName.trim();
  const action = decision === "BAT" ? "bat" : "bowl";
  return `${winner || (winnerSide === "A" ? "Team A" : "Team B")} won the toss and elected to ${action}`;
}

export async function saveMatchLiveCenter(
  db: Firestore,
  matchId: string,
  params: {
    scoringMode?: LiveScoringMode;
    status?: CricketMatchStatus;
    resultSummary?: string;
    completedAt?: number | null;
    teamALogoUrl?: string;
    teamBLogoUrl?: string;
    toss?: MatchTossInfo;
    tossSummary?: string;
    liveStrip?: MatchLiveStrip;
    commentaryFeed?: MatchCommentaryEntry[];
    externalCommentary?: MatchExternalCommentaryItem[];
    drsReviews?: MatchDrsReviews;
    matchOfficials?: MatchOfficialsInfo;
    liveNote?: string;
    ballByBallNotes?: string;
    playerOfTheMatch?: string;
    manOfTheMatch?: MatchAwardDetails | null;
    playerOfTheSeries?: string;
    manOfTheSeries?: MatchAwardDetails | null;
    matchNumber?: number;
    seriesLength?: number;
    isSeriesFinale?: boolean;
    innings?: MatchInningsSnapshot[];
    checkpoints?: MatchCheckpoint[];
    activeSubstituteFielders?: string[];
    droppedCatches?: MatchDroppedCatchEvent[];
    activeCelebration?: MatchCelebrationEvent | null;
    celebrationHistory?: MatchCelebrationEvent[];
    thirdUmpireReview?: MatchThirdUmpireReview | null;
    playingXIA?: string[];
    playingXIB?: string[];
    playingXICaptainA?: string;
    playingXIKeeperA?: string;
    playingXICaptainB?: string;
    playingXIKeeperB?: string;
    teamASquad?: MatchSquadMember[];
    teamBSquad?: MatchSquadMember[];
    concussionSubstitutes?: MatchConcussionSubstitute[];
  }
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: Date.now(),
  };

  if (params.scoringMode) {
    payload.scoringMode = params.scoringMode;
  }
  if (params.status) {
    payload.status = params.status;
  }
  if (typeof params.resultSummary === "string") {
    payload.resultSummary = params.resultSummary.trim();
  }
  if (params.completedAt !== undefined) {
    payload.completedAt =
      params.completedAt === null ? deleteField() : params.completedAt;
  }
  if (typeof params.teamALogoUrl === "string") {
    const clean = params.teamALogoUrl.trim();
    payload.teamALogoUrl = clean ? clean : deleteField();
  }
  if (typeof params.teamBLogoUrl === "string") {
    const clean = params.teamBLogoUrl.trim();
    payload.teamBLogoUrl = clean ? clean : deleteField();
  }

  if (params.toss) {
    payload.toss = {
      winnerSide: params.toss.winnerSide,
      decision: params.toss.decision,
      ...(params.toss.summary?.trim()
        ? { summary: params.toss.summary.trim() }
        : {}),
    };
  }
  if (typeof params.tossSummary === "string") {
    payload.tossSummary = params.tossSummary.trim();
  }
  if (params.liveStrip) {
    const ls = params.liveStrip;
    const mode = params.scoringMode ?? ls.scoringMode;
    payload.liveStrip = {
      ...(mode ? { scoringMode: mode } : {}),
      ...(ls.strikerName?.trim() ? { strikerName: ls.strikerName.trim() } : {}),
      ...(ls.nonStrikerName?.trim()
        ? { nonStrikerName: ls.nonStrikerName.trim() }
        : {}),
      ...(ls.bowlerName?.trim() ? { bowlerName: ls.bowlerName.trim() } : {}),
      recentBalls: (ls.recentBalls ?? [])
        .map((b) => b.trim())
        .filter(Boolean)
        .slice(-12),
      ...(typeof ls.targetRuns === "number" && ls.targetRuns > 0
        ? { targetRuns: Math.round(ls.targetRuns) }
        : {}),
      ...(ls.requiredRunRate?.trim()
        ? { requiredRunRate: ls.requiredRunRate.trim() }
        : {}),
      ...(ls.projectedScore?.trim()
        ? { projectedScore: ls.projectedScore.trim() }
        : {}),
      ...(ls.lastCompletedOverSummary
        ? {
            lastCompletedOverSummary: {
              overNumber: ls.lastCompletedOverSummary.overNumber,
              overRuns: ls.lastCompletedOverSummary.overRuns,
              bowlerRunsInOver: ls.lastCompletedOverSummary.bowlerRunsInOver,
              wicketsInOver: ls.lastCompletedOverSummary.wicketsInOver,
              isMaiden: Boolean(ls.lastCompletedOverSummary.isMaiden),
              isWicketMaiden: Boolean(
                ls.lastCompletedOverSummary.isWicketMaiden
              ),
              bowlerName: ls.lastCompletedOverSummary.bowlerName,
              ...(ls.lastCompletedOverSummary.teamScore
                ? { teamScore: ls.lastCompletedOverSummary.teamScore }
                : {}),
              ...(ls.lastCompletedOverSummary.crr
                ? { crr: ls.lastCompletedOverSummary.crr }
                : {}),
              ...(typeof ls.lastCompletedOverSummary.afterLegalBalls ===
              "number"
                ? {
                    afterLegalBalls:
                      ls.lastCompletedOverSummary.afterLegalBalls,
                  }
                : {}),
              ...(ls.lastCompletedOverSummary.nextBowlerName
                ? { nextBowlerName: ls.lastCompletedOverSummary.nextBowlerName }
                : {}),
            },
          }
        : {}),
      ...(typeof ls.awaitingNextBowler === "boolean"
        ? { awaitingNextBowler: ls.awaitingNextBowler }
        : {}),
      ...(typeof ls.inningsBreakActive === "boolean"
        ? { inningsBreakActive: ls.inningsBreakActive }
        : {}),
      ...(ls.inningsBreakNote?.trim()
        ? { inningsBreakNote: ls.inningsBreakNote.trim() }
        : {}),
      ...(ls.completedMatchSummary?.trim()
        ? { completedMatchSummary: ls.completedMatchSummary.trim() }
        : {}),
      ...(ls.winnerTeamCode?.trim()
        ? { winnerTeamCode: ls.winnerTeamCode.trim() }
        : {}),
      ...(Array.isArray(params.activeSubstituteFielders ?? ls.activeSubstituteFielders)
        ? {
            activeSubstituteFielders: (
              params.activeSubstituteFielders ??
              ls.activeSubstituteFielders ??
              []
            )
              .map((n) => n.trim())
              .filter(Boolean),
          }
        : {}),
    };
  }
  if (Array.isArray(params.activeSubstituteFielders)) {
    payload.activeSubstituteFielders = params.activeSubstituteFielders
      .map((n) => n.trim())
      .filter(Boolean);
  }
  if (Array.isArray(params.droppedCatches)) {
    payload.droppedCatches = params.droppedCatches.slice(0, 60);
  }
  if (params.activeCelebration !== undefined) {
    payload.activeCelebration = params.activeCelebration
      ? sanitizeCelebrationEvent(params.activeCelebration)
      : null;
  }
  if (Array.isArray(params.celebrationHistory)) {
    payload.celebrationHistory = params.celebrationHistory
      .slice(0, 40)
      .map(sanitizeCelebrationEvent);
  }
  if (params.thirdUmpireReview !== undefined) {
    if (!params.thirdUmpireReview) {
      payload.thirdUmpireReview = null;
    } else {
      const tu = params.thirdUmpireReview;
      payload.thirdUmpireReview = {
        status: tu.status,
        ...(tu.reason ? { reason: tu.reason } : {}),
        ...(tu.verdict ? { verdict: tu.verdict } : {}),
        ...(tu.dismissalSummary?.trim()
          ? { dismissalSummary: tu.dismissalSummary.trim() }
          : {}),
        ...(typeof tu.runsAwarded === "number"
          ? { runsAwarded: Math.max(0, Math.round(tu.runsAwarded)) }
          : {}),
        ...(tu.over?.trim() ? { over: tu.over.trim() } : {}),
        ...(tu.batterName?.trim()
          ? { batterName: tu.batterName.trim() }
          : {}),
        ...(tu.bowlerName?.trim()
          ? { bowlerName: tu.bowlerName.trim() }
          : {}),
        ...(tu.fielderName?.trim()
          ? { fielderName: tu.fielderName.trim() }
          : {}),
        updatedAtMs: Number(tu.updatedAtMs) || Date.now(),
      };
    }
  }
  if (params.commentaryFeed) {
    payload.commentaryFeed = params.commentaryFeed
      .filter((c) => c.text.trim().length > 0)
      .slice(0, 80)
      .map((c) => ({
        id: c.id.trim() || `comm-${Date.now()}`,
        over: c.over.trim() || "0.0",
        kind: c.kind,
        text: c.text.trim(),
        createdAt: c.createdAt || new Date().toISOString(),
        ...(typeof c.inningsIndex === "number"
          ? { inningsIndex: Math.max(0, Math.round(c.inningsIndex)) }
          : {}),
        ...(typeof c.afterLegalBalls === "number"
          ? { afterLegalBalls: Math.max(0, Math.round(c.afterLegalBalls)) }
          : {}),
        ...(c.overSummary
          ? {
              overSummary: {
                overNumber: c.overSummary.overNumber,
                overRuns: c.overSummary.overRuns,
                bowlerRunsInOver: c.overSummary.bowlerRunsInOver,
                wicketsInOver: c.overSummary.wicketsInOver,
                isMaiden: Boolean(c.overSummary.isMaiden),
                isWicketMaiden: Boolean(c.overSummary.isWicketMaiden),
                bowlerName: c.overSummary.bowlerName,
                ...(c.overSummary.teamScore
                  ? { teamScore: c.overSummary.teamScore }
                  : {}),
                ...(c.overSummary.crr ? { crr: c.overSummary.crr } : {}),
                ...(typeof c.overSummary.afterLegalBalls === "number"
                  ? { afterLegalBalls: c.overSummary.afterLegalBalls }
                  : {}),
                ...(c.overSummary.nextBowlerName
                  ? { nextBowlerName: c.overSummary.nextBowlerName }
                  : {}),
              },
            }
          : {}),
      }));
  }
  if (Array.isArray(params.externalCommentary)) {
    payload.externalCommentary = params.externalCommentary
      .filter((e) => e.text.trim().length > 0)
      .slice(0, 120)
      .map((e, idx) => ({
        id: e.id.trim() || `ext-${Date.now()}-${idx}`,
        inningsIndex: Math.max(0, Math.round(Number(e.inningsIndex) || 0)),
        over: (e.over ?? "").trim() || "0.0",
        text: e.text.trim(),
        sourceLabel: e.sourceLabel.trim() || "Live Wire",
        kind: e.kind ?? "ball",
        createdAtMs: Number(e.createdAtMs) || Date.now(),
      }));
  }
  if (params.drsReviews) {
    payload.drsReviews = {
      teamA: Math.max(0, Math.round(Number(params.drsReviews.teamA) || 0)),
      teamB: Math.max(0, Math.round(Number(params.drsReviews.teamB) || 0)),
      totalPerTeam: Math.max(
        1,
        Math.round(Number(params.drsReviews.totalPerTeam) || 2)
      ),
    };
  }
  if (params.matchOfficials) {
    const mo = params.matchOfficials;
    payload.matchOfficials = {
      ...(mo.umpires?.trim() ? { umpires: mo.umpires.trim() } : {}),
      ...(mo.tvUmpire?.trim() ? { tvUmpire: mo.tvUmpire.trim() } : {}),
      ...(mo.referee?.trim() ? { referee: mo.referee.trim() } : {}),
      ...(mo.pitchReport?.trim() ? { pitchReport: mo.pitchReport.trim() } : {}),
      ...(mo.weather?.trim() ? { weather: mo.weather.trim() } : {}),
    };
  }
  if (typeof params.liveNote === "string") {
    payload.liveNote = params.liveNote.trim();
  }
  if (typeof params.ballByBallNotes === "string") {
    payload.ballByBallNotes = params.ballByBallNotes.trim();
  }
  if (params.manOfTheMatch !== undefined || typeof params.playerOfTheMatch === "string") {
    const cleanMotm = sanitizeAwardDetails(params.manOfTheMatch);
    const motmLegacyName =
      cleanMotm?.name || (params.playerOfTheMatch ?? "").trim();
    payload.playerOfTheMatch = motmLegacyName;
    payload.manOfTheMatch = cleanMotm ? cleanMotm : deleteField();
  }
  if (params.manOfTheSeries !== undefined || typeof params.playerOfTheSeries === "string") {
    const cleanPots = sanitizeAwardDetails(params.manOfTheSeries);
    const potsLegacyName =
      cleanPots?.name || (params.playerOfTheSeries ?? "").trim();
    payload.playerOfTheSeries = potsLegacyName ? potsLegacyName : deleteField();
    payload.manOfTheSeries = cleanPots ? cleanPots : deleteField();
  }
  if (typeof params.matchNumber === "number" && params.matchNumber > 0) {
    payload.matchNumber = Math.round(params.matchNumber);
  }
  if (typeof params.seriesLength === "number" && params.seriesLength > 0) {
    payload.seriesLength = Math.round(params.seriesLength);
  }
  if (typeof params.isSeriesFinale === "boolean") {
    payload.isSeriesFinale = params.isSeriesFinale;
  }
  if (params.innings) {
    payload.innings = params.innings;
  }
  if (params.checkpoints) {
    payload.checkpoints = params.checkpoints
      .map((cp) => ({
        over: Math.max(0, Number(cp.over) || 0),
        inningsIndex: Math.max(0, Math.round(Number(cp.inningsIndex) || 0)),
        teamScore: (cp.teamScore ?? "").trim(),
        wickets: Math.min(10, Math.max(0, Math.round(Number(cp.wickets) || 0))),
        ...(cp.runRate?.trim() ? { runRate: cp.runRate.trim() } : {}),
        ...(cp.note?.trim() ? { note: cp.note.trim() } : {}),
        updatedAt: cp.updatedAt || new Date().toISOString(),
      }))
      .sort((a, b) => a.inningsIndex - b.inningsIndex || a.over - b.over);
  }

  if (params.playingXIA) {
    payload.playingXIA = params.playingXIA.filter(Boolean).slice(0, 11);
  }
  if (params.playingXIB) {
    payload.playingXIB = params.playingXIB.filter(Boolean).slice(0, 11);
  }
  if (typeof params.playingXICaptainA === "string") {
    payload.playingXICaptainA = params.playingXICaptainA.trim();
  }
  if (typeof params.playingXIKeeperA === "string") {
    payload.playingXIKeeperA = params.playingXIKeeperA.trim();
  }
  if (typeof params.playingXICaptainB === "string") {
    payload.playingXICaptainB = params.playingXICaptainB.trim();
  }
  if (typeof params.playingXIKeeperB === "string") {
    payload.playingXIKeeperB = params.playingXIKeeperB.trim();
  }
  if (params.teamASquad) {
    payload.teamASquad = params.teamASquad;
  }
  if (params.teamBSquad) {
    payload.teamBSquad = params.teamBSquad;
  }
  if (params.concussionSubstitutes !== undefined) {
    payload.concussionSubstitutes = params.concussionSubstitutes.map((cs) => ({
      id: cs.id.trim() || `conc-${Date.now()}`,
      teamSide: cs.teamSide === "B" ? "B" : "A",
      replacedPlayerId: cs.replacedPlayerId.trim(),
      replacedPlayerName: cs.replacedPlayerName.trim(),
      replacementPlayerId: cs.replacementPlayerId.trim(),
      replacementPlayerName: cs.replacementPlayerName.trim(),
      roleCategory: cs.roleCategory,
      refereeApproved: Boolean(cs.refereeApproved),
      allowBowling: Boolean(cs.allowBowling),
      ...(cs.inheritedWarningsOrPenaltyTime?.trim()
        ? {
            inheritedWarningsOrPenaltyTime:
              cs.inheritedWarningsOrPenaltyTime.trim(),
          }
        : {}),
      ...(cs.incidentNote?.trim()
        ? { incidentNote: cs.incidentNote.trim() }
        : {}),
      timestamp: Number(cs.timestamp) || Date.now(),
    }));
  }

  await updateDoc(doc(db, "cricket_matches", matchId), payload);
}

export async function saveTeamNewsItem(
  db: Firestore,
  item: Omit<TeamNewsDoc, "id" | "publishedAt"> & {
    id?: string;
    publishedAt?: number;
  }
): Promise<string> {
  const id = item.id?.trim() || `tnews-${Date.now()}`;
  const docPayload: TeamNewsDoc = {
    id,
    teamSlug: item.teamSlug,
    headline: item.headline.trim(),
    summary: item.summary.trim(),
    category: item.category,
    ...(item.author?.trim() ? { author: item.author.trim() } : {}),
    publishedAt: item.publishedAt ?? Date.now(),
  };
  await setDoc(doc(db, "team_news", id), docPayload, { merge: true });
  return id;
}

export async function deleteTeamNewsItem(
  db: Firestore,
  id: string
): Promise<void> {
  await deleteDoc(doc(db, "team_news", id));
}

export type BallOutcomeToken =
  | "0"
  | "1"
  | "2"
  | "3"
  | "4"
  | "6"
  | "W"
  | "WD"
  | "NB"
  | "B"
  | "LB";

export type RunOutExtraType =
  | "NONE"
  | "BAT"
  | "BYE"
  | "LEG_BYE"
  | "WIDE"
  | "NO_BALL";
export type RunOutEnd = "STRIKER" | "NON_STRIKER";

export interface ApplyBallWicketDetails {
  dismissalType: DismissalType;
  fielder?: string;
  fielderIsSubstitute?: boolean;
  bowler?: string;
  dismissedRole?: "striker" | "nonStriker";
  incomingBatter?: string;
  runOutEnd?: RunOutEnd;
  runOutExtraType?: RunOutExtraType;
  runOutCompletedRuns?: number;
}

export interface ApplyLiveBallInput {
  token: BallOutcomeToken;
  deliveryKind?: LiveDeliveryKind;
  extraRuns?: number;
  batRuns?: number;
  isWicket?: boolean;
  inningsList: MatchInningsSnapshot[];
  inningsIndex: number;
  battingTeamCode: string;
  battingTeamName: string;
  liveStrip: MatchLiveStrip;
  commentaryFeed: MatchCommentaryEntry[];
  wicketDetails?: ApplyBallWicketDetails;
  pushCommentary?: boolean;
  entryId: string;
  nowIso: string;
  format?: CricketFormat;
  oversPerInnings?: number;
  checkpoints?: MatchCheckpoint[];
  autoSyncDerived?: {
    fow?: boolean;
    powerplays?: boolean;
    partnerships?: boolean;
  };
  activeCelebration?: MatchCelebrationEvent | null;
  celebrationHistory?: MatchCelebrationEvent[];
  celebrationDismissAfterBalls?: 1 | 2;
  activeDrs?: MatchDrsReviewEvent | null;
  teamACode?: string;
  teamAName?: string;
  teamBCode?: string;
  teamBName?: string;
  matchStatus?: CricketMatchStatus;
  nowMs?: number;
  nextBowlerName?: string;
  allowQuotaOverride?: boolean;
  allowCompletedOverride?: boolean;
}

export interface ApplyLiveBallResult {
  inningsList: MatchInningsSnapshot[];
  liveStrip: MatchLiveStrip;
  commentaryFeed: MatchCommentaryEntry[];
  liveNote: string;
  ballLabel: string;
  activeCelebration: MatchCelebrationEvent | null;
  celebrationHistory: MatchCelebrationEvent[];
  completedOver: boolean;
  completedOverSummary: MatchLastCompletedOverSummary | null;
  nextInningsIndex: number;
  inningsCompleted: boolean;
  inningsBreakTriggered: boolean;
  matchCompleted: boolean;
  nextStatus?: CricketMatchStatus;
  resultSummary?: string;
  winnerTeamCode?: string;
}

const CELEBRATION_PRIORITY: Record<MatchCelebrationKind, number> = {
  DOUBLE_HAT_TRICK: 1,
  HAT_TRICK: 2,
  SIX_SIXES_OVER: 3,
  SIX_FOURS_OVER: 4,
  FIVE_SIXES: 5,
  FOUR_SIXES: 6,
  SIX_HAT_TRICK: 7,
  ON_HAT_TRICK: 8,
  DOUBLE_CENTURY: 9,
  FIVE_FOR: 10,
  ONE_FIFTY: 11,
  CENTURY: 12,
  THREE_FOR: 13,
  FIFTY: 14,
  WICKET: 15,
  MILESTONE_NOTE: 16,
};

const BOWLER_HAT_TRICK_ELIGIBLE_DISMISSALS = new Set<DismissalType>([
  "bowled",
  "caught",
  "caught_and_bowled",
  "lbw",
  "stumped",
  "hit_wicket",
]);

export function detectStreakCelebrations(
  inningsList: MatchInningsSnapshot[],
  teamACode: string,
  seenKeys: Set<string>,
  nowMs: number
): MatchCelebrationEvent[] {
  const results: MatchCelebrationEvent[] = [];
  const teamAUpper = teamACode.trim().toUpperCase();

  // Cross-innings eligible bowler wicket streak (same match, same bowler)
  const bowlerWicketStreak = new Map<string, number>();

  // Find the last non-empty innings that just received a delivery
  let activeInnIdx = -1;
  for (let i = inningsList.length - 1; i >= 0; i--) {
    if ((inningsList[i]?.ballLog?.length ?? 0) > 0) {
      activeInnIdx = i;
      break;
    }
  }
  if (activeInnIdx < 0) return results;

  for (let innIdx = 0; innIdx <= activeInnIdx; innIdx++) {
    const inn = inningsList[innIdx];
    const log = inn?.ballLog ?? [];
    if (log.length === 0) continue;

    const isTeamABatting =
      inn.battingTeamCode.trim().toUpperCase() === teamAUpper;
    const batSide: "A" | "B" = isTeamABatting ? "A" : "B";
    const bowlSide: "A" | "B" = isTeamABatting ? "B" : "A";

    const batterSixStreak = new Map<string, number>();
    const batterFourInOver = new Map<string, { over: number; count: number }>();

    for (let bi = 0; bi < log.length; bi++) {
      const bl = log[bi];
      const isFinalBallOfMatch = innIdx === activeInnIdx && bi === log.length - 1;
      const batterName = (bl.batterName ?? "").trim();
      const bowlerName = (bl.bowlerName ?? "").trim();
      const normBatter = batterName.toLowerCase();
      const normBowler = bowlerName.toLowerCase();

      // 1) Consecutive Sixes (across overs) & Six Fours in an Over (strict single-over)
      const facedDelivery =
        bl.deliveryKind === "legal" ||
        bl.deliveryKind === "bye" ||
        bl.deliveryKind === "leg_bye" ||
        bl.deliveryKind === "no_ball";

      if (batterName && facedDelivery) {
        if (bl.batRuns === 6) {
          const nextSix = (batterSixStreak.get(normBatter) ?? 0) + 1;
          batterSixStreak.set(normBatter, nextSix);
          batterFourInOver.set(normBatter, { over: bl.overNumber, count: 0 });

          if (isFinalBallOfMatch && nextSix >= 3) {
            const kind: MatchCelebrationKind =
              nextSix >= 6
                ? "SIX_SIXES_OVER"
                : nextSix === 5
                  ? "FIVE_SIXES"
                  : nextSix === 4
                    ? "FOUR_SIXES"
                    : "SIX_HAT_TRICK";
            const label =
              nextSix >= 6
                ? "SIX SIXES IN AN OVER"
                : nextSix === 5
                  ? "FIVE SIXES"
                  : nextSix === 4
                    ? "FOUR SIXES"
                    : "HAT-TRICK SIXES";
            const key = `streak-six-${innIdx}-${normBatter.replace(/[^a-z0-9]+/g, "-")}-${nextSix}-${bl.id}`;
            if (!seenKeys.has(key)) {
              seenKeys.add(key);
              results.push({
                id: `cel-${key}-${nowMs}`,
                key,
                kind,
                teamSide: batSide,
                playerName: batterName,
                statLine: `${nextSix} consecutive sixes!`,
                over: inn.overs,
                subtext: label,
                triggeredAtMs: nowMs,
                dismissAfterBalls: 2,
              });
            }
          }
        } else if (bl.batRuns === 4) {
          batterSixStreak.set(normBatter, 0);
          const prevFour = batterFourInOver.get(normBatter);
          const nextFourCount =
            prevFour && prevFour.over === bl.overNumber ? prevFour.count + 1 : 1;
          batterFourInOver.set(normBatter, {
            over: bl.overNumber,
            count: nextFourCount,
          });
          // Strict single-over gate: ONLY fire at exactly 6 consecutive fours in the same over
          if (isFinalBallOfMatch && nextFourCount === 6) {
            const key = `streak-four-over-${innIdx}-${normBatter.replace(/[^a-z0-9]+/g, "-")}-ov${bl.overNumber}`;
            if (!seenKeys.has(key)) {
              seenKeys.add(key);
              results.push({
                id: `cel-${key}-${nowMs}`,
                key,
                kind: "SIX_FOURS_OVER",
                teamSide: batSide,
                playerName: batterName,
                statLine: `6 fours in over ${bl.overNumber}!`,
                over: inn.overs,
                subtext: "SIX FOURS IN AN OVER",
                triggeredAtMs: nowMs,
                dismissAfterBalls: 2,
              });
            }
          }
        } else {
          batterSixStreak.set(normBatter, 0);
          batterFourInOver.set(normBatter, { over: bl.overNumber, count: 0 });
        }
      }

      // 2) Hat-Trick Wickets & On-Hat-Trick Alert (strict cricket rules)
      // Wides and no-balls do NOT break the streak; non-bowler dismissals do NOT reset it.
      if (bowlerName) {
        const isExtraNoLegal =
          bl.deliveryKind === "wide" ||
          bl.deliveryKind === "no_ball" ||
          bl.deliveryKind === "wide_no_ball_override";
        const isEligibleWicket = Boolean(
          bl.isWicket &&
            bl.dismissalType &&
            BOWLER_HAT_TRICK_ELIGIBLE_DISMISSALS.has(bl.dismissalType)
        );
        const isNonBowlerWicket = Boolean(
          bl.isWicket &&
            (!bl.dismissalType ||
              !BOWLER_HAT_TRICK_ELIGIBLE_DISMISSALS.has(bl.dismissalType))
        );

        if (isEligibleWicket) {
          const nextHt = (bowlerWicketStreak.get(normBowler) ?? 0) + 1;
          bowlerWicketStreak.set(normBowler, nextHt);

          if (isFinalBallOfMatch && nextHt >= 2) {
            const kind: MatchCelebrationKind =
              nextHt >= 4
                ? "DOUBLE_HAT_TRICK"
                : nextHt === 3
                  ? "HAT_TRICK"
                  : "ON_HAT_TRICK";
            const label =
              nextHt >= 4
                ? "DOUBLE HAT-TRICK"
                : nextHt === 3
                  ? "HAT-TRICK"
                  : "ON HAT-TRICK";
            const key = `streak-ht-${normBowler.replace(/[^a-z0-9]+/g, "-")}-${nextHt}-${bl.id}`;
            if (!seenKeys.has(key)) {
              seenKeys.add(key);
              results.push({
                id: `cel-${key}-${nowMs}`,
                key,
                kind,
                teamSide: bowlSide,
                playerName: bowlerName,
                statLine: `${nextHt} consecutive wickets!`,
                over: inn.overs,
                subtext: label,
                triggeredAtMs: nowMs,
                dismissAfterBalls: 2,
              });
            }
          }
        } else if (!isExtraNoLegal && !isNonBowlerWicket && bl.isLegalBall) {
          // Legal dot/run delivery breaks the bowler's wicket streak
          bowlerWicketStreak.set(normBowler, 0);
        }
      }
    }
  }

  return results;
}

export function sanitizeCelebrationEvent(
  ev: MatchCelebrationEvent
): MatchCelebrationEvent {
  const dismissAfter = ev.dismissAfterBalls === 1 ? 1 : 2;
  return {
    id: ev.id.trim() || `cel-${Date.now()}`,
    key: ev.key.trim() || ev.id.trim() || `cel-${Date.now()}`,
    kind: ev.kind,
    teamSide: ev.teamSide === "B" ? "B" : "A",
    playerName: ev.playerName.trim() || "Player",
    statLine: ev.statLine.trim(),
    ...(ev.over?.trim() ? { over: ev.over.trim() } : {}),
    ...(ev.subtext?.trim() ? { subtext: ev.subtext.trim() } : {}),
    triggeredAtMs: Number(ev.triggeredAtMs) || Date.now(),
    ...(typeof ev.triggeredAtLegalBalls === "number"
      ? { triggeredAtLegalBalls: Math.max(0, Math.round(ev.triggeredAtLegalBalls)) }
      : {}),
    dismissAfterBalls: dismissAfter,
    ...(typeof ev.expiresAtMs === "number"
      ? { expiresAtMs: Math.round(ev.expiresAtMs) }
      : {}),
  };
}

export function isCelebrationExpired(
  event: MatchCelebrationEvent,
  currentLegalBalls?: number,
  nowMs?: number
): boolean {
  const ballLimit = event.dismissAfterBalls === 1 ? 1 : 2;
  if (
    typeof event.triggeredAtLegalBalls === "number" &&
    typeof currentLegalBalls === "number" &&
    currentLegalBalls >= event.triggeredAtLegalBalls &&
    currentLegalBalls - event.triggeredAtLegalBalls >= ballLimit
  ) {
    return true;
  }
  if (
    typeof event.expiresAtMs === "number" &&
    typeof nowMs === "number" &&
    nowMs >= event.expiresAtMs
  ) {
    return true;
  }
  return false;
}

export function detectScorecardCelebrations(
  prevMatch: Pick<
    CricketMatchDoc,
    "teamACode" | "teamBCode" | "innings" | "activeCelebration" | "celebrationHistory"
  >,
  nextMatch: Pick<CricketMatchDoc, "teamACode" | "teamBCode" | "innings">
): MatchCelebrationEvent[] {
  const seenKeys = new Set<string>();
  for (const item of prevMatch.celebrationHistory ?? []) {
    if (item.key) seenKeys.add(item.key);
  }
  if (prevMatch.activeCelebration?.key) {
    seenKeys.add(prevMatch.activeCelebration.key);
  }

  const nowMs = Date.now();
  const detected: MatchCelebrationEvent[] = [];
  const teamAUpper = (nextMatch.teamACode || prevMatch.teamACode || "").trim().toUpperCase();

  (nextMatch.innings ?? []).forEach((nextInn, innIdx) => {
    const prevInn = prevMatch.innings?.[innIdx];
    const isTeamABatting =
      nextInn.battingTeamCode.trim().toUpperCase() === teamAUpper;
    const batSide: "A" | "B" = isTeamABatting ? "A" : "B";
    const bowlSide: "A" | "B" = isTeamABatting ? "B" : "A";

    for (const nextBat of nextInn.batting ?? []) {
      const cleanName = (nextBat.name ?? "").trim();
      if (!cleanName) continue;
      const normKey = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const prevBat = prevInn?.batting.find((b) =>
        isSameCricketer(b.name, cleanName)
      );
      const prevRuns = prevBat?.runs ?? 0;
      const nextRuns = nextBat.runs ?? 0;

      const batMilestones: {
        threshold: number;
        kind: MatchCelebrationKind;
        subtext: string;
      }[] = [
        { threshold: 200, kind: "DOUBLE_CENTURY", subtext: "Double Century!" },
        { threshold: 150, kind: "ONE_FIFTY", subtext: "150 Milestone!" },
        { threshold: 100, kind: "CENTURY", subtext: "Century!" },
        { threshold: 50, kind: "FIFTY", subtext: "Half-Century!" },
      ];

      for (const m of batMilestones) {
        const key = `bat-${innIdx}-${normKey}-${m.threshold}`;
        if (prevRuns < m.threshold && nextRuns >= m.threshold && !seenKeys.has(key)) {
          seenKeys.add(key);
          detected.push({
            id: `cel-${key}-${nowMs}-${detected.length}`,
            key,
            kind: m.kind,
            teamSide: batSide,
            playerName: cleanName,
            statLine: `${nextRuns}${nextBat.dismissalType === "not_out" || !nextBat.dismissalType ? "*" : ""} (${nextBat.balls})`,
            over: nextInn.overs,
            subtext: `${m.subtext} • ${nextBat.fours}×4, ${nextBat.sixes}×6`,
            triggeredAtMs: nowMs,
            dismissAfterBalls: 2,
          });
          break;
        }
      }

      const prevIsOut = Boolean(
        prevBat &&
          ((prevBat.dismissalType && prevBat.dismissalType !== "not_out") ||
            (prevBat.status &&
              prevBat.status.trim().toLowerCase() !== "not out" &&
              !prevBat.status.trim().toLowerCase().includes("retired hurt")))
      );
      const nextIsOut = Boolean(
        (nextBat.dismissalType &&
          nextBat.dismissalType !== "not_out" &&
          nextBat.dismissalType !== "retired_hurt") ||
          (!nextBat.dismissalType &&
            nextBat.status &&
            nextBat.status.trim().toLowerCase() !== "not out" &&
            !nextBat.status.trim().toLowerCase().includes("retired hurt"))
      );
      const wicketKey = `wicket-${innIdx}-${normKey}`;
      if (!prevIsOut && nextIsOut && !seenKeys.has(wicketKey)) {
        seenKeys.add(wicketKey);
        const dismissalLabel = formatDismissalDisplay(nextBat);
        detected.push({
          id: `cel-${wicketKey}-${nowMs}-${detected.length}`,
          key: wicketKey,
          kind: "WICKET",
          teamSide: bowlSide,
          playerName: cleanName,
          statLine: `${nextRuns} (${nextBat.balls}) • ${dismissalLabel}`,
          over: nextInn.overs,
          subtext: `${nextInn.battingTeamCode} ${nextInn.runs}/${nextInn.wickets} (${nextInn.overs} ov)`,
          triggeredAtMs: nowMs,
          dismissAfterBalls: 2,
        });
      }
    }

    for (const nextBowl of nextInn.bowling ?? []) {
      const cleanName = (nextBowl.name ?? "").trim();
      if (!cleanName) continue;
      const normKey = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const prevBowl = prevInn?.bowling.find((bw) =>
        isSameCricketer(bw.name, cleanName)
      );
      const prevW = prevBowl?.wickets ?? 0;
      const nextW = nextBowl.wickets ?? 0;

      if (prevW < 5 && nextW >= 5) {
        const key = `bowl-${innIdx}-${normKey}-5w`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          detected.push({
            id: `cel-${key}-${nowMs}-${detected.length}`,
            key,
            kind: "FIVE_FOR",
            teamSide: bowlSide,
            playerName: cleanName,
            statLine: `${nextBowl.wickets}-${nextBowl.runs} (${nextBowl.overs} ov)`,
            over: nextInn.overs,
            subtext: "5-Wicket Haul!",
            triggeredAtMs: nowMs,
            dismissAfterBalls: 2,
          });
        }
      } else if (prevW < 3 && nextW >= 3) {
        const key = `bowl-${innIdx}-${normKey}-3w`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          detected.push({
            id: `cel-${key}-${nowMs}-${detected.length}`,
            key,
            kind: "THREE_FOR",
            teamSide: bowlSide,
            playerName: cleanName,
            statLine: `${nextBowl.wickets}-${nextBowl.runs} (${nextBowl.overs} ov)`,
            over: nextInn.overs,
            subtext: "3-Wicket Spell!",
            triggeredAtMs: nowMs,
            dismissAfterBalls: 2,
          });
        }
      }
    }
  });

  const streakEvents = detectStreakCelebrations(
    nextMatch.innings ?? [],
    nextMatch.teamACode || prevMatch.teamACode || "",
    seenKeys,
    nowMs
  );
  detected.push(...streakEvents);

  return detected.sort(
    (a, b) => CELEBRATION_PRIORITY[a.kind] - CELEBRATION_PRIORITY[b.kind]
  );
}

export function reconcileCelebrationLifecycle(params: {
  activeCelebration?: MatchCelebrationEvent | null;
  celebrationHistory?: MatchCelebrationEvent[];
  currentLegalBalls?: number;
  nowMs: number;
  newEvents?: MatchCelebrationEvent[];
  activeDrs?: MatchDrsReviewEvent | null;
}): {
  activeCelebration: MatchCelebrationEvent | null;
  celebrationHistory: MatchCelebrationEvent[];
} {
  let history = [...(params.celebrationHistory ?? [])];
  const appendHistory = (ev: MatchCelebrationEvent) => {
    const clean = sanitizeCelebrationEvent(ev);
    if (!history.some((h) => h.id === clean.id || h.key === clean.key)) {
      history = [clean, ...history].slice(0, 40);
    }
  };

  let current = params.activeCelebration ?? null;
  if (
    current &&
    isCelebrationExpired(current, params.currentLegalBalls, params.nowMs)
  ) {
    appendHistory(current);
    current = null;
  }

  const incoming = params.newEvents ?? [];
  if (incoming.length > 0) {
    const isDrsInReview =
      (params.activeDrs?.status ?? params.activeDrs?.outcome) === "IN_REVIEW";
    if (isDrsInReview) {
      // Never overwrite or crowd an active IN_REVIEW DRS banner; record in history.
      for (const ev of incoming) {
        appendHistory(ev);
      }
    } else {
      if (current) {
        appendHistory(current);
      }
      current = sanitizeCelebrationEvent(incoming[0]);
      for (const extra of incoming.slice(1)) {
        appendHistory(extra);
      }
    }
  }

  return {
    activeCelebration: current ? sanitizeCelebrationEvent(current) : null,
    celebrationHistory: history,
  };
}

function cloneInningsSnapshot(inn: MatchInningsSnapshot): MatchInningsSnapshot {
  return {
    ...inn,
    extras: inn.extras
      ? { ...inn.extras }
      : { byes: 0, legByes: 0, wides: 0, noBalls: 0, penalty: 0, total: 0 },
    didNotBat: [...(inn.didNotBat ?? [])],
    fallOfWickets: [...(inn.fallOfWickets ?? [])],
    fallOfWicketsList: (inn.fallOfWicketsList ?? []).map((f) => ({ ...f })),
    powerplays: (inn.powerplays ?? []).map((p) => ({ ...p })),
    partnerships: (inn.partnerships ?? []).map((p) => ({ ...p })),
    batting: (inn.batting ?? []).map((b) => ({ ...b })),
    bowling: (inn.bowling ?? []).map((bw) => ({ ...bw })),
    ...(inn.ballLog ? { ballLog: inn.ballLog.map((bl) => ({ ...bl })) } : {}),
  };
}

export function applyLiveBallToMatchState(
  input: ApplyLiveBallInput
): ApplyLiveBallResult {
  const {
    token,
    inningsIndex,
    battingTeamCode,
    battingTeamName,
    wicketDetails,
    pushCommentary = true,
    entryId,
    nowIso,
  } = input;

  const list = input.inningsList.map(cloneInningsSnapshot);
  const safeIdx = Math.max(0, inningsIndex);
  const isLimitedOvers = (input.format ?? "").trim().toUpperCase() !== "TEST";
  if (isLimitedOvers && safeIdx > 1) {
    throw new Error(
      "Limited-overs matches (ODI / T20 / IPL) only allow 2 innings."
    );
  }
  const maxInningsOvers = getMaxInningsOvers(
    input.format,
    input.oversPerInnings
  );
  const maxInningsBalls = maxInningsOvers > 0 ? maxInningsOvers * 6 : 0;

  while (list.length <= safeIdx) {
    const num = list.length + 1;
    list.push({
      id: `inn-${num}-${battingTeamCode.toLowerCase()}`,
      inningsNumber: num,
      battingTeamCode,
      battingTeamName: battingTeamName || battingTeamCode,
      runs: 0,
      wickets: 0,
      overs: "0.0",
      note: `${num === 1 ? "1st" : num === 2 ? "2nd" : `${num}th`} Innings`,
      extras: { byes: 0, legByes: 0, wides: 0, noBalls: 0, penalty: 0, total: 0 },
      didNotBat: [],
      fallOfWickets: [],
      fallOfWicketsList: [],
      powerplays: [],
      partnerships: [],
      batting: [],
      bowling: [],
    });
  }

  const inn = list[safeIdx];
  const preTargetRuns =
    safeIdx === 1
      ? input.liveStrip.targetRuns && input.liveStrip.targetRuns > 0
        ? input.liveStrip.targetRuns
        : list[0]
          ? list[0].runs + 1
          : 0
      : 0;

  if (!input.allowCompletedOverride) {
    if (input.matchStatus === "COMPLETED") {
      throw new Error(
        "Match is completed. Toggle 'Reopen / Override' to record additional balls."
      );
    }
    const existingBalls = oversStringToTotalBalls(inn.overs);
    if (
      inn.wickets >= 10 ||
      (maxInningsBalls > 0 && existingBalls >= maxInningsBalls)
    ) {
      throw new Error(
        `Innings #${inn.inningsNumber} is already complete (${inn.overs} ov). Switch innings or enable 'Reopen / Override'.`
      );
    }
    if (safeIdx === 1 && preTargetRuns > 0 && inn.runs >= preTargetRuns) {
      throw new Error(
        `Target (${preTargetRuns}) already reached — match completed. Toggle 'Reopen / Override' to edit.`
      );
    }
  }
  const extras = inn.extras ?? {
    byes: 0,
    legByes: 0,
    wides: 0,
    noBalls: 0,
    penalty: 0,
    total: 0,
  };

  let striker = (input.liveStrip.strikerName ?? "").trim();
  let nonStriker = (input.liveStrip.nonStrikerName ?? "").trim();
  const bowlerName = (
    wicketDetails?.bowler?.trim() ||
    input.liveStrip.bowlerName ||
    ""
  ).trim();

  const ensureBatterRow = (playerName: string): MatchBatterLine | null => {
    if (!playerName) return null;
    let row = inn.batting.find(
      (b) => b.name.toLowerCase() === playerName.toLowerCase()
    );
    if (!row) {
      row = {
        id: `bat-${inn.inningsNumber}-${inn.batting.length}-${playerName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")}`,
        name: playerName,
        status: "not out",
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        dismissalType: "not_out",
        dismissalText: "not out",
      };
      inn.batting.push(row);
    }
    return row;
  };

  const ensureBowlerRow = (playerName: string): MatchBowlerLine | null => {
    if (!playerName) return null;
    let row = inn.bowling.find(
      (bw) => bw.name.toLowerCase() === playerName.toLowerCase()
    );
    if (!row) {
      row = {
        id: `bowl-${inn.inningsNumber}-${inn.bowling.length}-${playerName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")}`,
        name: playerName,
        overs: "0.0",
        maidens: 0,
        wicketMaidens: 0,
        runs: 0,
        wickets: 0,
        noBalls: 0,
        wides: 0,
      };
      inn.bowling.push(row);
    }
    return row;
  };

  const strikerRow = ensureBatterRow(striker);
  ensureBatterRow(nonStriker);
  const bowlerRow = ensureBowlerRow(bowlerName);

  const deliveryKind: LiveDeliveryKind =
    input.deliveryKind ??
    (token === "WD"
      ? "wide"
      : token === "NB"
        ? "no_ball"
        : token === "B"
          ? "bye"
          : token === "LB"
            ? "leg_bye"
            : "legal");

  const hasWicket = Boolean(input.isWicket || token === "W");
  const isRetiredHurt =
    hasWicket && wicketDetails?.dismissalType === "retired_hurt";
  const isIllegal =
    deliveryKind === "wide" ||
    deliveryKind === "no_ball" ||
    deliveryKind === "wide_no_ball_override" ||
    deliveryKind === "penalty";
  const countsAsLegalBall = !isIllegal && !isRetiredHurt;
  // ICC Law 21.15: No-ball counts as a ball faced by the striker; wide never does.
  const countsAsBatterBall =
    (countsAsLegalBall ||
      deliveryKind === "no_ball" ||
      deliveryKind === "wide_no_ball_override") &&
    !isRetiredHurt;

  if (
    hasWicket &&
    (deliveryKind === "no_ball" || deliveryKind === "wide_no_ball_override") &&
    wicketDetails?.dismissalType &&
    wicketDetails.dismissalType !== "run_out" &&
    wicketDetails.dismissalType !== "retired_hurt"
  ) {
    throw new Error(
      "Law 21: On a No Ball, a batter cannot be dismissed bowled, caught, lbw, stumped, or hit wicket (only Run Out applies)."
    );
  }

  const prevLegalBalls = oversStringToTotalBalls(inn.overs);
  const ballOverLabel = `${Math.floor(prevLegalBalls / 6)}.${(prevLegalBalls % 6) + 1}`;
  const maxOversCap = getMaxOversPerBowler(input.format);
  if (
    countsAsLegalBall &&
    bowlerRow &&
    !input.allowQuotaOverride &&
    hasBowlerReachedOverCap(bowlerRow, input.format)
  ) {
    throw new Error(
      `${bowlerName} has reached the ${maxOversCap}-over quota (${bowlerRow.overs}). Select another bowler or enable Quota Override.`
    );
  }

  const nextLegalBalls = countsAsLegalBall ? prevLegalBalls + 1 : prevLegalBalls;
  inn.overs = totalBallsToOversString(nextLegalBalls);

  if (countsAsBatterBall && strikerRow) {
    strikerRow.balls += 1;
  }
  if (countsAsLegalBall && bowlerRow) {
    const nextBwBalls = oversStringToTotalBalls(bowlerRow.overs) + 1;
    bowlerRow.overs = totalBallsToOversString(nextBwBalls);
  }

  let swapForRuns = false;
  let recentChip: string = token;
  let commKind: MatchCommentaryKind = hasWicket ? "wicket" : "ball";
  let commText = "";
  let ballBatRuns = 0;
  let ballWides = 0;
  let ballNoBalls = 0;
  let ballByes = 0;
  let ballLegByes = 0;
  let ballPenalty = 0;
  const activePairBeforeWicket: [string, string] = [striker, nonStriker];

  const batLabel = striker || "Batter";
  const bowlLabel = bowlerName || "Bowler";

  if (deliveryKind === "legal") {
    const batRunsVal = Math.max(
      0,
      Math.round(
        input.batRuns ??
          (token === "0" ||
          token === "1" ||
          token === "2" ||
          token === "3" ||
          token === "4" ||
          token === "6"
            ? Number(token)
            : 0)
      )
    );
    inn.runs += batRunsVal;
    ballBatRuns = batRunsVal;
    if (strikerRow && batRunsVal > 0) {
      strikerRow.runs += batRunsVal;
      if (batRunsVal === 4) strikerRow.fours += 1;
      if (batRunsVal === 6) strikerRow.sixes += 1;
    }
    if (bowlerRow) {
      bowlerRow.runs += batRunsVal;
    }
    if (batRunsVal % 2 === 1) swapForRuns = true;
    recentChip = hasWicket && batRunsVal === 0 ? "W" : String(batRunsVal);
    commText =
      batRunsVal === 0
        ? `${bowlLabel} to ${batLabel}, no run.`
        : batRunsVal === 4
          ? `FOUR! ${batLabel} cracks it past the ropes off ${bowlLabel}.`
          : batRunsVal === 6
            ? `SIX! ${batLabel} launches ${bowlLabel} over the boundary!`
            : batRunsVal === 5
              ? `${bowlLabel} to ${batLabel}, 5 runs (all-run / overthrow).`
              : `${bowlLabel} to ${batLabel}, ${batRunsVal} run${batRunsVal === 1 ? "" : "s"}.`;
  } else if (deliveryKind === "penalty") {
    const penVal = Math.max(
      1,
      Math.round(input.extraRuns ?? input.batRuns ?? 5)
    );
    inn.runs += penVal;
    extras.penalty = (extras.penalty ?? 0) + penVal;
    ballPenalty = penVal;
    recentChip = `PEN+${penVal}`;
    commKind = "note";
    commText = `Penalty runs awarded: +${penVal} to ${inn.battingTeamCode} (ball not counted).`;
  } else if (deliveryKind === "wide") {
    const wideExtra = Math.max(0, Math.round(input.extraRuns ?? 0));
    const wideTotal = 1 + wideExtra;
    inn.runs += wideTotal;
    extras.wides = (extras.wides ?? 0) + wideTotal;
    ballWides = wideTotal;
    if (bowlerRow) {
      bowlerRow.wides = (bowlerRow.wides ?? 0) + wideTotal;
      bowlerRow.runs += wideTotal;
    }
    if (wideExtra % 2 === 1) swapForRuns = true;
    recentChip = wideExtra > 0 ? `${wideTotal}wd` : "WD";
    commText =
      wideExtra > 0
        ? `Wide + ${wideExtra}! ${wideTotal} wides signalled against ${bowlLabel}.`
        : `Wide ball! ${bowlLabel} strays down the leg/off channel.`;
  } else if (deliveryKind === "no_ball") {
    const nbExtraKind = wicketDetails?.runOutExtraType;
    const isNbByeOrLegBye =
      nbExtraKind === "BYE" || nbExtraKind === "LEG_BYE";
    const nbByeRuns = isNbByeOrLegBye
      ? Math.max(0, Math.round(input.extraRuns ?? 0))
      : 0;
    const nbBatRuns = isNbByeOrLegBye
      ? 0
      : Math.max(0, Math.round(input.batRuns ?? 0));
    const nbTotal = 1 + nbBatRuns + nbByeRuns;
    inn.runs += nbTotal;
    extras.noBalls = (extras.noBalls ?? 0) + 1;
    ballBatRuns = nbBatRuns;
    ballNoBalls = 1;
    if (nbExtraKind === "BYE" && nbByeRuns > 0) {
      extras.byes = (extras.byes ?? 0) + nbByeRuns;
      ballByes = nbByeRuns;
    } else if (nbExtraKind === "LEG_BYE" && nbByeRuns > 0) {
      extras.legByes = (extras.legByes ?? 0) + nbByeRuns;
      ballLegByes = nbByeRuns;
    }
    if (strikerRow && nbBatRuns > 0) {
      strikerRow.runs += nbBatRuns;
      if (nbBatRuns === 4) strikerRow.fours += 1;
      if (nbBatRuns === 6) strikerRow.sixes += 1;
    }
    if (bowlerRow) {
      bowlerRow.noBalls = (bowlerRow.noBalls ?? 0) + 1;
      // Byes / leg-byes on a no-ball do not charge the bowler beyond the 1-run no-ball penalty
      bowlerRow.runs += 1 + nbBatRuns;
    }
    if ((nbBatRuns + nbByeRuns) % 2 === 1) swapForRuns = true;
    recentChip = nbTotal > 1 ? `${nbTotal}nb` : "NB";
    commText =
      nbByeRuns > 0
        ? `No ball + ${nbByeRuns} ${nbExtraKind === "BYE" ? "bye" : "leg bye"}${nbByeRuns === 1 ? "" : "s"}! ${nbTotal} added (Free Hit).`
        : nbBatRuns === 4
          ? `NO BALL + FOUR! ${batLabel} smashes ${bowlLabel} — 5 runs added and Free Hit!`
          : nbBatRuns === 6
            ? `NO BALL + SIX! ${batLabel} launches ${bowlLabel} over the ropes — 7 runs and Free Hit!`
            : nbBatRuns > 0
              ? `No ball + ${nbBatRuns}! ${batLabel} takes ${nbBatRuns} off ${bowlLabel}, ${nbTotal} added (Free Hit).`
              : `No ball called against ${bowlLabel}! Free hit coming up.`;
  } else if (deliveryKind === "wide_no_ball_override") {
    // Law 21: No-ball overrides wide when both occur on the same delivery
    const overrideExtra = Math.max(0, Math.round(input.extraRuns ?? 0));
    const overrideTotal = 1 + overrideExtra;
    inn.runs += overrideTotal;
    extras.noBalls = (extras.noBalls ?? 0) + 1;
    if (overrideExtra > 0) {
      extras.penalty = (extras.penalty ?? 0) + overrideExtra;
      ballPenalty = overrideExtra;
    }
    ballNoBalls = 1;
    if (bowlerRow) {
      bowlerRow.noBalls = (bowlerRow.noBalls ?? 0) + 1;
      bowlerRow.runs += overrideTotal;
    }
    if (overrideExtra % 2 === 1) swapForRuns = true;
    recentChip = overrideExtra > 0 ? `NB+${overrideExtra}` : "NB";
    commText = `No ball (overrides wide, ${recentChip}): ${overrideTotal} extra run${overrideTotal === 1 ? "" : "s"} against ${bowlLabel} (ball not counted in over).`;
  } else {
    const byeAmt = Math.max(1, Math.round(input.extraRuns ?? 1));
    inn.runs += byeAmt;
    if (deliveryKind === "bye") {
      extras.byes = (extras.byes ?? 0) + byeAmt;
      ballByes = byeAmt;
      recentChip = byeAmt > 1 ? `${byeAmt}B` : "B";
      commText = `${bowlLabel} to ${batLabel}, ${byeAmt} bye${byeAmt === 1 ? "" : "s"}.`;
    } else {
      extras.legByes = (extras.legByes ?? 0) + byeAmt;
      ballLegByes = byeAmt;
      recentChip = byeAmt > 1 ? `${byeAmt}LB` : "LB";
      commText = `${bowlLabel} to ${batLabel}, ${byeAmt} leg bye${byeAmt === 1 ? "" : "s"}.`;
    }
    if (byeAmt % 2 === 1) swapForRuns = true;
  }

  if (hasWicket) {
    commKind = "wicket";
    const dType: DismissalType = wicketDetails?.dismissalType ?? "caught";
    const roleOut =
      dType === "run_out" && wicketDetails?.dismissedRole === "nonStriker"
        ? "nonStriker"
        : "striker";
    const dismissedName =
      roleOut === "nonStriker" ? nonStriker || striker : striker || nonStriker;
    const outRow = ensureBatterRow(dismissedName);

    const baseDismissalText = formatDismissalLine({
      dismissalType: dType,
      dismissedByFielder: wicketDetails?.fielder,
      fielderIsSubstitute: wicketDetails?.fielderIsSubstitute,
      dismissedByBowler: bowlerName,
      status: "",
    });
    const runOutEndLabel =
      dType === "run_out" && wicketDetails?.runOutEnd
        ? wicketDetails.runOutEnd === "NON_STRIKER"
          ? "non-striker's end"
          : "striker's end"
        : "";
    const runOutCompleted = Math.max(
      0,
      Math.round(wicketDetails?.runOutCompletedRuns ?? 0)
    );
    const runOutExtra = wicketDetails?.runOutExtraType ?? "NONE";
    const runOutRunsPhrase =
      dType === "run_out" && runOutCompleted > 0
        ? runOutExtra === "BYE"
          ? `${runOutCompleted} bye${runOutCompleted === 1 ? "" : "s"} completed`
          : runOutExtra === "LEG_BYE"
            ? `${runOutCompleted} leg bye${runOutCompleted === 1 ? "" : "s"} completed`
            : runOutExtra === "BAT"
              ? `${runOutCompleted} run${runOutCompleted === 1 ? "" : "s"} completed`
              : runOutExtra === "WIDE"
                ? `wide + ${runOutCompleted} completed`
                : runOutExtra === "NO_BALL"
                  ? `no ball + ${runOutCompleted} completed`
                  : ""
        : dType === "run_out" && runOutExtra === "WIDE"
          ? "wide"
          : dType === "run_out" && runOutExtra === "NO_BALL"
            ? "no ball"
            : "";
    const dismissalText =
      dType === "run_out" && runOutEndLabel
        ? wicketDetails?.fielder?.trim()
          ? `${baseDismissalText.replace(/\)$/, `, ${runOutEndLabel})`)}`
          : `run out (${runOutEndLabel})`
        : baseDismissalText;

    if (dType !== "retired_hurt") {
      inn.wickets = Math.min(10, inn.wickets + 1);
      if (bowlerRow && dType !== "run_out" && deliveryKind !== "no_ball") {
        bowlerRow.wickets += 1;
      }
      const fowNote =
        dType === "run_out" && (runOutRunsPhrase || runOutEndLabel)
          ? [runOutRunsPhrase, `run out${runOutEndLabel ? ` (${runOutEndLabel})` : ""}`]
              .filter(Boolean)
              .join(", ")
          : "";
      const fowEntry = {
        player: dismissedName || "Batter",
        score: `${inn.runs}-${inn.wickets}`,
        over: inn.overs,
      };
      const sortedFow = sortFallOfWicketsEntries([
        ...(inn.fallOfWicketsList ?? []),
        fowEntry,
      ]);
      inn.fallOfWicketsList = sortedFow;
      inn.fallOfWickets = sortedFow.map((f) =>
        fowNote && f.score === fowEntry.score && f.player === fowEntry.player
          ? `${f.score} (${f.player}, ${f.over}) — ${fowNote}`
          : `${f.score} (${f.player}, ${f.over})`
      );
    }

    if (outRow) {
      outRow.dismissalType = dType;
      const cleanFielder = wicketDetails?.fielder?.trim();
      if (cleanFielder) {
        outRow.dismissedByFielder = cleanFielder;
      } else {
        delete outRow.dismissedByFielder;
      }
      if (wicketDetails?.fielderIsSubstitute) {
        outRow.fielderIsSubstitute = true;
      } else {
        delete outRow.fielderIsSubstitute;
      }
      if (bowlerName) {
        outRow.dismissedByBowler = bowlerName;
      } else {
        delete outRow.dismissedByBowler;
      }
      outRow.dismissalText = dismissalText;
      outRow.status = dismissalText;
    }

    const incoming = (wicketDetails?.incomingBatter ?? "").trim();
    if (incoming) {
      ensureBatterRow(incoming);
    }
    if (roleOut === "nonStriker") {
      nonStriker = incoming;
    } else {
      striker = incoming;
    }

    if (deliveryKind !== "legal") {
      recentChip = `${recentChip}+W`;
    } else if (recentChip === "0") {
      recentChip = "W";
    } else if (recentChip !== "W") {
      recentChip = `${recentChip}+W`;
    }

    const outScoreStr = outRow ? ` ${outRow.runs}(${outRow.balls})` : "";
    const extraPrefix =
      deliveryKind !== "legal" ? `[${recentChip.replace(/\+W$/, "")}] ` : "";
    const combinedRunOutPrefix =
      dType === "run_out" && runOutRunsPhrase ? `${runOutRunsPhrase}, ` : "";
    commText =
      dType === "retired_hurt"
        ? `${dismissedName || "Batter"} retires hurt${outScoreStr}.`
        : `${extraPrefix}WICKET! ${combinedRunOutPrefix}${dismissedName || "Batter"} ${dismissalText}${outScoreStr}! ${inn.battingTeamCode} ${inn.runs}/${inn.wickets} (${inn.overs} ov)`;
  }

  extras.total = deriveInningsExtrasTotal(extras);
  inn.extras = extras;

  const ballLogEntry: MatchOverBallLog = {
    id: entryId,
    overNumber: Math.floor(prevLegalBalls / 6) + 1,
    bowlerName: bowlerName || "Bowler",
    batterName: batLabel || undefined,
    deliveryKind,
    isLegalBall: countsAsLegalBall,
    batRuns: ballBatRuns,
    wides: ballWides,
    noBalls: ballNoBalls,
    byes: ballByes,
    legByes: ballLegByes,
    ...(ballPenalty > 0 ? { penalty: ballPenalty } : {}),
    ...(hasWicket && !isRetiredHurt
      ? {
          isWicket: true,
          dismissalType: wicketDetails?.dismissalType ?? "caught",
        }
      : {}),
  };
  inn.ballLog = [...(inn.ballLog ?? []), ballLogEntry];
  inn.bowling = recomputeInningsBowlingMaidens(inn.bowling, inn.ballLog);

  if (input.autoSyncDerived?.fow !== false && !hasWicket) {
    const existingSet = new Set(
      (inn.fallOfWicketsList ?? []).map((f) => f.player.trim().toLowerCase())
    );
    const derivedFow = deriveFallOfWicketsFromInnings(inn);
    if (derivedFow.some((d) => !existingSet.has(d.player.toLowerCase()))) {
      const merged = sortFallOfWicketsEntries([
        ...(inn.fallOfWicketsList ?? []),
        ...derivedFow.filter((d) => !existingSet.has(d.player.toLowerCase())),
      ]);
      inn.fallOfWicketsList = merged;
      inn.fallOfWickets = merged.map(
        (f) => `${f.score} (${f.player}, ${f.over})`
      );
    }
  }
  if (input.autoSyncDerived?.powerplays !== false) {
    inn.powerplays = derivePowerplaysFromInnings(inn, input.checkpoints);
  }
  if (input.autoSyncDerived?.partnerships !== false) {
    inn.partnerships = derivePartnershipsFromInnings(inn, extras, {
      preservePerStandExtras: inn.partnerships,
      activePairBeforeWicket,
      activeStrikerName: striker,
      activeNonStrikerName: nonStriker,
      activeStandExtraDelta: {
        wides: ballWides,
        noBalls: ballNoBalls,
        byes: ballByes,
        legByes: ballLegByes,
        penalty: ballPenalty,
      },
    });
  }

  if (swapForRuns) {
    const tmp = striker;
    striker = nonStriker;
    nonStriker = tmp;
  }

  const completedOver =
    countsAsLegalBall && nextLegalBalls > 0 && nextLegalBalls % 6 === 0;
  if (completedOver) {
    const tmp = striker;
    striker = nonStriker;
    nonStriker = tmp;
  }

  const nextRecentBalls = [...(input.liveStrip.recentBalls ?? []), recentChip].slice(
    -12
  );

  let nextProjected = safeIdx === 1 ? "" : input.liveStrip.projectedScore;
  if (safeIdx !== 1 && input.format) {
    const cfg = getFormatProjectionConfig(input.format);
    if (cfg.maxOvers > 0) {
      const ladder = buildProjectedScoreLadder({
        runs: inn.runs,
        oversStr: inn.overs,
        maxOvers: cfg.maxOvers,
        stretchRates: cfg.stretchRates,
      });
      if (!ladder.isComplete && ladder.completedBalls > 0 && inn.wickets < 10) {
        const crrRow = ladder.primaryRows[0];
        nextProjected = `${crrRow.projectedScore} (at ${ladder.crrFormatted})`;
      } else if (ladder.isComplete || inn.wickets >= 10) {
        nextProjected = "";
      }
    }
  }

  const nextLiveStrip: MatchLiveStrip = {
    ...input.liveStrip,
    scoringMode: "ball_by_ball",
    strikerName: striker,
    nonStrikerName: nonStriker,
    bowlerName,
    recentBalls: nextRecentBalls,
    ...(typeof nextProjected === "string"
      ? { projectedScore: nextProjected }
      : {}),
  };

  let nextCommentary = input.commentaryFeed;
  if (pushCommentary && commText) {
    const newEntry: MatchCommentaryEntry = {
      id: entryId,
      over: ballOverLabel,
      kind: commKind,
      text: commText,
      createdAt: nowIso,
      inningsIndex: safeIdx,
    };
    nextCommentary = [newEntry, ...input.commentaryFeed].slice(0, 80);
  }

  const rr = computeInningsRunRate(inn.runs, inn.overs);
  let nextLiveNote = `${inn.battingTeamCode} ${inn.runs}/${inn.wickets} (${inn.overs} ov • CRR ${rr})`;

  let completedOverSummary: MatchLastCompletedOverSummary | null = null;
  if (completedOver) {
    const completedOverNum = Math.floor(nextLegalBalls / 6);
    const overBallEntries = (inn.ballLog ?? []).filter(
      (bl) => bl.overNumber === completedOverNum
    );
    let overRuns = 0;
    let bowlerRunsInOver = 0;
    let wicketsInOver = 0;
    let legalBallsInOver = 0;
    for (const bl of overBallEntries) {
      const bat = Math.max(0, Math.round(Number(bl.batRuns) || 0));
      const wd = Math.max(0, Math.round(Number(bl.wides) || 0));
      const nb = Math.max(0, Math.round(Number(bl.noBalls) || 0));
      const b = Math.max(0, Math.round(Number(bl.byes) || 0));
      const lb = Math.max(0, Math.round(Number(bl.legByes) || 0));
      const pen = Math.max(0, Math.round(Number(bl.penalty) || 0));
      overRuns += bat + wd + nb + b + lb + pen;
      bowlerRunsInOver += bat + wd + nb;
      if (bl.isLegalBall) legalBallsInOver += 1;
      if (bl.isWicket && bl.dismissalType !== "retired_hurt") {
        wicketsInOver += 1;
      }
    }
    const isMaiden = legalBallsInOver === 6 && bowlerRunsInOver === 0;
    const isWicketMaiden = isMaiden && wicketsInOver >= 1;

    let suggestedNextBowler = (input.nextBowlerName ?? "").trim();
    const isBowlerAvailableForNextOver = (name: string) => {
      if (!name.trim()) return false;
      if (bowlerName && isSameCricketer(name, bowlerName)) return false;
      const bwLine = (inn.bowling ?? []).find((bw) =>
        isSameCricketer(bw.name, name)
      );
      return !bwLine || !hasBowlerReachedOverCap(bwLine, input.format);
    };

    if (suggestedNextBowler && !isBowlerAvailableForNextOver(suggestedNextBowler)) {
      suggestedNextBowler = "";
    }
    if (!suggestedNextBowler) {
      const prevBowlerLog = [...(inn.ballLog ?? [])]
        .reverse()
        .find(
          (bl) =>
            bl.overNumber < completedOverNum &&
            isBowlerAvailableForNextOver(bl.bowlerName)
        );
      if (prevBowlerLog) {
        suggestedNextBowler = prevBowlerLog.bowlerName.trim();
      } else {
        const altBowler = [...(inn.bowling ?? [])]
          .reverse()
          .find((bw) => isBowlerAvailableForNextOver(bw.name));
        if (altBowler) suggestedNextBowler = altBowler.name.trim();
      }
    }

    const maidenBadge = isWicketMaiden
      ? " · WICKET MAIDEN"
      : isMaiden
        ? " · MAIDEN"
        : "";
    const wicketSuffix =
      wicketsInOver > 0 && !isWicketMaiden
        ? ` · ${wicketsInOver} wkt${wicketsInOver === 1 ? "" : "s"}`
        : "";
    const nextUpSuffix = suggestedNextBowler
      ? ` · Next up: ${suggestedNextBowler}`
      : "";

    completedOverSummary = {
      overNumber: completedOverNum,
      overRuns,
      bowlerRunsInOver,
      wicketsInOver,
      isMaiden,
      isWicketMaiden,
      bowlerName: bowlerName || "Bowler",
      teamScore: `${inn.battingTeamCode} ${inn.runs}/${inn.wickets}`,
      crr: rr,
      afterLegalBalls: nextLegalBalls,
      ...(suggestedNextBowler ? { nextBowlerName: suggestedNextBowler } : {}),
    };

    const summaryEntry: MatchCommentaryEntry = {
      id: `${entryId}-eos-${completedOverNum}`,
      over: `${completedOverNum}.0`,
      kind: "over_summary",
      text: `End of over ${completedOverNum}: ${overRuns} run${overRuns === 1 ? "" : "s"} scored · ${inn.battingTeamCode} ${inn.runs}/${inn.wickets} (CRR ${rr})${maidenBadge}${wicketSuffix}${nextUpSuffix}`,
      createdAt: nowIso,
      inningsIndex: safeIdx,
      afterLegalBalls: nextLegalBalls,
      overSummary: completedOverSummary,
    };

    nextCommentary = [summaryEntry, ...nextCommentary].slice(0, 80);
  }

  let finalLiveStrip: MatchLiveStrip = {
    ...nextLiveStrip,
    lastCompletedOverSummary: completedOver
      ? completedOverSummary
      : (input.liveStrip.lastCompletedOverSummary ?? null),
    awaitingNextBowler: completedOver,
    inningsBreakActive: false,
    inningsBreakNote: "",
  };

  const celNowMs = input.nowMs ?? (Date.parse(nowIso) || Date.now());
  const teamACodeResolved = (input.teamACode || battingTeamCode).trim();
  const teamBCodeResolved = (input.teamBCode || "").trim();

  const inningsOversExhausted =
    maxInningsBalls > 0 && nextLegalBalls >= maxInningsBalls;
  const inningsAllOut = inn.wickets >= 10;
  const inningsCompleted = inningsOversExhausted || inningsAllOut;

  let nextInningsIndex = safeIdx;
  let inningsBreakTriggered = false;
  let matchCompleted = false;
  let nextStatus: CricketMatchStatus | undefined;
  let resultSummary: string | undefined;
  let winnerTeamCode: string | undefined;

  if (safeIdx === 0 && inningsCompleted && (isLimitedOvers || maxInningsOvers > 0)) {
    if (inningsOversExhausted && maxInningsOvers > 0) {
      inn.overs = `${maxInningsOvers}.0`;
    }
    inn.note = "Innings Complete";

    const firstTeamCode = inn.battingTeamCode || teamACodeResolved;
    const secondTeamCode =
      teamBCodeResolved &&
      firstTeamCode.toUpperCase() === teamACodeResolved.toUpperCase()
        ? teamBCodeResolved
        : teamACodeResolved;
    const secondTeamName =
      secondTeamCode.toUpperCase() === (input.teamACode ?? "").trim().toUpperCase()
        ? input.teamAName || secondTeamCode
        : secondTeamCode.toUpperCase() === (input.teamBCode ?? "").trim().toUpperCase()
          ? input.teamBName || secondTeamCode
          : secondTeamCode;

    const target = inn.runs + 1;
    if (list.length < 2) {
      list.push({
        id: `inn-2-${secondTeamCode.toLowerCase()}`,
        inningsNumber: 2,
        battingTeamCode: secondTeamCode,
        battingTeamName: secondTeamName,
        runs: 0,
        wickets: 0,
        overs: "0.0",
        note: `Target ${target}`,
        extras: { byes: 0, legByes: 0, wides: 0, noBalls: 0, penalty: 0, total: 0 },
        didNotBat: [],
        fallOfWickets: [],
        fallOfWicketsList: [],
        powerplays: [],
        partnerships: [],
        batting: [],
        bowling: [],
      });
    } else {
      list[1].battingTeamCode = list[1].battingTeamCode || secondTeamCode;
      list[1].battingTeamName = list[1].battingTeamName || secondTeamName;
      list[1].note = list[1].note || `Target ${target}`;
    }

    const reqRate =
      maxInningsOvers > 0 ? (target / maxInningsOvers).toFixed(2) : "";
    nextInningsIndex = 1;
    inningsBreakTriggered = true;
    finalLiveStrip = {
      scoringMode: "ball_by_ball",
      strikerName: "",
      nonStrikerName: "",
      bowlerName: "",
      recentBalls: [],
      targetRuns: target,
      requiredRunRate: reqRate,
      projectedScore: "",
      lastCompletedOverSummary: null,
      awaitingNextBowler: false,
      inningsBreakActive: true,
      inningsBreakNote: `INNINGS BREAK — CHASE BEGINS • ${secondTeamCode} need ${target} runs${maxInningsOvers > 0 ? ` in ${maxInningsOvers} overs` : ""}`,
    };
    nextLiveNote = `Innings Break — ${secondTeamCode} need ${target} runs to win`;
    const breakEntry: MatchCommentaryEntry = {
      id: `${entryId}-innings-break`,
      over: inn.overs,
      kind: "note",
      text: `INNINGS BREAK — CHASE BEGINS! ${inn.battingTeamCode} finish on ${inn.runs}/${inn.wickets} (${inn.overs} ov). ${secondTeamCode} need ${target} runs to win${maxInningsOvers > 0 ? ` from ${maxInningsOvers} overs (RRR ${reqRate})` : ""}.`,
      createdAt: nowIso,
      inningsIndex: safeIdx,
    };
    nextCommentary = [breakEntry, ...nextCommentary].slice(0, 80);
  } else if (safeIdx === 1) {
    const chaseTarget =
      preTargetRuns > 0
        ? preTargetRuns
        : list[0]
          ? list[0].runs + 1
          : 0;
    const ballsRemaining =
      maxInningsBalls > 0 ? Math.max(0, maxInningsBalls - nextLegalBalls) : 0;
    const runsNeeded =
      chaseTarget > 0 ? Math.max(0, chaseTarget - inn.runs) : 0;
    const liveRrr =
      chaseTarget > 0 && ballsRemaining > 0 && runsNeeded > 0
        ? ((runsNeeded * 6) / ballsRemaining).toFixed(2)
        : "0.00";

    if (chaseTarget > 0) {
      finalLiveStrip.targetRuns = chaseTarget;
      finalLiveStrip.requiredRunRate = liveRrr;
    }

    const firstTeamCode =
      list[0]?.battingTeamCode ||
      (inn.battingTeamCode.toUpperCase() === teamACodeResolved.toUpperCase()
        ? teamBCodeResolved || "OPP"
        : teamACodeResolved);
    const firstTeamName =
      list[0]?.battingTeamName ||
      (firstTeamCode.toUpperCase() === (input.teamACode ?? "").trim().toUpperCase()
        ? input.teamAName || firstTeamCode
        : input.teamBName || firstTeamCode);

    if (chaseTarget > 0 && inn.runs >= chaseTarget) {
      const wicketsLeft = Math.max(1, 10 - inn.wickets);
      winnerTeamCode = inn.battingTeamCode;
      resultSummary = `${inn.battingTeamName || inn.battingTeamCode} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? "" : "s"}${ballsRemaining > 0 ? ` (${ballsRemaining} ball${ballsRemaining === 1 ? "" : "s"} remaining)` : ""}`;
      matchCompleted = true;
    } else if (chaseTarget > 0 && inningsCompleted) {
      if (inn.runs === chaseTarget - 1) {
        resultSummary = `Match Tied (${inn.battingTeamCode} & ${firstTeamCode} finished level on ${inn.runs})`;
      } else {
        const margin = Math.max(1, chaseTarget - 1 - inn.runs);
        winnerTeamCode = firstTeamCode;
        resultSummary = `${firstTeamName || firstTeamCode} won by ${margin} run${margin === 1 ? "" : "s"}`;
      }
      matchCompleted = true;
    } else if (chaseTarget > 0 && maxInningsBalls > 0) {
      nextLiveNote = `${inn.battingTeamCode} need ${runsNeeded} run${runsNeeded === 1 ? "" : "s"} off ${ballsRemaining} ball${ballsRemaining === 1 ? "" : "s"} (RRR ${liveRrr})`;
    }

    if (matchCompleted && resultSummary) {
      if (inningsOversExhausted && maxInningsOvers > 0 && inn.runs < chaseTarget) {
        inn.overs = `${maxInningsOvers}.0`;
      }
      inn.note = "Match Complete";
      nextStatus = "COMPLETED";
      nextLiveNote = resultSummary;
      finalLiveStrip = {
        ...finalLiveStrip,
        projectedScore: "",
        requiredRunRate: "0.00",
        awaitingNextBowler: false,
        inningsBreakActive: false,
        inningsBreakNote: "",
        completedMatchSummary: resultSummary,
        ...(winnerTeamCode ? { winnerTeamCode } : {}),
      };
      const winEntry: MatchCommentaryEntry = {
        id: `${entryId}-match-result`,
        over: inn.overs,
        kind: "milestone",
        text: `VICTORY! ${resultSummary}`,
        createdAt: nowIso,
        inningsIndex: safeIdx,
      };
      nextCommentary = [winEntry, ...nextCommentary].slice(0, 80);
    }
  }

  const lifecycleBeforeNew = reconcileCelebrationLifecycle({
    activeCelebration: input.activeCelebration,
    celebrationHistory: input.celebrationHistory,
    currentLegalBalls: nextLegalBalls,
    nowMs: celNowMs,
    activeDrs: input.activeDrs,
  });

  const detectedRaw = detectScorecardCelebrations(
    {
      teamACode: teamACodeResolved,
      teamBCode: teamBCodeResolved,
      innings: input.inningsList,
      activeCelebration: lifecycleBeforeNew.activeCelebration,
      celebrationHistory: lifecycleBeforeNew.celebrationHistory,
    },
    {
      teamACode: teamACodeResolved,
      teamBCode: teamBCodeResolved,
      innings: list,
    }
  ).map((ev) => ({
    ...ev,
    over: inn.overs,
    triggeredAtMs: celNowMs,
    triggeredAtLegalBalls: nextLegalBalls,
    dismissAfterBalls: input.celebrationDismissAfterBalls ?? 2,
    expiresAtMs: celNowMs + 180_000,
  }));

  const seenKeysForStreaks = new Set<string>();
  for (const item of lifecycleBeforeNew.celebrationHistory ?? []) {
    if (item.key) seenKeysForStreaks.add(item.key);
  }
  if (lifecycleBeforeNew.activeCelebration?.key) {
    seenKeysForStreaks.add(lifecycleBeforeNew.activeCelebration.key);
  }
  const directStreakEvents = detectStreakCelebrations(
    list,
    teamACodeResolved,
    seenKeysForStreaks,
    celNowMs
  );
  const existingDetectedKeys = new Set(detectedRaw.map((e) => e.key));
  const combinedDetected = [
    ...detectedRaw,
    ...directStreakEvents.filter((e) => !existingDetectedKeys.has(e.key)),
  ]
    .sort((a, b) => CELEBRATION_PRIORITY[a.kind] - CELEBRATION_PRIORITY[b.kind])
    .map((ev) => ({
      ...ev,
      over: inn.overs,
      triggeredAtMs: celNowMs,
      triggeredAtLegalBalls: nextLegalBalls,
      dismissAfterBalls: input.celebrationDismissAfterBalls ?? 2,
      expiresAtMs: celNowMs + 180_000,
    }));

  const celAfter = reconcileCelebrationLifecycle({
    activeCelebration: lifecycleBeforeNew.activeCelebration,
    celebrationHistory: lifecycleBeforeNew.celebrationHistory,
    currentLegalBalls: nextLegalBalls,
    nowMs: celNowMs,
    newEvents: combinedDetected,
    activeDrs: input.activeDrs,
  });

  return {
    inningsList: list,
    liveStrip: finalLiveStrip,
    commentaryFeed: nextCommentary,
    liveNote: nextLiveNote,
    ballLabel: inn.overs,
    activeCelebration: celAfter.activeCelebration,
    celebrationHistory: celAfter.celebrationHistory,
    completedOver,
    completedOverSummary,
    nextInningsIndex,
    inningsCompleted,
    inningsBreakTriggered,
    matchCompleted,
    ...(nextStatus ? { nextStatus } : {}),
    ...(resultSummary ? { resultSummary } : {}),
    ...(winnerTeamCode ? { winnerTeamCode } : {}),
  };
}

export function upsertCheckpointIntoListAndInnings(params: {
  checkpoints: MatchCheckpoint[];
  inningsList: MatchInningsSnapshot[];
  inningsIndex: number;
  over: number;
  teamScore: string;
  wickets: number;
  runRate?: string;
  note?: string;
  battingTeamCode: string;
  battingTeamName: string;
  nowIso: string;
  autoSyncDerived?: {
    fow?: boolean;
    powerplays?: boolean;
    partnerships?: boolean;
  };
  activeCelebration?: MatchCelebrationEvent | null;
  celebrationHistory?: MatchCelebrationEvent[];
  nowMs?: number;
  activeDrs?: MatchDrsReviewEvent | null;
}): {
  checkpoints: MatchCheckpoint[];
  inningsList: MatchInningsSnapshot[];
  liveNote: string;
  activeCelebration: MatchCelebrationEvent | null;
  celebrationHistory: MatchCelebrationEvent[];
} {
  const cleanOver = Math.max(0, Number(params.over) || 0);
  const cleanInnIdx = Math.max(0, Math.round(Number(params.inningsIndex) || 0));
  const cleanScore = params.teamScore.trim();
  const cleanWickets = Math.min(10, Math.max(0, Math.round(params.wickets || 0)));

  const parsedRunsMatch = cleanScore.match(/^(\d+)/);
  const parsedRuns = parsedRunsMatch ? Number.parseInt(parsedRunsMatch[1], 10) : NaN;
  const computedRr =
    params.runRate?.trim() ||
    (Number.isFinite(parsedRuns) && cleanOver > 0
      ? computeInningsRunRate(parsedRuns, String(cleanOver))
      : "");

  const entry: MatchCheckpoint = {
    over: cleanOver,
    inningsIndex: cleanInnIdx,
    teamScore: cleanScore,
    wickets: cleanWickets,
    ...(computedRr ? { runRate: computedRr } : {}),
    ...(params.note?.trim() ? { note: params.note.trim() } : {}),
    updatedAt: params.nowIso,
  };

  const filtered = params.checkpoints.filter(
    (cp) => !(cp.inningsIndex === cleanInnIdx && cp.over === cleanOver)
  );
  const nextCheckpoints = [...filtered, entry].sort(
    (a, b) => a.inningsIndex - b.inningsIndex || a.over - b.over
  );

  // Non-destructively update matching innings header score/wickets/overs while keeping batter/bowler rows intact
  const nextInnings = params.inningsList.map(cloneInningsSnapshot);
  while (nextInnings.length <= cleanInnIdx) {
    const num = nextInnings.length + 1;
    nextInnings.push({
      id: `inn-${num}-${params.battingTeamCode.toLowerCase()}`,
      inningsNumber: num,
      battingTeamCode: params.battingTeamCode,
      battingTeamName: params.battingTeamName || params.battingTeamCode,
      runs: 0,
      wickets: 0,
      overs: "0.0",
      note: `${num === 1 ? "1st" : num === 2 ? "2nd" : `${num}th`} Innings`,
      extras: { byes: 0, legByes: 0, wides: 0, noBalls: 0, penalty: 0, total: 0 },
      didNotBat: [],
      fallOfWickets: [],
      fallOfWicketsList: [],
      powerplays: [],
      partnerships: [],
      batting: [],
      bowling: [],
    });
  }

  const targetInn = nextInnings[cleanInnIdx];
  if (Number.isFinite(parsedRuns)) {
    targetInn.runs = parsedRuns;
  }
  targetInn.wickets = cleanWickets;
  targetInn.overs = String(cleanOver).includes(".")
    ? String(cleanOver)
    : `${cleanOver}.0`;
  if (params.note?.trim()) {
    targetInn.note = params.note.trim();
  }

  if (params.autoSyncDerived?.fow !== false && targetInn.batting.length > 0) {
    const derivedFow = deriveFallOfWicketsFromInnings(
      targetInn,
      targetInn.overs
    );
    if (derivedFow.length > 0) {
      targetInn.fallOfWicketsList = derivedFow;
      targetInn.fallOfWickets = derivedFow.map(
        (f) => `${f.score} (${f.player}, ${f.over})`
      );
    }
  }
  if (params.autoSyncDerived?.powerplays !== false) {
    const derivedPp = derivePowerplaysFromInnings(targetInn, nextCheckpoints);
    if (derivedPp.length > 0) {
      targetInn.powerplays = derivedPp;
    }
  }
  if (
    params.autoSyncDerived?.partnerships !== false &&
    targetInn.batting.length >= 2
  ) {
    const derivedPart = derivePartnershipsFromInnings(
      targetInn,
      targetInn.extras,
      { preservePerStandExtras: targetInn.partnerships }
    );
    if (derivedPart.length > 0) {
      targetInn.partnerships = derivedPart;
    }
  }
  if (targetInn.ballLog && targetInn.ballLog.length > 0) {
    targetInn.bowling = recomputeInningsBowlingMaidens(
      targetInn.bowling,
      targetInn.ballLog
    );
  }

  const liveNote = `After ${cleanOver} ov: ${targetInn.battingTeamCode} ${cleanScore}${
    params.note?.trim() ? ` — ${params.note.trim()}` : ""
  }`;

  const cpLegalBalls = oversStringToTotalBalls(targetInn.overs);
  const cpNowMs = params.nowMs ?? (Date.parse(params.nowIso) || Date.now());
  const celState = reconcileCelebrationLifecycle({
    activeCelebration: params.activeCelebration,
    celebrationHistory: params.celebrationHistory,
    currentLegalBalls: cpLegalBalls,
    nowMs: cpNowMs,
    activeDrs: params.activeDrs,
  });

  return {
    checkpoints: nextCheckpoints,
    inningsList: nextInnings,
    liveNote,
    activeCelebration: celState.activeCelebration,
    celebrationHistory: celState.celebrationHistory,
  };
}

function formatDrsDecisionLabel(d: MatchDrsDecision): string {
  switch (d) {
    case "NOT_OUT":
      return "NOT OUT";
    case "FAIR_DELIVERY":
      return "FAIR DELIVERY";
    default:
      return d;
  }
}

function flipDrsDecision(d: MatchDrsDecision): MatchDrsDecision {
  if (d === "OUT") return "NOT_OUT";
  if (d === "NOT_OUT") return "OUT";
  if (d === "WIDE") return "FAIR_DELIVERY";
  return "WIDE";
}

export async function triggerLiveDrsReview(
  db: Firestore,
  matchId: string,
  params: {
    teamSide: "A" | "B";
    reviewType: MatchDrsReviewType;
    originalDecision: MatchDrsDecision;
    over?: string;
    batterName?: string;
    bowlerName?: string;
    durationSec?: number;
    note?: string;
  }
): Promise<MatchDrsReviewEvent> {
  const ref = doc(db, "cricket_matches", matchId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new Error("Match not found in Firestore.");
  }
  const match = snap.data() as CricketMatchDoc;
  const nowMs = Date.now();
  const durationSec = Math.max(
    5,
    Math.min(60, Math.round(Number(params.durationSec) || 15))
  );

  const event: MatchDrsReviewEvent = {
    id: `drs-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    teamSide: params.teamSide,
    reviewType: params.reviewType,
    originalDecision: params.originalDecision,
    outcome: "IN_REVIEW",
    status: "IN_REVIEW",
    ...(params.over?.trim() ? { over: params.over.trim() } : {}),
    ...(params.batterName?.trim()
      ? { batterName: params.batterName.trim() }
      : {}),
    ...(params.bowlerName?.trim()
      ? { bowlerName: params.bowlerName.trim() }
      : {}),
    startedAtMs: nowMs,
    durationSec,
    ...(params.note?.trim() ? { note: params.note.trim() } : {}),
  };

  const teamCode = params.teamSide === "A" ? match.teamACode : match.teamBCode;
  const commEntry: MatchCommentaryEntry = {
    id: `comm-drs-${nowMs}`,
    over: params.over?.trim() || "0.0",
    kind: "drs",
    text: `DRS REVIEW (${durationSec}s): ${teamCode} reviews ${params.reviewType.replace("_", " ")} (Original: ${formatDrsDecisionLabel(params.originalDecision)})${
      params.batterName?.trim() ? ` — ${params.batterName.trim()}` : ""
    }.`,
    createdAt: new Date(nowMs).toISOString(),
  };

  const nextCommentary = [commEntry, ...(match.commentaryFeed ?? [])].slice(
    0,
    80
  );

  await updateDoc(ref, {
    activeDrs: event,
    commentaryFeed: nextCommentary,
    updatedAt: nowMs,
  });

  return event;
}

export async function resolveLiveDrsReview(
  db: Firestore,
  matchId: string,
  params: {
    outcome: Exclude<MatchDrsStatus, "IDLE" | "IN_REVIEW">;
    finalDecision?: MatchDrsDecision;
    note?: string;
  }
): Promise<{
  resolvedEvent: MatchDrsReviewEvent;
  drsReviews: MatchDrsReviews;
}> {
  const ref = doc(db, "cricket_matches", matchId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new Error("Match not found in Firestore.");
  }
  const match = snap.data() as CricketMatchDoc;
  const active = match.activeDrs;
  if (!active) {
    throw new Error("No active DRS review to resolve.");
  }

  const nowMs = Date.now();
  const finalDecision: MatchDrsDecision =
    params.finalDecision ??
    (params.outcome === "OVERTURNED"
      ? flipDrsDecision(active.originalDecision)
      : active.originalDecision);

  const reviewRetained =
    params.outcome === "OVERTURNED" || params.outcome === "UMPIRES_CALL";

  const currentDrs = match.drsReviews ?? {
    teamA: 2,
    teamB: 2,
    totalPerTeam: 2,
  };
  const nextDrsReviews: MatchDrsReviews = {
    teamA:
      !reviewRetained && active.teamSide === "A"
        ? Math.max(0, currentDrs.teamA - 1)
        : currentDrs.teamA,
    teamB:
      !reviewRetained && active.teamSide === "B"
        ? Math.max(0, currentDrs.teamB - 1)
        : currentDrs.teamB,
    totalPerTeam: currentDrs.totalPerTeam ?? 2,
  };

  const resolvedEvent: MatchDrsReviewEvent = {
    ...active,
    outcome: params.outcome,
    status: params.outcome,
    finalDecision,
    reviewRetained,
    resolvedAtMs: nowMs,
    ...(params.note?.trim() ? { note: params.note.trim() } : {}),
  };

  const teamCode = active.teamSide === "A" ? match.teamACode : match.teamBCode;
  const origLabel = formatDrsDecisionLabel(active.originalDecision);
  const finalLabel = formatDrsDecisionLabel(finalDecision);
  const commText =
    params.outcome === "OVERTURNED"
      ? `DRS OVERTURNED (${active.durationSec}s): Decision changed to ${finalLabel} on ${teamCode}'s ${active.reviewType.replace("_", " ")} review (${teamCode} retains review).`
      : params.outcome === "UMPIRES_CALL"
        ? `DRS UMPIRE'S CALL (${active.durationSec}s): Original ${origLabel} stands (${teamCode} retains review).`
        : `DRS HELD (${active.durationSec}s): Original ${origLabel} stands (${teamCode} loses review).`;

  const commEntry: MatchCommentaryEntry = {
    id: `comm-drs-res-${nowMs}`,
    over: active.over || "0.0",
    kind: "drs",
    text: commText,
    createdAt: new Date(nowMs).toISOString(),
  };

  const nextCommentary = [commEntry, ...(match.commentaryFeed ?? [])].slice(
    0,
    80
  );
  const nextHistory = [
    resolvedEvent,
    ...(match.drsHistory ?? []).filter((item) => item.id !== resolvedEvent.id),
  ].slice(0, 30);

  await updateDoc(ref, {
    activeDrs: resolvedEvent,
    drsHistory: nextHistory,
    drsReviews: nextDrsReviews,
    commentaryFeed: nextCommentary,
    updatedAt: nowMs,
  });

  return { resolvedEvent, drsReviews: nextDrsReviews };
}

export async function clearActiveDrsReview(
  db: Firestore,
  matchId: string
): Promise<void> {
  await updateDoc(doc(db, "cricket_matches", matchId), {
    activeDrs: null,
    updatedAt: Date.now(),
  });
}

function formatThirdUmpireReasonLabel(
  reason?: ThirdUmpireReviewReason
): string {
  switch (reason) {
    case "run_out":
      return "Run Out Check";
    case "stumped":
      return "Stumping Check";
    case "caught_fair_catch":
      return "Fair Catch Check";
    case "lbw":
      return "LBW Check";
    case "boundary_check":
      return "Boundary Check";
    default:
      return "Third Umpire Review";
  }
}

function inferDismissalFromThirdUmpireReason(
  reason?: ThirdUmpireReviewReason
): DismissalType {
  switch (reason) {
    case "stumped":
      return "stumped";
    case "caught_fair_catch":
      return "caught";
    case "lbw":
      return "lbw";
    case "run_out":
    default:
      return "run_out";
  }
}

export async function startThirdUmpireReview(
  db: Firestore,
  matchId: string,
  params: {
    reason: ThirdUmpireReviewReason;
    over?: string;
    batterName?: string;
    bowlerName?: string;
    fielderName?: string;
    inningsIndex?: number;
  }
): Promise<{
  review: MatchThirdUmpireReview;
  commentaryFeed: MatchCommentaryEntry[];
}> {
  const ref = doc(db, "cricket_matches", matchId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new Error("Match not found in Firestore.");
  }
  const match = snap.data() as CricketMatchDoc;
  const nowMs = Date.now();
  const innIdx = Math.max(
    0,
    params.inningsIndex ?? Math.max(0, (match.innings?.length ?? 1) - 1)
  );
  const activeInn = match.innings[innIdx];
  const overLabel = params.over?.trim() || activeInn?.overs || "0.0";
  const batter = params.batterName?.trim() || match.liveStrip?.strikerName?.trim();
  const bowler = params.bowlerName?.trim() || match.liveStrip?.bowlerName?.trim();
  const fielder = params.fielderName?.trim();

  const review: MatchThirdUmpireReview = {
    status: "pending",
    reason: params.reason,
    over: overLabel,
    ...(batter ? { batterName: batter } : {}),
    ...(bowler ? { bowlerName: bowler } : {}),
    ...(fielder ? { fielderName: fielder } : {}),
    updatedAtMs: nowMs,
  };

  const reasonLabel = formatThirdUmpireReasonLabel(params.reason);
  const commEntry: MatchCommentaryEntry = {
    id: `comm-3u-pend-${nowMs}`,
    over: overLabel,
    kind: "drs",
    text: `THIRD UMPIRE — DECISION PENDING: ${reasonLabel}${batter ? ` (${batter})` : ""} at ${overLabel} ov.`,
    createdAt: new Date(nowMs).toISOString(),
    inningsIndex: innIdx,
  };
  const nextCommentary = [commEntry, ...(match.commentaryFeed ?? [])].slice(
    0,
    80
  );

  await updateDoc(ref, {
    thirdUmpireReview: review,
    commentaryFeed: nextCommentary,
    updatedAt: nowMs,
  });

  return { review, commentaryFeed: nextCommentary };
}

export async function resolveThirdUmpireReview(
  db: Firestore,
  matchId: string,
  params: {
    verdict: ThirdUmpireVerdict;
    reason?: ThirdUmpireReviewReason;
    dismissalType?: DismissalType;
    fielder?: string;
    fielderIsSubstitute?: boolean;
    bowler?: string;
    dismissedRole?: "striker" | "nonStriker";
    incomingBatter?: string;
    runsAwarded?: number;
    deliveryKind?: LiveDeliveryKind;
    inningsIndex?: number;
    allowQuotaOverride?: boolean;
    allowCompletedOverride?: boolean;
    pushBallToScorecard?: boolean;
  }
): Promise<{
  review: MatchThirdUmpireReview;
  innings: MatchInningsSnapshot[];
  liveStrip: MatchLiveStrip;
  commentaryFeed: MatchCommentaryEntry[];
  liveNote: string;
  activeCelebration: MatchCelebrationEvent | null;
  celebrationHistory: MatchCelebrationEvent[];
  nextInningsIndex: number;
  matchCompleted: boolean;
  nextStatus?: CricketMatchStatus;
  resultSummary?: string;
}> {
  const ref = doc(db, "cricket_matches", matchId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new Error("Match not found in Firestore.");
  }
  const match = snap.data() as CricketMatchDoc;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const innIdx = Math.max(
    0,
    params.inningsIndex ?? Math.max(0, (match.innings?.length ?? 1) - 1)
  );
  const activeInn = match.innings[innIdx];
  const battingTeamCode =
    activeInn?.battingTeamCode ||
    (innIdx % 2 === 0 ? match.teamACode : match.teamBCode);
  const battingTeamName =
    battingTeamCode === match.teamACode ? match.teamAName : match.teamBName;

  const reason = params.reason ?? match.thirdUmpireReview?.reason ?? "run_out";
  const reasonLabel = formatThirdUmpireReasonLabel(reason);
  const cleanRuns = Math.max(0, Math.round(Number(params.runsAwarded) || 0));
  const deliveryKind: LiveDeliveryKind = params.deliveryKind ?? "legal";
  const shouldApplyBall = params.pushBallToScorecard !== false;

  let nextInnings = match.innings ?? [];
  let nextStrip: MatchLiveStrip = match.liveStrip ?? {};
  let nextCommentary = match.commentaryFeed ?? [];
  let nextLiveNote = match.liveNote ?? "";
  let nextActiveCel = match.activeCelebration ?? null;
  let nextCelHist = match.celebrationHistory ?? [];
  let nextInningsIndex = innIdx;
  let matchCompleted = false;
  let nextStatus: CricketMatchStatus | undefined;
  let resultSummary: string | undefined;
  let resolvedOver =
    match.thirdUmpireReview?.over || activeInn?.overs || "0.0";
  let dismissalSummary = "";

  if (params.verdict === "OUT") {
    const dType =
      params.dismissalType ?? inferDismissalFromThirdUmpireReason(reason);
    const fielderName =
      params.fielder?.trim() || match.thirdUmpireReview?.fielderName || "";
    const bowlerName =
      params.bowler?.trim() ||
      match.thirdUmpireReview?.bowlerName ||
      match.liveStrip?.bowlerName ||
      "";
    const strikerOut =
      params.dismissedRole === "nonStriker"
        ? match.liveStrip?.nonStrikerName || match.liveStrip?.strikerName
        : match.liveStrip?.strikerName || match.thirdUmpireReview?.batterName;

    const previewDismissal = formatDismissalLine({
      dismissalType: dType,
      dismissedByFielder: fielderName,
      fielderIsSubstitute: params.fielderIsSubstitute,
      dismissedByBowler: bowlerName,
      status: "",
    });
    dismissalSummary = `${strikerOut || "Batter"} ${previewDismissal}`;

    if (shouldApplyBall) {
      const res = applyLiveBallToMatchState({
        token: "W",
        deliveryKind,
        batRuns: deliveryKind === "legal" || deliveryKind === "no_ball" ? cleanRuns : 0,
        extraRuns:
          deliveryKind === "wide" || deliveryKind === "bye" || deliveryKind === "leg_bye"
            ? cleanRuns
            : undefined,
        isWicket: true,
        inningsList: match.innings ?? [],
        inningsIndex: innIdx,
        battingTeamCode,
        battingTeamName,
        liveStrip: match.liveStrip ?? {},
        commentaryFeed: match.commentaryFeed ?? [],
        wicketDetails: {
          dismissalType: dType,
          fielder: fielderName,
          fielderIsSubstitute: params.fielderIsSubstitute,
          bowler: bowlerName,
          dismissedRole: params.dismissedRole ?? "striker",
          incomingBatter: params.incomingBatter,
        },
        pushCommentary: true,
        entryId: `comm-3u-out-${nowMs}`,
        nowIso,
        nowMs,
        format: match.format,
        oversPerInnings: match.oversPerInnings,
        checkpoints: match.checkpoints,
        activeCelebration: match.activeCelebration ?? null,
        celebrationHistory: match.celebrationHistory ?? [],
        activeDrs: match.activeDrs ?? null,
        teamACode: match.teamACode,
        teamAName: match.teamAName,
        teamBCode: match.teamBCode,
        teamBName: match.teamBName,
        matchStatus: match.status,
        allowQuotaOverride: params.allowQuotaOverride,
        allowCompletedOverride: params.allowCompletedOverride,
      });
      nextInnings = res.inningsList;
      nextStrip = res.liveStrip;
      nextCommentary = res.commentaryFeed;
      nextLiveNote = res.liveNote;
      nextActiveCel = res.activeCelebration;
      nextCelHist = res.celebrationHistory;
      nextInningsIndex = res.nextInningsIndex;
      matchCompleted = res.matchCompleted;
      nextStatus = res.nextStatus;
      resultSummary = res.resultSummary;
      resolvedOver = res.ballLabel;
    }

    const verdictEntry: MatchCommentaryEntry = {
      id: `comm-3u-verdict-${nowMs}`,
      over: resolvedOver,
      kind: "drs",
      text: `THIRD UMPIRE VERDICT: OUT! (${reasonLabel}) — ${dismissalSummary} (${resolvedOver} ov).`,
      createdAt: nowIso,
      inningsIndex: innIdx,
    };
    nextCommentary = [verdictEntry, ...nextCommentary].slice(0, 80);
  } else {
    dismissalSummary =
      cleanRuns > 0
        ? `NOT OUT • ${cleanRuns} run${cleanRuns === 1 ? "" : "s"} awarded`
        : "NOT OUT • Decision overturned / safe";

    if (shouldApplyBall) {
      const res = applyLiveBallToMatchState({
        token: "0",
        deliveryKind,
        batRuns:
          deliveryKind === "legal" || deliveryKind === "no_ball"
            ? cleanRuns
            : 0,
        extraRuns:
          deliveryKind === "wide" ||
          deliveryKind === "bye" ||
          deliveryKind === "leg_bye"
            ? cleanRuns
            : undefined,
        isWicket: false,
        inningsList: match.innings ?? [],
        inningsIndex: innIdx,
        battingTeamCode,
        battingTeamName,
        liveStrip: match.liveStrip ?? {},
        commentaryFeed: match.commentaryFeed ?? [],
        pushCommentary: true,
        entryId: `comm-3u-safe-${nowMs}`,
        nowIso,
        nowMs,
        format: match.format,
        oversPerInnings: match.oversPerInnings,
        checkpoints: match.checkpoints,
        activeCelebration: match.activeCelebration ?? null,
        celebrationHistory: match.celebrationHistory ?? [],
        activeDrs: match.activeDrs ?? null,
        teamACode: match.teamACode,
        teamAName: match.teamAName,
        teamBCode: match.teamBCode,
        teamBName: match.teamBName,
        matchStatus: match.status,
        allowQuotaOverride: params.allowQuotaOverride,
        allowCompletedOverride: params.allowCompletedOverride,
      });
      nextInnings = res.inningsList;
      nextStrip = res.liveStrip;
      nextCommentary = res.commentaryFeed;
      nextLiveNote = res.liveNote;
      nextActiveCel = res.activeCelebration;
      nextCelHist = res.celebrationHistory;
      nextInningsIndex = res.nextInningsIndex;
      matchCompleted = res.matchCompleted;
      nextStatus = res.nextStatus;
      resultSummary = res.resultSummary;
      resolvedOver = res.ballLabel;
    }

    const verdictEntry: MatchCommentaryEntry = {
      id: `comm-3u-verdict-${nowMs}`,
      over: resolvedOver,
      kind: "drs",
      text: `THIRD UMPIRE VERDICT: NOT OUT! (${reasonLabel}) — ${dismissalSummary} (${resolvedOver} ov).`,
      createdAt: nowIso,
      inningsIndex: innIdx,
    };
    nextCommentary = [verdictEntry, ...nextCommentary].slice(0, 80);
  }

  const review: MatchThirdUmpireReview = {
    status: "resolved",
    reason,
    verdict: params.verdict,
    dismissalSummary,
    ...(params.verdict === "NOT_OUT" ? { runsAwarded: cleanRuns } : {}),
    over: resolvedOver,
    ...(match.thirdUmpireReview?.batterName
      ? { batterName: match.thirdUmpireReview.batterName }
      : {}),
    ...(match.thirdUmpireReview?.bowlerName
      ? { bowlerName: match.thirdUmpireReview.bowlerName }
      : {}),
    updatedAtMs: nowMs,
  };

  await saveMatchLiveCenter(db, matchId, {
    innings: nextInnings,
    liveStrip: nextStrip,
    commentaryFeed: nextCommentary,
    liveNote: nextLiveNote,
    activeCelebration: nextActiveCel,
    celebrationHistory: nextCelHist,
    thirdUmpireReview: review,
    ...(matchCompleted && nextStatus
      ? {
          status: nextStatus,
          resultSummary: resultSummary ?? "",
          completedAt: nowMs,
        }
      : {}),
  });

  return {
    review,
    innings: nextInnings,
    liveStrip: nextStrip,
    commentaryFeed: nextCommentary,
    liveNote: nextLiveNote,
    activeCelebration: nextActiveCel,
    celebrationHistory: nextCelHist,
    nextInningsIndex,
    matchCompleted,
    ...(nextStatus ? { nextStatus } : {}),
    ...(resultSummary ? { resultSummary } : {}),
  };
}

export async function clearThirdUmpireReview(
  db: Firestore,
  matchId: string
): Promise<MatchThirdUmpireReview> {
  const idleReview: MatchThirdUmpireReview = {
    status: "idle",
    updatedAtMs: Date.now(),
  };
  await updateDoc(doc(db, "cricket_matches", matchId), {
    thirdUmpireReview: idleReview,
    updatedAt: Date.now(),
  });
  return idleReview;
}

export async function triggerMatchCelebration(
  db: Firestore,
  matchId: string,
  params: {
    kind: MatchCelebrationKind;
    teamSide: "A" | "B";
    playerName: string;
    statLine: string;
    over?: string;
    subtext?: string;
    dismissAfterBalls?: 1 | 2;
    triggeredAtLegalBalls?: number;
    ttlFallbackMs?: number;
  }
): Promise<{
  activeCelebration: MatchCelebrationEvent | null;
  celebrationHistory: MatchCelebrationEvent[];
  deferredToHistory: boolean;
}> {
  const ref = doc(db, "cricket_matches", matchId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new Error("Match not found in Firestore.");
  }
  const match = snap.data() as CricketMatchDoc;
  const nowMs = Date.now();
  const cleanName = params.playerName.trim() || "Player";
  const normKey = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const dismissAfterBalls: 1 | 2 = params.dismissAfterBalls === 1 ? 1 : 2;
  const fallbackMs =
    params.ttlFallbackMs ??
    (match.scoringMode === "checkpoints" ? 30_000 : 180_000);

  const event: MatchCelebrationEvent = sanitizeCelebrationEvent({
    id: `cel-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    key: `manual-${params.kind.toLowerCase()}-${normKey}-${nowMs}`,
    kind: params.kind,
    teamSide: params.teamSide,
    playerName: cleanName,
    statLine: params.statLine.trim() || "Milestone",
    ...(params.over?.trim() ? { over: params.over.trim() } : {}),
    ...(params.subtext?.trim() ? { subtext: params.subtext.trim() } : {}),
    triggeredAtMs: nowMs,
    ...(typeof params.triggeredAtLegalBalls === "number"
      ? { triggeredAtLegalBalls: params.triggeredAtLegalBalls }
      : {}),
    dismissAfterBalls,
    expiresAtMs: nowMs + fallbackMs,
  });

  const isDrsInReview =
    (match.activeDrs?.status ?? match.activeDrs?.outcome) === "IN_REVIEW";

  const reconciled = reconcileCelebrationLifecycle({
    activeCelebration: match.activeCelebration,
    celebrationHistory: match.celebrationHistory,
    currentLegalBalls: params.triggeredAtLegalBalls,
    nowMs,
    newEvents: [event],
    activeDrs: match.activeDrs,
  });

  await updateDoc(ref, {
    activeCelebration: reconciled.activeCelebration,
    celebrationHistory: reconciled.celebrationHistory,
    updatedAt: nowMs,
  });

  return {
    ...reconciled,
    deferredToHistory: isDrsInReview,
  };
}

export async function clearMatchCelebration(
  db: Firestore,
  matchId: string,
  archiveExisting = true
): Promise<{
  activeCelebration: null;
  celebrationHistory: MatchCelebrationEvent[];
}> {
  const ref = doc(db, "cricket_matches", matchId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    return { activeCelebration: null, celebrationHistory: [] };
  }
  const match = snap.data() as CricketMatchDoc;
  let history = [...(match.celebrationHistory ?? [])];
  if (archiveExisting && match.activeCelebration) {
    const clean = sanitizeCelebrationEvent(match.activeCelebration);
    if (!history.some((h) => h.id === clean.id || h.key === clean.key)) {
      history = [clean, ...history].slice(0, 40);
    }
  }
  await updateDoc(ref, {
    activeCelebration: null,
    celebrationHistory: history,
    updatedAt: Date.now(),
  });
  return { activeCelebration: null, celebrationHistory: history };
}

export async function recordDroppedCatchEvent(
  db: Firestore,
  matchId: string,
  params: {
    inningsIndex: number;
    over: string;
    fielderName: string;
    isSubstitute?: boolean;
    batterName?: string;
    bowlerName?: string;
    runsOnChance?: number;
  }
): Promise<{
  event: MatchDroppedCatchEvent;
  droppedCatches: MatchDroppedCatchEvent[];
  commentaryFeed: MatchCommentaryEntry[];
}> {
  const cleanFielder = params.fielderName.trim();
  if (!cleanFielder) {
    throw new Error("Select or enter the fielder who dropped the catch.");
  }
  const ref = doc(db, "cricket_matches", matchId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new Error("Match not found in Firestore.");
  }
  const match = snap.data() as CricketMatchDoc;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const runsOnChance = Math.max(0, Math.round(Number(params.runsOnChance) || 0));

  const event: MatchDroppedCatchEvent = {
    id: `drop-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    inningsIndex: Math.max(0, Math.round(Number(params.inningsIndex) || 0)),
    over: params.over.trim() || "0.0",
    fielderName: cleanFielder,
    ...(params.isSubstitute ? { isSubstitute: true } : {}),
    ...(params.batterName?.trim()
      ? { batterName: params.batterName.trim() }
      : {}),
    ...(params.bowlerName?.trim()
      ? { bowlerName: params.bowlerName.trim() }
      : {}),
    ...(runsOnChance > 0 ? { runsOnChance } : {}),
    createdAt: nowIso,
  };

  const fielderLabel = formatFielderDismissalLabel(
    cleanFielder,
    params.isSubstitute
  );
  const batterLabel = params.batterName?.trim() || "the batter";
  const bowlerPart = params.bowlerName?.trim()
    ? ` off ${params.bowlerName.trim()}`
    : "";
  const runsPart =
    runsOnChance > 0
      ? ` (${runsOnChance} run${runsOnChance === 1 ? "" : "s"} scored on the chance)`
      : "";

  const commEntry: MatchCommentaryEntry = {
    id: `comm-drop-${nowMs}`,
    over: event.over,
    kind: "note",
    text: `DROPPED! ${fielderLabel} drops ${batterLabel}${bowlerPart}${runsPart}.`,
    createdAt: nowIso,
  };

  const nextDrops = [event, ...(match.droppedCatches ?? [])].slice(0, 60);
  const nextCommentary = [commEntry, ...(match.commentaryFeed ?? [])].slice(
    0,
    80
  );

  await updateDoc(ref, {
    droppedCatches: nextDrops,
    commentaryFeed: nextCommentary,
    updatedAt: nowMs,
  });

  return {
    event,
    droppedCatches: nextDrops,
    commentaryFeed: nextCommentary,
  };
}

export async function deleteDroppedCatchEvent(
  db: Firestore,
  matchId: string,
  eventId: string
): Promise<MatchDroppedCatchEvent[]> {
  const ref = doc(db, "cricket_matches", matchId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return [];
  const match = snap.data() as CricketMatchDoc;
  const nextDrops = (match.droppedCatches ?? []).filter(
    (d) => d.id !== eventId
  );
  await updateDoc(ref, {
    droppedCatches: nextDrops,
    updatedAt: Date.now(),
  });
  return nextDrops;
}

export async function deleteCricketMatch(
  db: Firestore,
  matchId: string
): Promise<void> {
  const cleanId = matchId.trim();
  if (!cleanId) return;
  await deleteDoc(doc(db, "cricket_matches", cleanId));
}

function normalizeCommentaryText(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

function buildCommentaryDedupeKey(
  inningsIndex: number,
  over: string,
  text: string
): string {
  return `${Math.max(0, Math.round(inningsIndex))}::${(over ?? "").trim()}::${normalizeCommentaryText(text)}`;
}

/** Merge admin/ball-by-ball commentary first, followed by deduplicated external feed items. */
export function mergeCommentaryFeed(
  primaryFeed: MatchCommentaryEntry[] = [],
  externalItems: MatchExternalCommentaryItem[] = [],
  defaultInningsIndex = 0
): MergedCommentaryItem[] {
  const merged: MergedCommentaryItem[] = [];
  const seenKeys = new Set<string>();
  const fallbackInn = Math.max(0, Math.round(defaultInningsIndex));

  for (const item of primaryFeed) {
    const cleanText = (item.text ?? "").trim();
    if (!cleanText) continue;
    const innIdx =
      typeof item.inningsIndex === "number"
        ? Math.max(0, Math.round(item.inningsIndex))
        : fallbackInn;
    const overStr = (item.over ?? "").trim() || "0.0";
    const key = buildCommentaryDedupeKey(innIdx, overStr, cleanText);
    seenKeys.add(key);
    const parsedMs = Date.parse(item.createdAt || "");
    merged.push({
      id: item.id,
      inningsIndex: innIdx,
      over: overStr,
      text: cleanText,
      kind: item.kind ?? "ball",
      sourceLabel: "Match Desk",
      isExternal: false,
      createdAtMs: Number.isFinite(parsedMs) ? parsedMs : 0,
      ...(item.overSummary ? { overSummary: item.overSummary } : {}),
    });
  }

  const sortedExternal = [...externalItems].sort(
    (a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)
  );

  for (const ext of sortedExternal) {
    const cleanText = (ext.text ?? "").trim();
    if (!cleanText) continue;
    const innIdx = Math.max(0, Math.round(Number(ext.inningsIndex) || 0));
    const overStr = (ext.over ?? "").trim() || "0.0";
    const key = buildCommentaryDedupeKey(innIdx, overStr, cleanText);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    merged.push({
      id: ext.id,
      inningsIndex: innIdx,
      over: overStr,
      text: cleanText,
      kind: ext.kind ?? "ball",
      sourceLabel: (ext.sourceLabel ?? "").trim() || "Live Wire",
      isExternal: true,
      createdAtMs: Number(ext.createdAtMs) || 0,
    });
  }

  return merged;
}

export async function syncExternalCommentaryToMatch(
  db: Firestore,
  matchId: string,
  incomingItems: MatchExternalCommentaryItem[]
): Promise<MatchExternalCommentaryItem[]> {
  const ref = doc(db, "cricket_matches", matchId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new Error("Match not found in Firestore.");
  }
  const match = snap.data() as CricketMatchDoc;
  const existing = match.externalCommentary ?? [];
  const seen = new Set<string>();
  const combined: MatchExternalCommentaryItem[] = [];

  for (const item of [...incomingItems, ...existing]) {
    const cleanText = (item.text ?? "").trim();
    if (!cleanText) continue;
    const innIdx = Math.max(0, Math.round(Number(item.inningsIndex) || 0));
    const overStr = (item.over ?? "").trim() || "0.0";
    const key = buildCommentaryDedupeKey(innIdx, overStr, cleanText);
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push({
      id: item.id?.trim() || `ext-${Date.now()}-${combined.length}`,
      inningsIndex: innIdx,
      over: overStr,
      text: cleanText,
      sourceLabel: (item.sourceLabel ?? "").trim() || "Live Wire",
      kind: item.kind ?? "ball",
      createdAtMs: Number(item.createdAtMs) || Date.now(),
    });
  }

  const trimmed = combined
    .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
    .slice(0, 120);

  await updateDoc(ref, {
    externalCommentary: trimmed,
    updatedAt: Date.now(),
  });

  return trimmed;
}

export async function clearMatchExternalCommentary(
  db: Firestore,
  matchId: string
): Promise<void> {
  await updateDoc(doc(db, "cricket_matches", matchId), {
    externalCommentary: [],
    updatedAt: Date.now(),
  });
}

export interface MatchGraphManhattanPoint {
  over: number;
  teamARuns: number | null;
  teamBRuns: number | null;
  teamAWickets: number;
  teamBWickets: number;
  teamAFow: MatchFallOfWicketEntry[];
  teamBFow: MatchFallOfWicketEntry[];
  teamAEstimated: boolean;
  teamBEstimated: boolean;
}

export interface MatchGraphWormPoint {
  over: number;
  teamACumRuns: number | null;
  teamBCumRuns: number | null;
  teamAWickets: number;
  teamBWickets: number;
  teamAFow: MatchFallOfWicketEntry[];
  teamBFow: MatchFallOfWicketEntry[];
  teamAEstimated: boolean;
  teamBEstimated: boolean;
}

export interface MatchGraphWicketBarPoint {
  over: number;
  teamAWickets: number;
  teamBWickets: number;
  teamACumWickets: number | null;
  teamBCumWickets: number | null;
  teamAMaiden: boolean;
  teamBMaiden: boolean;
  teamAFow: MatchFallOfWicketEntry[];
  teamBFow: MatchFallOfWicketEntry[];
}

export interface MatchGraphRunRatePoint {
  over: number;
  teamACrr: number | null;
  teamBCrr: number | null;
  requiredRr?: number | null;
}

export interface MatchGraphPhaseSummary {
  phase: "powerplay" | "middle" | "death" | "custom";
  label: string;
  oversLabel: string;
  startOver: number;
  endOver: number;
  teamARuns: number | null;
  teamAWickets: number | null;
  teamBRuns: number | null;
  teamBWickets: number | null;
  teamAEstimated: boolean;
  teamBEstimated: boolean;
}

export interface PhaseReconciliationItem {
  phaseRunsSum: number;
  inningsRuns: number;
  delta: number;
  matched: boolean;
}

export interface MatchComparisonGraphs {
  teamACode: string;
  teamAName: string;
  teamBCode: string;
  teamBName: string;
  hasTeamA: boolean;
  hasTeamB: boolean;
  maxOver: number;
  maxPerOverRuns: number;
  maxCumRuns: number;
  maxOverWickets: number;
  maxCrr: number;
  hasEstimatedTeamA: boolean;
  hasEstimatedTeamB: boolean;
  chasingSide: "A" | "B" | null;
  targetRuns: number | null;
  manhattan: MatchGraphManhattanPoint[];
  worm: MatchGraphWormPoint[];
  wicketsBar: MatchGraphWicketBarPoint[];
  runRate: MatchGraphRunRatePoint[];
  phases: MatchGraphPhaseSummary[];
  phaseReconciliation: {
    teamA: PhaseReconciliationItem;
    teamB: PhaseReconciliationItem;
  };
}

function parseFowOverNumber(overStr: string): number {
  const cleaned = (overStr ?? "").trim();
  if (!cleaned) return 1;
  const parts = cleaned.split(".");
  const whole = Math.max(0, Number.parseInt(parts[0] || "0", 10) || 0);
  const balls = parts[1] ? Number.parseInt(parts[1].slice(0, 1), 10) || 0 : 0;
  return Math.max(1, balls > 0 ? whole + 1 : whole);
}

function extractFowEntriesByOver(
  inn?: MatchInningsSnapshot
): Map<number, MatchFallOfWicketEntry[]> {
  const byOver = new Map<number, MatchFallOfWicketEntry[]>();
  if (!inn) return byOver;

  const entries: MatchFallOfWicketEntry[] = [];
  if (inn.fallOfWicketsList && inn.fallOfWicketsList.length > 0) {
    for (const f of inn.fallOfWicketsList) {
      if (f.player?.trim() || f.score?.trim()) {
        entries.push({
          player: f.player.trim() || "Batter",
          score: f.score.trim() || "—",
          over: f.over.trim() || "0.0",
        });
      }
    }
  } else if (inn.fallOfWickets && inn.fallOfWickets.length > 0) {
    for (const raw of inn.fallOfWickets) {
      const m = raw.match(/^\s*([^\s(]+)\s*\(([^,)]+),\s*([^)]+)\)/);
      if (m) {
        entries.push({
          score: m[1].trim(),
          player: m[2].trim(),
          over: m[3].trim(),
        });
      }
    }
  }

  for (const entry of entries) {
    const ov = parseFowOverNumber(entry.over);
    const list = byOver.get(ov) ?? [];
    list.push(entry);
    byOver.set(ov, list);
  }
  return byOver;
}

interface TeamOverBucket {
  over: number;
  runs: number;
  cumRuns: number;
  wickets: number;
  cumWickets: number;
  crr: number;
  isMaiden: boolean;
  estimated: boolean;
  fow: MatchFallOfWicketEntry[];
}

function buildTeamPerOverTimeline(
  inn: MatchInningsSnapshot | undefined,
  innIdx: number,
  checkpoints: MatchCheckpoint[]
): {
  buckets: Map<number, TeamOverBucket>;
  maxOver: number;
  hasEstimated: boolean;
} {
  const buckets = new Map<number, TeamOverBucket>();
  const innCheckpoints = checkpoints
    .filter((cp) => cp.inningsIndex === innIdx && cp.over > 0)
    .sort((a, b) => a.over - b.over);

  if (!inn && innCheckpoints.length === 0) {
    return { buckets, maxOver: 0, hasEstimated: false };
  }

  const fowByOver = extractFowEntriesByOver(inn);
  const ballLogByOver = new Map<
    number,
    {
      runs: number;
      bowlerRuns: number;
      legalBalls: number;
      wickets: number;
    }
  >();

  let maxBallLogOver = 0;
  for (const log of inn?.ballLog ?? []) {
    const ov = deriveDeliveryOverNumber(log.overNumber);
    maxBallLogOver = Math.max(maxBallLogOver, ov);
    const cur = ballLogByOver.get(ov) ?? {
      runs: 0,
      bowlerRuns: 0,
      legalBalls: 0,
      wickets: 0,
    };
    const bat = Math.max(0, Math.round(Number(log.batRuns) || 0));
    const wd = Math.max(0, Math.round(Number(log.wides) || 0));
    const nb = Math.max(0, Math.round(Number(log.noBalls) || 0));
    const b = Math.max(0, Math.round(Number(log.byes) || 0));
    const lb = Math.max(0, Math.round(Number(log.legByes) || 0));
    const pen = Math.max(0, Math.round(Number(log.penalty) || 0));
    cur.runs += bat + wd + nb + b + lb + pen;
    cur.bowlerRuns += bat + wd + nb;
    if (log.isLegalBall) cur.legalBalls += 1;
    if (log.isWicket && log.dismissalType !== "retired_hurt") cur.wickets += 1;
    ballLogByOver.set(ov, cur);
  }

  const totalBallsInInn = inn ? oversStringToTotalBalls(inn.overs) : 0;
  const innMaxOver = totalBallsInInn > 0 ? Math.ceil(totalBallsInInn / 6) : 0;
  const maxCpOver =
    innCheckpoints.length > 0
      ? Math.max(...innCheckpoints.map((cp) => Math.ceil(cp.over)))
      : 0;
  const maxFowOver =
    fowByOver.size > 0 ? Math.max(...Array.from(fowByOver.keys())) : 0;

  const maxOver = Math.max(innMaxOver, maxBallLogOver, maxCpOver, maxFowOver);
  if (maxOver === 0) {
    return { buckets, maxOver: 0, hasEstimated: false };
  }

  // Build ordered cumulative anchors for fallback/interpolation
  interface Anchor {
    over: number;
    cumRuns: number;
    cumWickets: number;
  }
  const anchorMap = new Map<number, Anchor>();
  anchorMap.set(0, { over: 0, cumRuns: 0, cumWickets: 0 });

  for (const cp of innCheckpoints) {
    const ov = Math.max(1, Math.ceil(cp.over));
    anchorMap.set(ov, {
      over: ov,
      cumRuns: parseScoreRuns(cp.teamScore),
      cumWickets: Math.max(0, cp.wickets || 0),
    });
  }

  // Incorporate exact powerplay phase runs for any end-over lacking a checkpoint
  if (inn?.powerplays && inn.powerplays.length > 0) {
    let runningPpRuns = 0;
    for (const pp of inn.powerplays) {
      const m = (pp.overs ?? "").match(/(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)/);
      if (m) {
        const endOv = Math.max(1, Math.ceil(Number(m[2]) || 0));
        if (endOv <= maxOver && (pp.runs || 0) >= 0) {
          runningPpRuns += Math.max(0, Math.round(Number(pp.runs) || 0));
          if (!anchorMap.has(endOv)) {
            anchorMap.set(endOv, {
              over: endOv,
              cumRuns: runningPpRuns,
              cumWickets: 0,
            });
          }
        }
      }
    }
  }

  if (inn && innMaxOver > 0) {
    anchorMap.set(innMaxOver, {
      over: innMaxOver,
      cumRuns: Math.max(0, Math.round(inn.runs || 0)),
      cumWickets: Math.max(0, Math.round(inn.wickets || 0)),
    });
  }

  const anchors = Array.from(anchorMap.values()).sort((a, b) => a.over - b.over);

  // Pre-compute interpolated runs only across unlogged overs within each anchor span so ballLog + estimated reconcile cleanly
  const perOverRuns = new Map<number, { runs: number; estimated: boolean }>();
  for (let i = 1; i < anchors.length; i += 1) {
    const prev = anchors[i - 1];
    const next = anchors[i];
    const unloggedOvers: number[] = [];
    let loggedRunsInSpan = 0;
    for (let ov = prev.over + 1; ov <= Math.min(next.over, maxOver); ov += 1) {
      const bl = ballLogByOver.get(ov);
      if (bl) {
        loggedRunsInSpan += bl.runs;
      } else {
        unloggedOvers.push(ov);
      }
    }
    if (unloggedOvers.length === 0) continue;
    const spanDelta = Math.max(0, next.cumRuns - prev.cumRuns - loggedRunsInSpan);
    const span = unloggedOvers.length;
    const base = Math.floor(spanDelta / span);
    const rem = spanDelta % span;
    for (let step = 0; step < span; step += 1) {
      const ov = unloggedOvers[step];
      const runs = base + (step >= span - rem ? 1 : 0);
      perOverRuns.set(ov, { runs, estimated: span > 1 });
    }
  }

  // Fallback wicket counts by over if FOW and ballLog are both absent
  const checkpointWicketOverMap = new Map<number, number>();
  if (fowByOver.size === 0 && ballLogByOver.size === 0) {
    for (let i = 1; i < anchors.length; i += 1) {
      const prev = anchors[i - 1];
      const next = anchors[i];
      const wDelta = Math.max(0, next.cumWickets - prev.cumWickets);
      if (wDelta > 0) {
        checkpointWicketOverMap.set(next.over, wDelta);
      }
    }
  }

  let runningRuns = 0;
  let runningWickets = 0;
  let hasEstimated = false;

  for (let ov = 1; ov <= maxOver; ov += 1) {
    const bl = ballLogByOver.get(ov);
    const fowList = fowByOver.get(ov) ?? [];
    const interp = perOverRuns.get(ov);

    const runs = bl ? bl.runs : (interp?.runs ?? 0);
    const estimated = bl ? false : Boolean(interp?.estimated);
    if (estimated) hasEstimated = true;

    const wickets = bl
      ? Math.max(bl.wickets, fowList.length)
      : fowList.length > 0
        ? fowList.length
        : (checkpointWicketOverMap.get(ov) ?? 0);

    const isMaiden = Boolean(bl && bl.legalBalls === 6 && bl.bowlerRuns === 0);

    runningRuns += runs;
    runningWickets += wickets;

    // On the exact final partial over (e.g., 18.3), use completed decimal overs for accurate CRR
    const decimalOversAtOv =
      inn && ov === innMaxOver && totalBallsInInn > 0
        ? totalBallsInInn / 6
        : ov;
    const crr =
      decimalOversAtOv > 0
        ? Number((runningRuns / decimalOversAtOv).toFixed(2))
        : 0;

    buckets.set(ov, {
      over: ov,
      runs,
      cumRuns: runningRuns,
      wickets,
      cumWickets: runningWickets,
      crr,
      isMaiden,
      estimated,
      fow: fowList,
    });
  }

  return { buckets, maxOver, hasEstimated };
}

/** Auto-generate Manhattan, Worm, Wickets Bar, Run Rate, and Phase comparison series from innings, ball logs, checkpoints, and FOW data. */
export function buildMatchComparisonGraphs(
  match: CricketMatchDoc,
  options?: { customPhaseRanges?: MatchCustomPhaseRange[] }
): MatchComparisonGraphs {
  const teamACodeUpper = (match.teamACode || "TEAM A").trim().toUpperCase();
  const teamBCodeUpper = (match.teamBCode || "TEAM B").trim().toUpperCase();

  let teamAInnIdx = -1;
  let teamBInnIdx = -1;
  (match.innings ?? []).forEach((inn, idx) => {
    const code = (inn.battingTeamCode ?? "").trim().toUpperCase();
    if (code === teamACodeUpper && teamAInnIdx === -1) {
      teamAInnIdx = idx;
    } else if (code === teamBCodeUpper && teamBInnIdx === -1) {
      teamBInnIdx = idx;
    } else if (teamAInnIdx === -1) {
      teamAInnIdx = idx;
    } else if (teamBInnIdx === -1) {
      teamBInnIdx = idx;
    }
  });

  const innA = teamAInnIdx >= 0 ? match.innings[teamAInnIdx] : undefined;
  const innB = teamBInnIdx >= 0 ? match.innings[teamBInnIdx] : undefined;
  const checkpoints = match.checkpoints ?? [];

  const timelineA = buildTeamPerOverTimeline(innA, teamAInnIdx, checkpoints);
  const timelineB = buildTeamPerOverTimeline(innB, teamBInnIdx, checkpoints);

  const maxOver = Math.max(timelineA.maxOver, timelineB.maxOver);
  const hasTeamA = timelineA.maxOver > 0;
  const hasTeamB = timelineB.maxOver > 0;

  // Determine chasing side & target runs for Required RR calculation
  const cfg = getFormatProjectionConfig(match.format);
  const maxFormatOvers = cfg.maxOvers > 0 ? cfg.maxOvers : 50;
  let chasingSide: "A" | "B" | null = null;
  let targetRuns: number | null =
    typeof match.liveStrip?.targetRuns === "number" &&
    match.liveStrip.targetRuns > 0
      ? match.liveStrip.targetRuns
      : null;

  if (teamAInnIdx >= 0 && teamBInnIdx >= 0) {
    if (teamBInnIdx > teamAInnIdx && innA) {
      chasingSide = "B";
      if (!targetRuns) targetRuns = (innA.runs || 0) + 1;
    } else if (teamAInnIdx > teamBInnIdx && innB) {
      chasingSide = "A";
      if (!targetRuns) targetRuns = (innB.runs || 0) + 1;
    }
  } else if (targetRuns && hasTeamA && !hasTeamB) {
    chasingSide = "A";
  } else if (targetRuns && hasTeamB && !hasTeamA) {
    chasingSide = "B";
  }

  const manhattan: MatchGraphManhattanPoint[] = [];
  const worm: MatchGraphWormPoint[] = [];
  const wicketsBar: MatchGraphWicketBarPoint[] = [];
  const runRate: MatchGraphRunRatePoint[] = [];

  let maxPerOverRuns = 1;
  let maxCumRuns = 1;
  let maxOverWickets = 1;
  let maxCrr = 6;

  for (let ov = 1; ov <= maxOver; ov += 1) {
    const a = timelineA.buckets.get(ov);
    const b = timelineB.buckets.get(ov);

    if (a) {
      maxPerOverRuns = Math.max(maxPerOverRuns, a.runs);
      maxCumRuns = Math.max(maxCumRuns, a.cumRuns);
      maxOverWickets = Math.max(maxOverWickets, a.wickets);
      maxCrr = Math.max(maxCrr, a.crr);
    }
    if (b) {
      maxPerOverRuns = Math.max(maxPerOverRuns, b.runs);
      maxCumRuns = Math.max(maxCumRuns, b.cumRuns);
      maxOverWickets = Math.max(maxOverWickets, b.wickets);
      maxCrr = Math.max(maxCrr, b.crr);
    }

    let requiredRr: number | null = null;
    if (targetRuns && ov < maxFormatOvers) {
      const chasingBucket = chasingSide === "A" ? a : chasingSide === "B" ? b : undefined;
      if (chasingBucket) {
        const remainingOvers = maxFormatOvers - ov;
        const needed = Math.max(0, targetRuns - chasingBucket.cumRuns);
        requiredRr = Number((needed / remainingOvers).toFixed(2));
        maxCrr = Math.max(maxCrr, requiredRr);
      }
    }

    manhattan.push({
      over: ov,
      teamARuns: a ? a.runs : null,
      teamBRuns: b ? b.runs : null,
      teamAWickets: a?.wickets ?? 0,
      teamBWickets: b?.wickets ?? 0,
      teamAFow: a?.fow ?? [],
      teamBFow: b?.fow ?? [],
      teamAEstimated: a?.estimated ?? false,
      teamBEstimated: b?.estimated ?? false,
    });

    worm.push({
      over: ov,
      teamACumRuns: a ? a.cumRuns : null,
      teamBCumRuns: b ? b.cumRuns : null,
      teamAWickets: a?.wickets ?? 0,
      teamBWickets: b?.wickets ?? 0,
      teamAFow: a?.fow ?? [],
      teamBFow: b?.fow ?? [],
      teamAEstimated: a?.estimated ?? false,
      teamBEstimated: b?.estimated ?? false,
    });

    wicketsBar.push({
      over: ov,
      teamAWickets: a?.wickets ?? 0,
      teamBWickets: b?.wickets ?? 0,
      teamACumWickets: a ? a.cumWickets : null,
      teamBCumWickets: b ? b.cumWickets : null,
      teamAMaiden: a?.isMaiden ?? false,
      teamBMaiden: b?.isMaiden ?? false,
      teamAFow: a?.fow ?? [],
      teamBFow: b?.fow ?? [],
    });

    runRate.push({
      over: ov,
      teamACrr: a ? a.crr : null,
      teamBCrr: b ? b.crr : null,
      ...(chasingSide && targetRuns ? { requiredRr } : {}),
    });
  }

  const fmtUpper = (match.format ?? "").trim().toUpperCase();
  const maxFormatOversCap = getMaxInningsOvers(
    match.format,
    match.oversPerInnings
  );
  const effectiveUpperBound = Math.max(
    maxFormatOversCap > 0 ? maxFormatOversCap : 50,
    maxOver
  );

  type RawPhaseDef = {
    phase: "powerplay" | "middle" | "death" | "custom";
    label: string;
    oversLabel: string;
    start: number;
    end: number;
  };

  let phaseDefs: RawPhaseDef[];
  if (options?.customPhaseRanges && options.customPhaseRanges.length > 0) {
    const cleanedCustom = options.customPhaseRanges
      .map((r, i) => {
        const s = Math.max(1, Math.floor(Number(r.start) || 1));
        const e = Math.max(s, Math.floor(Number(r.end) || s));
        return {
          phase: "custom" as const,
          label: r.label?.trim() || `Custom (${s}–${e})`,
          oversLabel: `Ov ${s}–${e}`,
          start: s,
          end: e,
          order: i,
        };
      })
      .sort((a, b) => a.start - b.start || a.order - b.order);

    // Partition non-overlapping custom ranges plus remaining overs cleanly so no over is shadowed or double-counted
    const fullPartition: RawPhaseDef[] = [];
    let cursor = 1;
    for (const c of cleanedCustom) {
      const clampedStart = Math.max(cursor, c.start);
      if (clampedStart > c.end) continue; // Fully shadowed by prior bucket
      if (clampedStart > cursor) {
        const gapEnd = clampedStart - 1;
        fullPartition.push({
          phase: "middle",
          label: `Overs ${cursor}–${gapEnd}`,
          oversLabel: `Ov ${cursor}–${gapEnd}`,
          start: cursor,
          end: gapEnd,
        });
      }
      fullPartition.push({
        phase: "custom",
        label: c.label,
        oversLabel: `Ov ${clampedStart}–${c.end}`,
        start: clampedStart,
        end: c.end,
      });
      cursor = c.end + 1;
    }
    if (cursor <= effectiveUpperBound) {
      fullPartition.push({
        phase: "death",
        label: `Overs ${cursor}–${effectiveUpperBound}`,
        oversLabel: `Ov ${cursor}–${effectiveUpperBound}`,
        start: cursor,
        end: effectiveUpperBound,
      });
    }
    phaseDefs = fullPartition;
  } else if (fmtUpper === "T20" || fmtUpper === "T20I" || fmtUpper === "IPL") {
    phaseDefs = [
      { phase: "powerplay", label: "Powerplay", oversLabel: "Ov 1–6", start: 1, end: 6 },
      { phase: "middle", label: "Middle Overs", oversLabel: "Ov 7–15", start: 7, end: 15 },
      { phase: "death", label: "Death Overs", oversLabel: "Ov 16–20", start: 16, end: Math.max(20, effectiveUpperBound) },
    ];
  } else if (fmtUpper === "ODI") {
    phaseDefs = [
      { phase: "powerplay", label: "Powerplay 1", oversLabel: "Ov 1–10", start: 1, end: 10 },
      { phase: "middle", label: "Middle Overs", oversLabel: "Ov 11–40", start: 11, end: 40 },
      { phase: "death", label: "Death Overs", oversLabel: "Ov 41–50", start: 41, end: Math.max(50, effectiveUpperBound) },
    ];
  } else {
    phaseDefs = [
      { phase: "powerplay", label: "Opening Spell", oversLabel: "Ov 1–15", start: 1, end: 15 },
      { phase: "middle", label: "Middle Session", oversLabel: "Ov 16–40", start: 16, end: 40 },
      { phase: "death", label: "Late Overs", oversLabel: "Ov 41+", start: 41, end: Math.max(41, effectiveUpperBound) },
    ];
  }

  const claimedA = new Set<number>();
  const claimedB = new Set<number>();

  const sumPhase = (
    timeline: Map<number, TeamOverBucket>,
    teamMaxOver: number,
    start: number,
    end: number,
    claimed: Set<number>
  ) => {
    if (teamMaxOver < start) {
      return { runs: null, wickets: null, estimated: false };
    }
    let runs = 0;
    let wickets = 0;
    let estimated = false;
    for (let ov = start; ov <= Math.min(end, teamMaxOver); ov += 1) {
      if (claimed.has(ov)) continue; // Strict non-overlapping guarantee
      claimed.add(ov);
      const b = timeline.get(ov);
      if (b) {
        runs += b.runs;
        wickets += b.wickets;
        if (b.estimated) estimated = true;
      }
    }
    return { runs, wickets, estimated };
  };

  const phases: MatchGraphPhaseSummary[] = phaseDefs.map((def) => {
    const aSum = sumPhase(timelineA.buckets, timelineA.maxOver, def.start, def.end, claimedA);
    const bSum = sumPhase(timelineB.buckets, timelineB.maxOver, def.start, def.end, claimedB);
    return {
      phase: def.phase,
      label: def.label,
      oversLabel: def.oversLabel,
      startOver: def.start,
      endOver: def.end,
      teamARuns: aSum.runs,
      teamAWickets: aSum.wickets,
      teamBRuns: bSum.runs,
      teamBWickets: bSum.wickets,
      teamAEstimated: aSum.estimated,
      teamBEstimated: bSum.estimated,
    };
  });

  const phaseSumA = phases.reduce((s, p) => s + (p.teamARuns ?? 0), 0);
  const phaseSumB = phases.reduce((s, p) => s + (p.teamBRuns ?? 0), 0);
  const innARuns = Math.max(0, Math.round(innA?.runs ?? 0));
  const innBRuns = Math.max(0, Math.round(innB?.runs ?? 0));
  const deltaA = hasTeamA ? innARuns - phaseSumA : 0;
  const deltaB = hasTeamB ? innBRuns - phaseSumB : 0;

  if (process.env.NODE_ENV !== "production" && (deltaA !== 0 || deltaB !== 0)) {
    console.warn(
      "[PhaseReconciliation]",
      `${match.teamACode}: phases=${phaseSumA} vs innings=${innARuns} (delta ${deltaA}) | ${match.teamBCode}: phases=${phaseSumB} vs innings=${innBRuns} (delta ${deltaB})`
    );
  }

  return {
    teamACode: match.teamACode,
    teamAName: match.teamAName,
    teamBCode: match.teamBCode,
    teamBName: match.teamBName,
    hasTeamA,
    hasTeamB,
    maxOver,
    maxPerOverRuns,
    maxCumRuns,
    maxOverWickets,
    maxCrr: Math.ceil(maxCrr * 1.1),
    hasEstimatedTeamA: timelineA.hasEstimated,
    hasEstimatedTeamB: timelineB.hasEstimated,
    chasingSide,
    targetRuns,
    manhattan,
    worm,
    wicketsBar,
    runRate,
    phases,
    phaseReconciliation: {
      teamA: {
        phaseRunsSum: phaseSumA,
        inningsRuns: innARuns,
        delta: deltaA,
        matched: deltaA === 0,
      },
      teamB: {
        phaseRunsSum: phaseSumB,
        inningsRuns: innBRuns,
        delta: deltaB,
        matched: deltaB === 0,
      },
    },
  };
}
