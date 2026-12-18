import {
  collection,
  deleteDoc,
  doc,
  Firestore,
  getDoc,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import {
  CricketFormat,
  CricketMatchDoc,
  CricketMatchStatus,
  MatchInningsSnapshot,
  MatchSquadMember,
} from "@/types/matches";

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
  if (codes.includes("IND") || codes.includes("INDIA")) return true;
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
  // Interpret naive datetime-local string (YYYY-MM-DDTHH:mm) as +05:30 IST
  const normalizedIso =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(trimmed)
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

export interface SaveFixtureInput {
  id?: string;
  seriesName: string;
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
    venue: venue || "Venue TBA",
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
    innings: existing?.innings ?? [],
    squadDeclared: existing?.squadDeclared ?? false,
    teamASquad: existing?.teamASquad ?? [],
    teamBSquad: existing?.teamBSquad ?? [],
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  await setDoc(docRef, payload);
  return payload;
}

export async function saveMatchScorecardSnapshot(
  db: Firestore,
  matchId: string,
  params: {
    status: CricketMatchStatus;
    liveNote: string;
    resultSummary: string;
    tossSummary: string;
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

  await updateDoc(doc(db, "cricket_matches", matchId), {
    status: params.status,
    liveNote: params.liveNote.trim(),
    resultSummary: params.resultSummary.trim(),
    tossSummary: params.tossSummary.trim(),
    innings: sanitizedInnings,
    updatedAt: Date.now(),
  });
}

export async function saveMatchSquads(
  db: Firestore,
  matchId: string,
  params: {
    squadDeclared: boolean;
    teamASquad: MatchSquadMember[];
    teamBSquad: MatchSquadMember[];
  }
): Promise<void> {
  const cleanSquad = (list: MatchSquadMember[], prefix: string) =>
    list
      .filter((m) => m.name.trim().length > 0)
      .map((m, idx) => ({
        id: m.id?.trim() || `${prefix}-${idx}-${Date.now()}`,
        name: m.name.trim(),
        role: m.role.trim() || "Batter",
        isCaptain: Boolean(m.isCaptain),
        isWicketkeeper: Boolean(m.isWicketkeeper),
        isPlayingXI: Boolean(m.isPlayingXI),
      }));

  await updateDoc(doc(db, "cricket_matches", matchId), {
    squadDeclared: Boolean(params.squadDeclared),
    teamASquad: cleanSquad(params.teamASquad, "sq-a"),
    teamBSquad: cleanSquad(params.teamBSquad, "sq-b"),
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
