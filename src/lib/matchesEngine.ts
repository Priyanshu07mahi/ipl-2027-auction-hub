import {
  collection,
  deleteDoc,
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
  MatchBatterLine,
  MatchBowlerLine,
  MatchInningsSnapshot,
  MatchSquadMember,
} from "@/types/matches";

export const COMPLETED_HOME_RETENTION_MS = 30 * 60 * 60 * 1000;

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
  const balls = Math.min(5, Math.max(0, ballsRaw));
  return whole + balls / 6;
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

export function computeInningsRunRate(runs: number, oversStr: string): string {
  const decimalOvers = oversStringToDecimal(oversStr);
  if (decimalOvers <= 0) return "0.00";
  return (runs / decimalOvers).toFixed(2);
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
  maidens = 0
): MatchBowlerLine {
  return { id, name, overs, maidens, runs, wickets };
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
  innings?: MatchInningsSnapshot[];
  squadDeclared?: boolean;
  teamASquad?: MatchSquadMember[];
  teamBSquad?: MatchSquadMember[];
  playingXIA?: string[];
  playingXICaptainA?: string;
  playingXIKeeperA?: string;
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
    ...(completedAt ? { completedAt } : {}),
    innings: params.innings ?? [],
    squadDeclared: Boolean(params.squadDeclared),
    teamASquad: poolA,
    teamBSquad: poolB,
    teamASquadPool: poolA,
    teamBSquadPool: poolB,
    playingXIA: params.playingXIA ?? [],
    playingXIB: [],
    ...(params.playingXICaptainA
      ? { playingXICaptainA: params.playingXICaptainA }
      : {}),
    ...(params.playingXIKeeperA
      ? { playingXIKeeperA: params.playingXIKeeperA }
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
    resultSummary: "Sri Lanka won by 6 wickets",
    playerOfTheMatch: "Kusal Mendis",
    squadDeclared: true,
    teamASquad: INDIA_ODI_SQUAD_TEMPLATE,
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
    playingXICaptainA: "Shubman Gill",
    playingXIKeeperA: "KL Rahul",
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
    resultSummary: "India won by 96 runs",
    playerOfTheMatch: "Rohit Sharma",
    squadDeclared: true,
    teamASquad: INDIA_ODI_SQUAD_TEMPLATE,
    playingXICaptainA: "Shubman Gill",
    playingXIKeeperA: "KL Rahul",
    innings: [
      {
        id: "sl-ind-odi2-inn1",
        inningsNumber: 1,
        battingTeamCode: "IND",
        battingTeamName: "India",
        runs: 397,
        wickets: 8,
        overs: "50.0",
        note: "1st Innings",
        fallOfWickets: [
          "1-143",
          "2-187",
          "3-287",
          "4-320",
          "5-340",
          "6-385",
          "7-396",
          "8-396",
        ],
        batting: [bat("o2-b1", "Rohit Sharma", "out", 179, 122)],
        bowling: [],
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
        batting: [],
        bowling: [],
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
    status: "UPCOMING",
    squadDeclared: true,
    teamASquad: INDIA_ODI_SQUAD_TEMPLATE,
    playingXICaptainA: "Shubman Gill",
    playingXIKeeperA: "KL Rahul",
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
    playingXICaptainA: "Shreyas Iyer",
    playingXIKeeperA: "Ishan Kishan",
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
    playingXICaptainA: "Shreyas Iyer",
    playingXIKeeperA: "Ishan Kishan",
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
    playingXICaptainA: "Shreyas Iyer",
    playingXIKeeperA: "Ishan Kishan",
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
    startTimeIsoInput: "2027-01-03T13:30:00+05:30",
    status: "UPCOMING",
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
    venue: "Rajiv Gandhi Int'l Stadium, Hyderabad",
    startTimeIsoInput: "2027-01-06T13:30:00+05:30",
    status: "UPCOMING",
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
    startTimeIsoInput: "2027-01-09T13:30:00+05:30",
    status: "UPCOMING",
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
 * Idempotent, non-destructive seed helper: writes only deterministic match IDs
 * that do not yet exist in `cricket_matches`. Never overwrites manual admin
 * edits or custom series/matches.
 */
export async function syncOfficialCricketSchedules(
  db: Firestore
): Promise<{ createdCount: number; skippedCount: number }> {
  const existingSnap = await getDocs(collection(db, "cricket_matches"));
  const existingIds = new Set(existingSnap.docs.map((d) => d.id));

  const missing = OFFICIAL_SEEDED_CRICKET_MATCHES.filter(
    (m) => !existingIds.has(m.id)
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

  return {
    createdCount: missing.length,
    skippedCount: OFFICIAL_SEEDED_CRICKET_MATCHES.length - missing.length,
  };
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
  teamBCode: string;
  teamBName: string;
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
      teamBCode,
      teamBName,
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
      teamBCode,
      teamBName,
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
    ballByBallNotes: string;
    innings: MatchInningsSnapshot[];
  }
): Promise<void> {
  const sanitizedInnings: MatchInningsSnapshot[] = params.innings.map(
    (inn, idx) => ({
      id: inn.id?.trim() || `inn-${idx + 1}-${Date.now()}`,
      inningsNumber: inn.inningsNumber || idx + 1,
      battingTeamCode: inn.battingTeamCode.trim().toUpperCase(),
      battingTeamName: inn.battingTeamName.trim(),
      runs: Math.max(0, Math.round(Number(inn.runs) || 0)),
      wickets: Math.min(10, Math.max(0, Math.round(Number(inn.wickets) || 0))),
      overs: (inn.overs ?? "").trim() || "0.0",
      note: (inn.note ?? "").trim(),
      fallOfWickets: (inn.fallOfWickets ?? [])
        .map((f) => f.trim())
        .filter(Boolean),
      batting: (inn.batting ?? []).map((b, bIdx) => ({
        id: b.id?.trim() || `bat-${idx}-${bIdx}-${Date.now()}`,
        name: b.name.trim(),
        status: b.status.trim() || "not out",
        runs: Math.max(0, Math.round(Number(b.runs) || 0)),
        balls: Math.max(0, Math.round(Number(b.balls) || 0)),
        fours: Math.max(0, Math.round(Number(b.fours) || 0)),
        sixes: Math.max(0, Math.round(Number(b.sixes) || 0)),
      })),
      bowling: (inn.bowling ?? []).map((bw, bwIdx) => ({
        id: bw.id?.trim() || `bowl-${idx}-${bwIdx}-${Date.now()}`,
        name: bw.name.trim(),
        overs: (bw.overs ?? "").trim() || "0.0",
        maidens: Math.max(0, Math.round(Number(bw.maidens) || 0)),
        runs: Math.max(0, Math.round(Number(bw.runs) || 0)),
        wickets: Math.max(0, Math.round(Number(bw.wickets) || 0)),
      })),
    })
  );

  const now = Date.now();
  await updateDoc(doc(db, "cricket_matches", matchId), {
    status: params.status,
    liveNote: params.liveNote.trim(),
    resultSummary: params.resultSummary.trim(),
    tossSummary: params.tossSummary.trim(),
    playerOfTheMatch: params.playerOfTheMatch.trim(),
    ballByBallNotes: params.ballByBallNotes.trim(),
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
  }
): Promise<void> {
  const cleanPool = (
    list: MatchSquadMember[],
    prefix: string,
    xiSet: Set<string>,
    capName: string,
    wkName: string
  ) =>
    list
      .filter((m) => m.name.trim().length > 0)
      .map((m, idx) => {
        const cleanName = m.name.trim();
        return {
          id: m.id?.trim() || `${prefix}-${idx}-${Date.now()}`,
          name: cleanName,
          role: m.role.trim() || "Batter",
          isCaptain: capName ? cleanName === capName : Boolean(m.isCaptain),
          isViceCaptain: Boolean(m.isViceCaptain),
          isWicketkeeper: wkName
            ? cleanName === wkName
            : Boolean(m.isWicketkeeper),
          isPlayingXI: xiSet.has(cleanName) || Boolean(m.isPlayingXI),
        };
      });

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
    updatedAt: Date.now(),
  });
}

export async function deleteCricketMatch(
  db: Firestore,
  matchId: string
): Promise<void> {
  const cleanId = matchId.trim();
  if (!cleanId) return;
  await deleteDoc(doc(db, "cricket_matches", cleanId));
}
