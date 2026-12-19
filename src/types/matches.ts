export type CricketFormat = "T20" | "T20I" | "ODI" | "Test";

export type CricketMatchStatus = "UPCOMING" | "LIVE" | "COMPLETED";

export type CricketGender = "MEN" | "WOMEN";

export type DismissalType =
  | "not_out"
  | "caught"
  | "bowled"
  | "lbw"
  | "stumped"
  | "run_out"
  | "retired_hurt"
  | "hit_wicket";

export interface MatchBatterLine {
  id: string;
  playerId?: string;
  name: string;
  status: string;
  dismissalType?: DismissalType;
  dismissedByFielder?: string;
  fielderIsSubstitute?: boolean;
  dismissedByBowler?: string;
  dismissalText?: string;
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
  noBalls?: number;
  wides?: number;
}

export interface MatchExtras {
  byes?: number;
  legByes?: number;
  wides?: number;
  noBalls?: number;
  penalty?: number;
  total?: number;
}

export interface MatchFallOfWicketEntry {
  player: string;
  score: string;
  over: string;
}

export interface MatchPowerplayEntry {
  label: string;
  overs: string;
  runs: number;
}

export interface MatchPartnershipEntry {
  batter1Name: string;
  batter1Runs: number;
  batter1Balls: number;
  totalRuns: number;
  totalBalls: number;
  batter2Name: string;
  batter2Runs: number;
  batter2Balls: number;
  batterRuns?: number;
  wides?: number;
  noBalls?: number;
  byes?: number;
  legByes?: number;
  penalty?: number;
  extrasIncluded?: number;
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
  extras?: MatchExtras;
  didNotBat?: string[];
  fallOfWickets?: string[];
  fallOfWicketsList?: MatchFallOfWicketEntry[];
  powerplays?: MatchPowerplayEntry[];
  partnerships?: MatchPartnershipEntry[];
  batting: MatchBatterLine[];
  bowling: MatchBowlerLine[];
}

export interface MatchSquadMember {
  id: string;
  name: string;
  role: string;
  jerseyNumber?: string;
  avatarUrl?: string;
  roleBadge?: string;
  isSubstitute?: boolean;
  isCaptain?: boolean;
  isViceCaptain?: boolean;
  isWicketkeeper?: boolean;
  isPlayingXI?: boolean;
}

export interface MatchSupportStaffMember {
  name: string;
  role: string;
  avatarUrl?: string;
}

export interface MatchCheckpoint {
  over: number;
  inningsIndex: number;
  teamScore: string;
  wickets: number;
  runRate?: string;
  note?: string;
  updatedAt: string;
}

export interface MatchTossInfo {
  winnerSide: "A" | "B";
  decision: "BAT" | "BOWL";
  summary?: string;
}

export type LiveScoringMode = "ball_by_ball" | "checkpoints";

export type LiveDeliveryKind =
  | "legal"
  | "wide"
  | "no_ball"
  | "bye"
  | "leg_bye"
  | "wide_no_ball_override";

export interface MatchLiveStrip {
  scoringMode?: LiveScoringMode;
  strikerName?: string;
  nonStrikerName?: string;
  bowlerName?: string;
  recentBalls?: string[];
  targetRuns?: number;
  requiredRunRate?: string;
  projectedScore?: string;
  activeSubstituteFielders?: string[];
}

export interface MatchDroppedCatchEvent {
  id: string;
  inningsIndex: number;
  over: string;
  fielderName: string;
  isSubstitute?: boolean;
  batterName?: string;
  bowlerName?: string;
  runsOnChance?: number;
  createdAt: string;
}

export type MatchCommentaryKind =
  | "ball"
  | "over"
  | "wicket"
  | "milestone"
  | "drs"
  | "note";

export interface MatchCommentaryEntry {
  id: string;
  over: string;
  kind: MatchCommentaryKind;
  text: string;
  createdAt: string;
}

export interface MatchDrsReviews {
  teamA: number;
  teamB: number;
  totalPerTeam?: number;
}

export type MatchDrsStatus =
  | "IDLE"
  | "IN_REVIEW"
  | "RETAINED"
  | "OVERTURNED"
  | "UMPIRES_CALL";

export type MatchDrsReviewType =
  | "LBW"
  | "CAUGHT"
  | "WIDE"
  | "NO_BALL"
  | "STUMPING"
  | "RUN_OUT";

export type MatchDrsDecision =
  | "OUT"
  | "NOT_OUT"
  | "WIDE"
  | "FAIR_DELIVERY";

export interface MatchDrsReviewEvent {
  id: string;
  teamSide: "A" | "B";
  reviewType: MatchDrsReviewType;
  originalDecision: MatchDrsDecision;
  finalDecision?: MatchDrsDecision;
  outcome: MatchDrsStatus;
  status?: MatchDrsStatus;
  reviewRetained?: boolean;
  over?: string;
  batterName?: string;
  bowlerName?: string;
  startedAtMs: number;
  durationSec: number;
  resolvedAtMs?: number;
  note?: string;
}

export interface MatchOfficialsInfo {
  umpires?: string;
  tvUmpire?: string;
  referee?: string;
  pitchReport?: string;
  weather?: string;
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
  supportStaffA?: MatchSupportStaffMember[];
  supportStaffB?: MatchSupportStaffMember[];
  checkpoints?: MatchCheckpoint[];
  toss?: MatchTossInfo;
  scoringMode?: LiveScoringMode;
  liveStrip?: MatchLiveStrip;
  commentaryFeed?: MatchCommentaryEntry[];
  drsReviews?: MatchDrsReviews;
  activeDrs?: MatchDrsReviewEvent | null;
  drsHistory?: MatchDrsReviewEvent[];
  activeSubstituteFielders?: string[];
  droppedCatches?: MatchDroppedCatchEvent[];
  matchOfficials?: MatchOfficialsInfo;
  createdAt: number;
  updatedAt: number;
}
