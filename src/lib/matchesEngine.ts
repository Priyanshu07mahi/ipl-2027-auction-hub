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
  LiveScoringMode,
  MatchBatterLine,
  MatchBowlerLine,
  MatchCheckpoint,
  MatchCommentaryEntry,
  MatchCommentaryKind,
  MatchDrsReviews,
  MatchInningsSnapshot,
  MatchLiveStrip,
  MatchOfficialsInfo,
  MatchSquadMember,
  MatchSupportStaffMember,
  MatchTossInfo,
} from "@/types/matches";

export function formatDismissalLine(
  line: Pick<
    MatchBatterLine,
    | "dismissalType"
    | "dismissedByFielder"
    | "dismissedByBowler"
    | "dismissalText"
    | "status"
  >
): string {
  const type = line.dismissalType;
  const fielder = (line.dismissedByFielder ?? "").trim();
  const bowler = (line.dismissedByBowler ?? "").trim();

  if (!type) {
    return (line.dismissalText ?? line.status ?? "not out").trim() || "not out";
  }

  switch (type) {
    case "caught": {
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

export function oversStringToTotalBalls(oversStr: string): number {
  const cleaned = (oversStr ?? "").trim();
  if (!cleaned) return 0;
  const parts = cleaned.split(".");
  const whole = Math.max(0, parseInt(parts[0] || "0", 10) || 0);
  const ballsRaw = parts[1] ? parseInt(parts[1].slice(0, 1), 10) || 0 : 0;
  const balls = Math.min(5, Math.max(0, ballsRaw));
  return whole * 6 + balls;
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
        powerplays: [{ label: "Mandatory", overs: "0.1 - 10", runs: 73 }],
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
    status: "UPCOMING",
    squadDeclared: true,
    teamASquad: INDIA_ODI_SQUAD_TEMPLATE,
    teamBSquad: SL_ODI_SQUAD_2026,
    playingXICaptainA: "Shubman Gill",
    playingXIKeeperA: "KL Rahul",
    playingXICaptainB: "Kusal Mendis",
    playingXIKeeperB: "Kusal Mendis",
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

  if (updatedSquadsCount > 0) {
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
export async function forceReseedSl2026Matches(
  db: Firestore
): Promise<number> {
  const slMatches = OFFICIAL_SEEDED_CRICKET_MATCHES.filter(
    (m) => m.seriesSlug === "sl-in-ind-2026"
  );
  const batch = writeBatch(db);
  for (const seed of slMatches) {
    const ref = doc(db, "cricket_matches", seed.id);
    const snap = await getDoc(ref);
    const existing = snap.exists() ? (snap.data() as CricketMatchDoc) : null;
    batch.set(ref, {
      ...seed,
      ...(existing?.teamALogoUrl ? { teamALogoUrl: existing.teamALogoUrl } : {}),
      ...(existing?.teamBLogoUrl ? { teamBLogoUrl: existing.teamBLogoUrl } : {}),
      updatedAt: Date.now(),
    });
  }
  await batch.commit();
  return slMatches.length;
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
    ballByBallNotes: string;
    innings: MatchInningsSnapshot[];
    teamALogoUrl?: string;
    teamBLogoUrl?: string;
    scoringMode?: LiveScoringMode;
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
      const computedExtrasTotal = b + lb + w + nb + p;
      const hasExtras = Boolean(ex);

      return {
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
                total:
                  typeof ex?.total === "number" && ex.total >= 0
                    ? Math.round(ex.total)
                    : computedExtrasTotal,
              },
            }
          : {}),
        didNotBat: (inn.didNotBat ?? []).map((n) => n.trim()).filter(Boolean),
        fallOfWickets: (inn.fallOfWickets ?? [])
          .map((f) => f.trim())
          .filter(Boolean),
        fallOfWicketsList: (inn.fallOfWicketsList ?? [])
          .filter((f) => f.player.trim() || f.score.trim())
          .map((f) => ({
            player: f.player.trim(),
            score: f.score.trim(),
            over: f.over.trim(),
          })),
        powerplays: (inn.powerplays ?? [])
          .filter((pp) => pp.label.trim() || pp.overs.trim())
          .map((pp) => ({
            label: pp.label.trim() || "Mandatory",
            overs: pp.overs.trim(),
            runs: Math.max(0, Math.round(Number(pp.runs) || 0)),
          })),
        partnerships: (inn.partnerships ?? [])
          .filter((pt) => pt.batter1Name.trim() || pt.batter2Name.trim())
          .map((pt) => ({
            batter1Name: pt.batter1Name.trim(),
            batter1Runs: Math.max(0, Math.round(Number(pt.batter1Runs) || 0)),
            batter1Balls: Math.max(0, Math.round(Number(pt.batter1Balls) || 0)),
            totalRuns: Math.max(0, Math.round(Number(pt.totalRuns) || 0)),
            totalBalls: Math.max(0, Math.round(Number(pt.totalBalls) || 0)),
            batter2Name: pt.batter2Name.trim(),
            batter2Runs: Math.max(0, Math.round(Number(pt.batter2Runs) || 0)),
            batter2Balls: Math.max(0, Math.round(Number(pt.batter2Balls) || 0)),
          })),
        batting: (inn.batting ?? []).map((bLine, bIdx) => {
          const validType: DismissalType | undefined = bLine.dismissalType;
          const fielder = (bLine.dismissedByFielder ?? "").trim();
          const bowler = (bLine.dismissedByBowler ?? "").trim();
          const computedText = formatDismissalLine({
            dismissalType: validType,
            dismissedByFielder: fielder,
            dismissedByBowler: bowler,
            dismissalText: bLine.dismissalText,
            status: bLine.status,
          });
          const finalText = (bLine.dismissalText ?? "").trim() || computedText;
          return {
            id: bLine.id?.trim() || `bat-${idx}-${bIdx}-${Date.now()}`,
            ...(bLine.playerId?.trim() ? { playerId: bLine.playerId.trim() } : {}),
            name: bLine.name.trim(),
            status: finalText || "not out",
            ...(validType ? { dismissalType: validType } : {}),
            ...(fielder ? { dismissedByFielder: fielder } : {}),
            ...(bowler ? { dismissedByBowler: bowler } : {}),
            dismissalText: finalText || "not out",
            runs: Math.max(0, Math.round(Number(bLine.runs) || 0)),
            balls: Math.max(0, Math.round(Number(bLine.balls) || 0)),
            fours: Math.max(0, Math.round(Number(bLine.fours) || 0)),
            sixes: Math.max(0, Math.round(Number(bLine.sixes) || 0)),
          };
        }),
        bowling: (inn.bowling ?? []).map((bw, bwIdx) => ({
          id: bw.id?.trim() || `bowl-${idx}-${bwIdx}-${Date.now()}`,
          name: bw.name.trim(),
          overs: (bw.overs ?? "").trim() || "0.0",
          maidens: Math.max(0, Math.round(Number(bw.maidens) || 0)),
          runs: Math.max(0, Math.round(Number(bw.runs) || 0)),
          wickets: Math.max(0, Math.round(Number(bw.wickets) || 0)),
          noBalls: Math.max(0, Math.round(Number(bw.noBalls) || 0)),
          wides: Math.max(0, Math.round(Number(bw.wides) || 0)),
        })),
      };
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
  await updateDoc(doc(db, "cricket_matches", matchId), {
    status: params.status,
    liveNote: params.liveNote.trim(),
    resultSummary: params.resultSummary.trim(),
    tossSummary: params.tossSummary.trim(),
    playerOfTheMatch: params.playerOfTheMatch.trim(),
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
    teamALogoUrl?: string;
    teamBLogoUrl?: string;
    toss?: MatchTossInfo;
    tossSummary?: string;
    liveStrip?: MatchLiveStrip;
    commentaryFeed?: MatchCommentaryEntry[];
    drsReviews?: MatchDrsReviews;
    matchOfficials?: MatchOfficialsInfo;
    liveNote?: string;
    ballByBallNotes?: string;
    innings?: MatchInningsSnapshot[];
    checkpoints?: MatchCheckpoint[];
  }
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: Date.now(),
  };

  if (params.scoringMode) {
    payload.scoringMode = params.scoringMode;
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
    };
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

  await updateDoc(doc(db, "cricket_matches", matchId), payload);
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

export interface ApplyBallWicketDetails {
  dismissalType: DismissalType;
  fielder?: string;
  bowler?: string;
  dismissedRole?: "striker" | "nonStriker";
  incomingBatter?: string;
}

export interface ApplyLiveBallInput {
  token: BallOutcomeToken;
  extraRuns?: number;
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
}

export interface ApplyLiveBallResult {
  inningsList: MatchInningsSnapshot[];
  liveStrip: MatchLiveStrip;
  commentaryFeed: MatchCommentaryEntry[];
  liveNote: string;
  ballLabel: string;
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

  const prevLegalBalls = oversStringToTotalBalls(inn.overs);
  const isRetiredHurt =
    token === "W" && wicketDetails?.dismissalType === "retired_hurt";
  const isIllegal = token === "WD" || token === "NB";
  const countsAsLegalBall = !isIllegal && !isRetiredHurt;

  const ballOverLabel = `${Math.floor(prevLegalBalls / 6)}.${(prevLegalBalls % 6) + 1}`;
  const nextLegalBalls = countsAsLegalBall ? prevLegalBalls + 1 : prevLegalBalls;
  inn.overs = totalBallsToOversString(nextLegalBalls);

  const extraAmt = Math.max(1, Math.round(input.extraRuns ?? 1));
  let runsScoredThisBall = 0;
  let swapForRuns = false;
  let recentChip: string = token;
  let commKind: MatchCommentaryKind = "ball";
  let commText = "";

  const batLabel = striker || "Batter";
  const bowlLabel = bowlerName || "Bowler";

  if (
    token === "0" ||
    token === "1" ||
    token === "2" ||
    token === "3" ||
    token === "4" ||
    token === "6"
  ) {
    runsScoredThisBall = Number(token);
    inn.runs += runsScoredThisBall;
    if (strikerRow) {
      strikerRow.runs += runsScoredThisBall;
      strikerRow.balls += 1;
      if (runsScoredThisBall === 4) strikerRow.fours += 1;
      if (runsScoredThisBall === 6) strikerRow.sixes += 1;
    }
    if (bowlerRow) {
      const nextBwBalls = oversStringToTotalBalls(bowlerRow.overs) + 1;
      bowlerRow.overs = totalBallsToOversString(nextBwBalls);
      bowlerRow.runs += runsScoredThisBall;
    }
    if (runsScoredThisBall % 2 === 1) swapForRuns = true;
    commText =
      token === "0"
        ? `${bowlLabel} to ${batLabel}, no run.`
        : token === "4"
          ? `FOUR! ${batLabel} cracks it past the ropes off ${bowlLabel}.`
          : token === "6"
            ? `SIX! ${batLabel} launches ${bowlLabel} over the boundary!`
            : `${bowlLabel} to ${batLabel}, ${runsScoredThisBall} run${runsScoredThisBall === 1 ? "" : "s"}.`;
  } else if (token === "WD") {
    inn.runs += 1;
    extras.wides = (extras.wides ?? 0) + 1;
    extras.total = (extras.total ?? 0) + 1;
    if (bowlerRow) {
      bowlerRow.wides = (bowlerRow.wides ?? 0) + 1;
      bowlerRow.runs += 1;
    }
    commText = `Wide ball! ${bowlLabel} strays down the leg/off channel.`;
  } else if (token === "NB") {
    inn.runs += 1;
    extras.noBalls = (extras.noBalls ?? 0) + 1;
    extras.total = (extras.total ?? 0) + 1;
    if (bowlerRow) {
      bowlerRow.noBalls = (bowlerRow.noBalls ?? 0) + 1;
      bowlerRow.runs += 1;
    }
    commText = `No ball called against ${bowlLabel}! Free hit coming up.`;
  } else if (token === "B" || token === "LB") {
    inn.runs += extraAmt;
    if (token === "B") {
      extras.byes = (extras.byes ?? 0) + extraAmt;
      recentChip = extraAmt > 1 ? `${extraAmt}B` : "B";
      commText = `${bowlLabel} to ${batLabel}, ${extraAmt} bye${extraAmt === 1 ? "" : "s"}.`;
    } else {
      extras.legByes = (extras.legByes ?? 0) + extraAmt;
      recentChip = extraAmt > 1 ? `${extraAmt}LB` : "LB";
      commText = `${bowlLabel} to ${batLabel}, ${extraAmt} leg bye${extraAmt === 1 ? "" : "s"}.`;
    }
    extras.total = (extras.total ?? 0) + extraAmt;
    if (strikerRow) {
      strikerRow.balls += 1;
    }
    if (bowlerRow) {
      const nextBwBalls = oversStringToTotalBalls(bowlerRow.overs) + 1;
      bowlerRow.overs = totalBallsToOversString(nextBwBalls);
    }
    if (extraAmt % 2 === 1) swapForRuns = true;
  } else if (token === "W") {
    commKind = "wicket";
    const dType: DismissalType = wicketDetails?.dismissalType ?? "caught";
    const roleOut =
      dType === "run_out" && wicketDetails?.dismissedRole === "nonStriker"
        ? "nonStriker"
        : "striker";
    const dismissedName =
      roleOut === "nonStriker" ? nonStriker || striker : striker || nonStriker;
    const outRow = ensureBatterRow(dismissedName);

    const dismissalText = formatDismissalLine({
      dismissalType: dType,
      dismissedByFielder: wicketDetails?.fielder,
      dismissedByBowler: bowlerName,
      status: "",
    });

    if (dType !== "retired_hurt") {
      inn.wickets = Math.min(10, inn.wickets + 1);
      if (strikerRow) {
        strikerRow.balls += 1;
      }
      if (bowlerRow) {
        const nextBwBalls = oversStringToTotalBalls(bowlerRow.overs) + 1;
        bowlerRow.overs = totalBallsToOversString(nextBwBalls);
        if (dType !== "run_out") {
          bowlerRow.wickets += 1;
        }
      }
      const fowEntry = {
        player: dismissedName || "Batter",
        score: `${inn.runs}-${inn.wickets}`,
        over: inn.overs,
      };
      inn.fallOfWicketsList = [...(inn.fallOfWicketsList ?? []), fowEntry];
      inn.fallOfWickets = [
        ...(inn.fallOfWickets ?? []),
        `${fowEntry.score} (${fowEntry.player}, ${fowEntry.over})`,
      ];
    }

    if (outRow) {
      outRow.dismissalType = dType;
      outRow.dismissedByFielder = wicketDetails?.fielder?.trim() || undefined;
      outRow.dismissedByBowler = bowlerName || undefined;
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

    const outScoreStr = outRow ? ` ${outRow.runs}(${outRow.balls})` : "";
    commText =
      dType === "retired_hurt"
        ? `${dismissedName || "Batter"} retires hurt${outScoreStr}.`
        : `WICKET! ${dismissedName || "Batter"} ${dismissalText}${outScoreStr}! ${inn.battingTeamCode} ${inn.runs}/${inn.wickets} (${inn.overs} ov)`;
  }

  inn.extras = extras;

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

  const nextLiveStrip: MatchLiveStrip = {
    ...input.liveStrip,
    scoringMode: "ball_by_ball",
    strikerName: striker,
    nonStrikerName: nonStriker,
    bowlerName,
    recentBalls: nextRecentBalls,
  };

  let nextCommentary = input.commentaryFeed;
  if (pushCommentary && commText) {
    const newEntry: MatchCommentaryEntry = {
      id: entryId,
      over: ballOverLabel,
      kind: commKind,
      text: commText,
      createdAt: nowIso,
    };
    nextCommentary = [newEntry, ...input.commentaryFeed].slice(0, 80);
  }

  const rr = computeInningsRunRate(inn.runs, inn.overs);
  const nextLiveNote = `${inn.battingTeamCode} ${inn.runs}/${inn.wickets} (${inn.overs} ov • CRR ${rr})`;

  return {
    inningsList: list,
    liveStrip: nextLiveStrip,
    commentaryFeed: nextCommentary,
    liveNote: nextLiveNote,
    ballLabel: inn.overs,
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
}): {
  checkpoints: MatchCheckpoint[];
  inningsList: MatchInningsSnapshot[];
  liveNote: string;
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

  const liveNote = `After ${cleanOver} ov: ${targetInn.battingTeamCode} ${cleanScore}${
    params.note?.trim() ? ` — ${params.note.trim()}` : ""
  }`;

  return {
    checkpoints: nextCheckpoints,
    inningsList: nextInnings,
    liveNote,
  };
}

export async function deleteCricketMatch(
  db: Firestore,
  matchId: string
): Promise<void> {
  const cleanId = matchId.trim();
  if (!cleanId) return;
  await deleteDoc(doc(db, "cricket_matches", cleanId));
}
