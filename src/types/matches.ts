export type CricketFormat = "T20" | "ODI" | "Test";

export type CricketMatchStatus = "UPCOMING" | "LIVE" | "COMPLETED";

export interface MatchBatterLine {
  id: string;
  name: string;
  status: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
}

export interface MatchBowlerLine {
  id: string;
  name: string;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
}

export interface MatchInningsSnapshot {
  id: string;
  inningsNumber: number;
  battingTeamCode: string;
  battingTeamName: string;
  runs: number;
  wickets: number;
  overs: string;
  note?: string;
  batting: MatchBatterLine[];
  bowling: MatchBowlerLine[];
}

export interface MatchSquadMember {
  id: string;
  name: string;
  role: string;
  isCaptain?: boolean;
  isWicketkeeper?: boolean;
  isPlayingXI?: boolean;
}

export interface CricketMatchDoc {
  id: string;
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
  startTimeIso: string;
  startTimeMs: number;
  startTimeDisplayIst: string;
  status: CricketMatchStatus;
  isIndiaMatch: boolean;
  liveNote?: string;
  resultSummary?: string;
  tossSummary?: string;
  innings: MatchInningsSnapshot[];
  squadDeclared: boolean;
  teamASquad: MatchSquadMember[];
  teamBSquad: MatchSquadMember[];
  createdAt: number;
  updatedAt: number;
}
