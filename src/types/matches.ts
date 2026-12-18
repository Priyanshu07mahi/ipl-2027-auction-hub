export type CricketFormat = "T20" | "T20I" | "ODI" | "Test";

export type CricketMatchStatus = "UPCOMING" | "LIVE" | "COMPLETED";

export type CricketGender = "MEN" | "WOMEN";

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
  fallOfWickets?: string[];
  batting: MatchBatterLine[];
  bowling: MatchBowlerLine[];
}

export interface MatchSquadMember {
  id: string;
  name: string;
  role: string;
  isCaptain?: boolean;
  isViceCaptain?: boolean;
  isWicketkeeper?: boolean;
  isPlayingXI?: boolean;
}

export interface CricketMatchDoc {
  id: string;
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
  startTimeIso: string;
  startTimeMs: number;
  startTimeDisplayIst: string;
  status: CricketMatchStatus;
  isIndiaMatch: boolean;
  liveNote?: string;
  resultSummary?: string;
  tossSummary?: string;
  playerOfTheMatch?: string;
  ballByBallNotes?: string;
  completedAt?: number;
  innings: MatchInningsSnapshot[];
  squadDeclared: boolean;
  teamASquad: MatchSquadMember[];
  teamBSquad: MatchSquadMember[];
  teamASquadPool?: MatchSquadMember[];
  teamBSquadPool?: MatchSquadMember[];
  playingXIA?: string[];
  playingXIB?: string[];
  playingXICaptainA?: string;
  playingXIKeeperA?: string;
  playingXICaptainB?: string;
  playingXIKeeperB?: string;
  createdAt: number;
  updatedAt: number;
}
