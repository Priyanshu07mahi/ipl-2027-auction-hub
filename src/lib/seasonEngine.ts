import {
  collection,
  doc,
  Firestore,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import {
  InningsScore,
  MatchDoc,
  MatchStage,
  MatchStatus,
  NewsItem,
  PointsTableRow,
  TeamDoc,
} from "@/types/ipl";
import { INITIAL_IPL_2027_TEAMS } from "@/lib/seedData";

export const MATCH_STAGE_LABEL: Record<MatchStage, string> = {
  LEAGUE: "League Stage",
  QUALIFIER_1: "Qualifier 1",
  ELIMINATOR: "Eliminator",
  QUALIFIER_2: "Qualifier 2",
  FINAL: "IPL 2027 Final",
};

const VALID_STAGES: MatchStage[] = [
  "LEAGUE",
  "QUALIFIER_1",
  "ELIMINATOR",
  "QUALIFIER_2",
  "FINAL",
];

const VALID_TEAM_CODES = new Set(INITIAL_IPL_2027_TEAMS.map((t) => t.code));

export function isValidCricketOvers(oversStr: string): boolean {
  const trimmed = oversStr.trim();
  if (!/^\d{1,2}(\.\d)?$/.test(trimmed)) return false;
  const [wholeStr, ballsStr] = trimmed.split(".");
  const whole = Number(wholeStr);
  const balls = ballsStr ? Number(ballsStr) : 0;
  if (!Number.isFinite(whole) || !Number.isFinite(balls)) return false;
  if (balls < 0 || balls > 5) return false;
  if (whole > 20 || (whole === 20 && balls > 0)) return false;
  return true;
}

/**
 * Converts cricket overs notation ("18.3" = 18 overs and 3 balls) into
 * decimal overs (18.5). Validates .0 to .5 balls cleanly.
 */
export function cricketOversToDecimal(oversStr: string): number {
  const cleaned = (oversStr || "0").trim();
  if (!cleaned) return 0;
  const [wholeRaw, ballsRaw] = cleaned.split(".");
  const whole = Math.max(0, parseInt(wholeRaw || "0", 10) || 0);
  const balls = ballsRaw ? parseInt(ballsRaw.charAt(0), 10) || 0 : 0;
  const clampedBalls = Math.min(5, Math.max(0, balls));
  return whole + clampedBalls / 6;
}

/**
 * Official IPL NRR denominator rule:
 * If a team is bowled out (isAllOut or wickets >= 10) before completing
 * its full quota, the full quota (maxOvers ?? 20) is counted for NRR.
 */
export function effectiveOversForNrr(score: InningsScore): number {
  const quota = score.maxOvers && score.maxOvers > 0 ? score.maxOvers : 20;
  if (score.isAllOut || score.wickets >= 10) {
    return quota;
  }
  return cricketOversToDecimal(score.overs);
}

export function formatInningsShort(score?: InningsScore | null): string {
  if (!score) return "—";
  return `${score.runs}/${score.wickets} (${score.overs} ov)`;
}

export function formatNrr(nrr: number): string {
  if (!Number.isFinite(nrr) || Math.abs(nrr) < 0.0005) return "0.000";
  const sign = nrr > 0 ? "+" : "";
  return `${sign}${nrr.toFixed(3)}`;
}

/**
 * Automatically computes and ranks the 10-team IPL 2027 Points Table & NRR
 * from COMPLETED and ABANDONED LEAGUE matches.
 */
export function computePointsTable(
  teams: TeamDoc[],
  matches: MatchDoc[]
): PointsTableRow[] {
  const baseTeams =
    teams.length > 0 ? teams : INITIAL_IPL_2027_TEAMS;

  const rowMap = new Map<string, PointsTableRow>();
  for (const t of baseTeams) {
    rowMap.set(t.code, {
      rank: 0,
      teamCode: t.code,
      teamName: t.name,
      shortName: t.shortName,
      logoUrl: t.logoUrl ?? null,
      primaryColor: t.primaryColor,
      secondaryColor: t.secondaryColor,
      played: 0,
      won: 0,
      lost: 0,
      noResult: 0,
      points: 0,
      nrr: 0,
      runsFor: 0,
      oversFacedDecimal: 0,
      runsAgainst: 0,
      oversBowledDecimal: 0,
      recentForm: [],
    });
  }

  const leagueMatches = matches
    .filter(
      (m) =>
        m.stage === "LEAGUE" &&
        (m.status === "COMPLETED" || m.status === "ABANDONED")
    )
    .slice()
    .sort((a, b) => a.matchNo - b.matchNo || a.timestamp - b.timestamp);

  for (const m of leagueMatches) {
    const rowA = rowMap.get(m.teamACode);
    const rowB = rowMap.get(m.teamBCode);
    if (!rowA || !rowB) continue;

    rowA.played += 1;
    rowB.played += 1;

    const isNoResult =
      m.status === "ABANDONED" ||
      !m.winnerCode ||
      m.winnerCode === "NR";

    if (isNoResult) {
      rowA.noResult += 1;
      rowB.noResult += 1;
      rowA.points += 1;
      rowB.points += 1;
      rowA.recentForm.push("NR");
      rowB.recentForm.push("NR");
      // Abandoned / NR matches are excluded from NRR totals per IPL rules.
      continue;
    }

    if (m.winnerCode === m.teamACode) {
      rowA.won += 1;
      rowA.points += 2;
      rowB.lost += 1;
      rowA.recentForm.push("W");
      rowB.recentForm.push("L");
    } else if (m.winnerCode === m.teamBCode) {
      rowB.won += 1;
      rowB.points += 2;
      rowA.lost += 1;
      rowB.recentForm.push("W");
      rowA.recentForm.push("L");
    }

    if (m.teamAScore && m.teamBScore) {
      const aOversFor = effectiveOversForNrr(m.teamAScore);
      const bOversFor = effectiveOversForNrr(m.teamBScore);

      if (aOversFor > 0 && bOversFor > 0) {
        rowA.runsFor += m.teamAScore.runs;
        rowA.oversFacedDecimal += aOversFor;
        rowA.runsAgainst += m.teamBScore.runs;
        rowA.oversBowledDecimal += bOversFor;

        rowB.runsFor += m.teamBScore.runs;
        rowB.oversFacedDecimal += bOversFor;
        rowB.runsAgainst += m.teamAScore.runs;
        rowB.oversBowledDecimal += aOversFor;
      }
    }
  }

  const rows = Array.from(rowMap.values()).map((row) => {
    const forRate =
      row.oversFacedDecimal > 0 ? row.runsFor / row.oversFacedDecimal : 0;
    const againstRate =
      row.oversBowledDecimal > 0 ? row.runsAgainst / row.oversBowledDecimal : 0;
    const nrr =
      row.oversFacedDecimal > 0 && row.oversBowledDecimal > 0
        ? forRate - againstRate
        : 0;

    return {
      ...row,
      nrr,
      recentForm: row.recentForm.slice(-5),
    };
  });

  rows.sort(
    (a, b) =>
      b.points - a.points ||
      b.won - a.won ||
      b.nrr - a.nrr ||
      a.teamCode.localeCompare(b.teamCode)
  );

  return rows.map((row, idx) => ({
    ...row,
    rank: idx + 1,
  }));
}

function normalizeTeamCode(raw: string): string {
  const code = raw.trim().toUpperCase();
  if (!VALID_TEAM_CODES.has(code)) {
    throw new Error(`Invalid team code "${raw}". Expected one of the 10 IPL franchises.`);
  }
  return code;
}

function normalizeStage(raw: string): MatchStage {
  const upper = raw.trim().toUpperCase().replace(/\s+/g, "_");
  if ((VALID_STAGES as string[]).includes(upper)) return upper as MatchStage;
  if (upper === "Q1") return "QUALIFIER_1";
  if (upper === "Q2") return "QUALIFIER_2";
  if (upper === "ELIM") return "ELIMINATOR";
  return "LEAGUE";
}

function parseTimestampFromStartTime(startTimeIst: string, fallback: number): number {
  const parsed = Date.parse(startTimeIst);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export async function createOrUpdateMatch(
  db: Firestore,
  input: {
    id?: string;
    matchNo: number;
    stage: MatchStage;
    teamACode: string;
    teamBCode: string;
    venue: string;
    startTimeIst: string;
    status?: MatchStatus;
  }
): Promise<MatchDoc> {
  const teamACode = normalizeTeamCode(input.teamACode);
  const teamBCode = normalizeTeamCode(input.teamBCode);
  if (teamACode === teamBCode) {
    throw new Error("Team A and Team B must be two different franchises.");
  }

  const venue = input.venue.trim();
  const startTimeIst = input.startTimeIst.trim();
  if (!venue) throw new Error("Venue is required.");
  if (!startTimeIst) throw new Error("Date & IST kickoff time is required.");

  const matchNo = Math.max(1, Math.round(Number(input.matchNo) || 1));
  const now = Date.now();
  const matchRef = input.id
    ? doc(db, "matches", input.id)
    : doc(collection(db, "matches"));

  let existing: MatchDoc | null = null;
  if (input.id) {
    const snap = await getDoc(matchRef);
    if (snap.exists()) existing = snap.data() as MatchDoc;
  }

  const payload: MatchDoc = {
    ...(existing ?? {}),
    id: matchRef.id,
    matchNo,
    stage: input.stage,
    teamACode,
    teamBCode,
    venue,
    startTimeIst,
    timestamp: parseTimestampFromStartTime(startTimeIst, now + matchNo),
    status: input.status ?? existing?.status ?? "UPCOMING",
    updatedAt: now,
  };

  await setDoc(matchRef, payload, { merge: true });
  return payload;
}

/**
 * Bulk-imports official IPL 2027 fixtures from either JSON array or CSV lines:
 * CSV columns: matchNo,stage,teamACode,teamBCode,venue,startTimeIst
 */
export async function bulkImportMatches(
  db: Firestore,
  rawInput: string
): Promise<{ importedCount: number }> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error("Paste JSON or CSV fixtures to import.");
  }

  const now = Date.now();
  const parsedRows: Array<{
    matchNo: number;
    stage: MatchStage;
    teamACode: string;
    teamBCode: string;
    venue: string;
    startTimeIst: string;
  }> = [];

  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    let jsonData: unknown;
    try {
      jsonData = JSON.parse(trimmed);
    } catch {
      throw new Error("Invalid JSON syntax for schedule import.");
    }
    if (!Array.isArray(jsonData) || jsonData.length === 0) {
      throw new Error("Schedule JSON must be a non-empty array of match objects.");
    }
    for (let i = 0; i < jsonData.length; i++) {
      const r = jsonData[i] as Record<string, unknown>;
      const teamACode = normalizeTeamCode(String(r.teamACode ?? r.teamA ?? ""));
      const teamBCode = normalizeTeamCode(String(r.teamBCode ?? r.teamB ?? ""));
      if (teamACode === teamBCode) {
        throw new Error(`Match row ${i + 1}: Team A and Team B cannot be identical.`);
      }
      const venue = String(r.venue ?? "").trim();
      const startTimeIst = String(r.startTimeIst ?? r.date ?? "").trim();
      if (!venue || !startTimeIst) {
        throw new Error(`Match row ${i + 1}: venue and startTimeIst are required.`);
      }
      parsedRows.push({
        matchNo: Math.max(1, Number(r.matchNo ?? i + 1) || i + 1),
        stage: normalizeStage(String(r.stage ?? "LEAGUE")),
        teamACode,
        teamBCode,
        venue,
        startTimeIst,
      });
    }
  } else {
    const lines = trimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx];
      if (idx === 0 && line.toLowerCase().includes("teamacode")) {
        continue;
      }
      const cols = line.split(",").map((c) => c.trim());
      if (cols.length < 6) {
        throw new Error(
          `CSV line ${idx + 1} needs 6 columns: matchNo,stage,teamACode,teamBCode,venue,startTimeIst`
        );
      }
      const [matchNoRaw, stageRaw, teamARaw, teamBRaw, venue, ...timeRest] = cols;
      const startTimeIst = timeRest.join(", ").trim();
      const teamACode = normalizeTeamCode(teamARaw);
      const teamBCode = normalizeTeamCode(teamBRaw);
      if (teamACode === teamBCode) {
        throw new Error(`CSV line ${idx + 1}: Team A and Team B cannot be identical.`);
      }
      if (!venue || !startTimeIst) {
        throw new Error(`CSV line ${idx + 1}: venue and startTimeIst are required.`);
      }
      parsedRows.push({
        matchNo: Math.max(1, Number(matchNoRaw) || parsedRows.length + 1),
        stage: normalizeStage(stageRaw),
        teamACode,
        teamBCode,
        venue,
        startTimeIst,
      });
    }
  }

  if (parsedRows.length === 0) {
    throw new Error("No valid fixture rows were found in the input.");
  }

  const CHUNK = 450;
  for (let i = 0; i < parsedRows.length; i += CHUNK) {
    const slice = parsedRows.slice(i, i + CHUNK);
    const batch = writeBatch(db);
    for (const row of slice) {
      const ref = doc(collection(db, "matches"));
      const matchDoc: MatchDoc = {
        id: ref.id,
        matchNo: row.matchNo,
        stage: row.stage,
        teamACode: row.teamACode,
        teamBCode: row.teamBCode,
        venue: row.venue,
        startTimeIst: row.startTimeIst,
        timestamp: parseTimestampFromStartTime(row.startTimeIst, now + row.matchNo),
        status: "UPCOMING",
        teamAScore: null,
        teamBScore: null,
        winnerCode: null,
        superOverWinnerCode: null,
        resultSummary: "",
        liveNote: "",
        playerOfMatch: "",
        updatedAt: now,
      };
      batch.set(ref, matchDoc);
    }
    await batch.commit();
  }

  return { importedCount: parsedRows.length };
}

export async function updateLiveMatchScore(
  db: Firestore,
  matchId: string,
  params: {
    teamAScore: InningsScore;
    teamBScore: InningsScore;
    liveNote?: string;
  }
): Promise<void> {
  if (!isValidCricketOvers(params.teamAScore.overs)) {
    throw new Error(
      `Invalid Team A overs "${params.teamAScore.overs}". Use 0.0 to 20.0 (balls .0–.5).`
    );
  }
  if (!isValidCricketOvers(params.teamBScore.overs)) {
    throw new Error(
      `Invalid Team B overs "${params.teamBScore.overs}". Use 0.0 to 20.0 (balls .0–.5).`
    );
  }

  await setDoc(
    doc(db, "matches", matchId),
    {
      status: "LIVE" as MatchStatus,
      teamAScore: {
        runs: Math.max(0, Math.round(params.teamAScore.runs)),
        wickets: Math.min(10, Math.max(0, Math.round(params.teamAScore.wickets))),
        overs: params.teamAScore.overs.trim(),
        isAllOut: Boolean(params.teamAScore.isAllOut),
        maxOvers: params.teamAScore.maxOvers ?? 20,
      },
      teamBScore: {
        runs: Math.max(0, Math.round(params.teamBScore.runs)),
        wickets: Math.min(10, Math.max(0, Math.round(params.teamBScore.wickets))),
        overs: params.teamBScore.overs.trim(),
        isAllOut: Boolean(params.teamBScore.isAllOut),
        maxOvers: params.teamBScore.maxOvers ?? 20,
      },
      liveNote: params.liveNote?.trim() ?? "",
      updatedAt: Date.now(),
    },
    { merge: true }
  );
}

export async function finalizeMatchResult(
  db: Firestore,
  matchId: string,
  params: {
    status: "COMPLETED" | "ABANDONED";
    teamAScore?: InningsScore | null;
    teamBScore?: InningsScore | null;
    winnerCode: string | null;
    superOverWinnerCode?: string | null;
    resultSummary: string;
    playerOfMatch?: string;
  }
): Promise<void> {
  const matchRef = doc(db, "matches", matchId);
  const matchSnap = await getDoc(matchRef);
  if (!matchSnap.exists()) {
    throw new Error("Match document was not found.");
  }
  const existing = matchSnap.data() as MatchDoc;

  if (params.status === "COMPLETED") {
    if (params.teamAScore && !isValidCricketOvers(params.teamAScore.overs)) {
      throw new Error(
        `Invalid Team A overs "${params.teamAScore.overs}". Use 0.0 to 20.0 (balls .0–.5).`
      );
    }
    if (params.teamBScore && !isValidCricketOvers(params.teamBScore.overs)) {
      throw new Error(
        `Invalid Team B overs "${params.teamBScore.overs}". Use 0.0 to 20.0 (balls .0–.5).`
      );
    }
  }

  const cleanResult =
    params.resultSummary.trim() ||
    (params.status === "ABANDONED"
      ? "Match abandoned — 1 point each"
      : params.winnerCode
        ? `${params.winnerCode} won`
        : "Match completed");

  const normalizedA: InningsScore | null =
    params.teamAScore
      ? {
          runs: Math.max(0, Math.round(params.teamAScore.runs)),
          wickets: Math.min(10, Math.max(0, Math.round(params.teamAScore.wickets))),
          overs: params.teamAScore.overs.trim(),
          isAllOut:
            Boolean(params.teamAScore.isAllOut) ||
            params.teamAScore.wickets >= 10,
          maxOvers: params.teamAScore.maxOvers ?? 20,
        }
      : null;

  const normalizedB: InningsScore | null =
    params.teamBScore
      ? {
          runs: Math.max(0, Math.round(params.teamBScore.runs)),
          wickets: Math.min(10, Math.max(0, Math.round(params.teamBScore.wickets))),
          overs: params.teamBScore.overs.trim(),
          isAllOut:
            Boolean(params.teamBScore.isAllOut) ||
            params.teamBScore.wickets >= 10,
          maxOvers: params.teamBScore.maxOvers ?? 20,
        }
      : null;

  const now = Date.now();
  const batch = writeBatch(db);

  batch.set(
    matchRef,
    {
      status: params.status,
      teamAScore: normalizedA,
      teamBScore: normalizedB,
      winnerCode:
        params.status === "ABANDONED" ? "NR" : params.winnerCode ?? null,
      superOverWinnerCode: params.superOverWinnerCode ?? null,
      resultSummary: cleanResult,
      playerOfMatch: params.playerOfMatch?.trim() ?? "",
      liveNote: "",
      updatedAt: now,
    },
    { merge: true }
  );

  // Upsert automatic MATCH_RESULT entry in news_feed keyed by sourceRefId: matchId
  const newsRef = doc(db, "news_feed", `match-${matchId}`);
  const existingNewsSnap = await getDoc(newsRef);

  const stageLabel = MATCH_STAGE_LABEL[existing.stage] ?? "Match";
  const scoreLine =
    normalizedA && normalizedB
      ? `${existing.teamACode} ${formatInningsShort(normalizedA)} vs ${existing.teamBCode} ${formatInningsShort(normalizedB)} • `
      : "";
  const potmLine = params.playerOfMatch?.trim()
    ? ` • Player of the Match: ${params.playerOfMatch.trim()}`
    : "";

  const newsPayload: NewsItem = {
    id: newsRef.id,
    category: "MATCH_RESULT",
    title: `Match #${existing.matchNo} (${stageLabel}): ${existing.teamACode} vs ${existing.teamBCode} — ${cleanResult}`,
    body: `${scoreLine}${cleanResult}${potmLine} (${existing.venue})`,
    createdAt: existingNewsSnap.exists()
      ? (existingNewsSnap.data() as NewsItem).createdAt
      : now,
    ...(existingNewsSnap.exists() ? { updatedAt: now } : {}),
    sourceRefId: matchId,
    isManual: false,
  };

  batch.set(newsRef, newsPayload);
  await batch.commit();
}

export async function deleteMatch(
  db: Firestore,
  matchId: string
): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, "matches", matchId));
  batch.delete(doc(db, "news_feed", `match-${matchId}`));

  const linkedNewsSnap = await getDocs(
    query(collection(db, "news_feed"), where("sourceRefId", "==", matchId))
  );
  linkedNewsSnap.forEach((d) => {
    batch.delete(d.ref);
  });

  await batch.commit();
}
