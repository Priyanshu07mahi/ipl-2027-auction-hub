export type CricketFormat = "T20" | "T20I" | "ODI" | "Test";

export type CricketMatchStatus = "UPCOMING" | "LIVE" | "COMPLETED";

export type CricketGender = "MEN" | "WOMEN";

export type DismissalType =
  | "not_out"
  | "caught"
  | "caught_and_bowled"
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
  wicketMaidens?: number;
  runs: number;
  wickets: number;
  noBalls?: number;
  wides?: number;
}

export interface MatchOverBallLog {
  id: string;
  overNumber: number;
  bowlerName: string;
  batterName?: string;
  deliveryKind: LiveDeliveryKind;
  isLegalBall: boolean;
  batRuns: number;
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  penalty?: number;
  isWicket?: boolean;
  dismissalType?: DismissalType;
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
  ballLog?: MatchOverBallLog[];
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
  | "wide_no_ball_override"
  | "penalty";

export interface MatchLastCompletedOverSummary {
  overNumber: number;
  overRuns: number;
  bowlerRunsInOver: number;
  wicketsInOver: number;
  isMaiden: boolean;
  isWicketMaiden: boolean;
  bowlerName: string;
  teamScore?: string;
  crr?: string;
  afterLegalBalls?: number;
  nextBowlerName?: string;
}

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
  lastCompletedOverSummary?: MatchLastCompletedOverSummary | null;
  awaitingNextBowler?: boolean;
  inningsBreakActive?: boolean;
  inningsBreakNote?: string;
  completedMatchSummary?: string;
  winnerTeamCode?: string;
}

export interface MatchCustomPhaseRange {
  id?: string;
  label?: string;
  start: number;
  end: number;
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
  | "over_summary"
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
  inningsIndex?: number;
  afterLegalBalls?: number;
  overSummary?: MatchLastCompletedOverSummary;
}

export interface MatchExternalCommentaryItem {
  id: string;
  inningsIndex: number;
  over: string;
  text: string;
  sourceLabel: string;
  kind: MatchCommentaryKind;
  createdAtMs: number;
}

export interface MergedCommentaryItem {
  id: string;
  inningsIndex: number;
  over: string;
  text: string;
  kind: MatchCommentaryKind;
  sourceLabel: string;
  isExternal: boolean;
  createdAtMs: number;
  overSummary?: MatchLastCompletedOverSummary;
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

export type MatchCelebrationKind =
  | "FIFTY"
  | "CENTURY"
  | "ONE_FIFTY"
  | "DOUBLE_CENTURY"
  | "WICKET"
  | "THREE_FOR"
  | "FIVE_FOR"
  | "SIX_HAT_TRICK"
  | "FOUR_SIXES"
  | "FIVE_SIXES"
  | "SIX_SIXES_OVER"
  | "SIX_FOURS_OVER"
  | "ON_HAT_TRICK"
  | "HAT_TRICK"
  | "DOUBLE_HAT_TRICK"
  | "MILESTONE_NOTE";

export interface MatchCelebrationEvent {
  id: string;
  key: string;
  kind: MatchCelebrationKind;
  teamSide: "A" | "B";
  playerName: string;
  statLine: string;
  over?: string;
  subtext?: string;
  triggeredAtMs: number;
  triggeredAtLegalBalls?: number;
  dismissAfterBalls?: number;
  expiresAtMs?: number;
}

export type ThirdUmpireReviewStatus = "idle" | "pending" | "resolved";

export type ThirdUmpireReviewReason =
  | "run_out"
  | "stumped"
  | "caught_fair_catch"
  | "lbw"
  | "boundary_check"
  | "other";

export type ThirdUmpireVerdict = "OUT" | "NOT_OUT";

export interface MatchThirdUmpireReview {
  status: ThirdUmpireReviewStatus;
  reason?: ThirdUmpireReviewReason;
  verdict?: ThirdUmpireVerdict;
  dismissalSummary?: string;
  runsAwarded?: number;
  over?: string;
  batterName?: string;
  bowlerName?: string;
  fielderName?: string;
  updatedAtMs?: number;
}

export interface MatchOfficialsInfo {
  umpires?: string;
  tvUmpire?: string;
  referee?: string;
  pitchReport?: string;
  weather?: string;
}

export interface MatchAwardDetails {
  name: string;
  teamCode?: string;
  avatarUrl?: string;
  matchContribution?: string;
  seriesContribution?: string;
}

export type ConcussionRoleCategory =
  | "BATTER"
  | "BOWLER"
  | "ALL_ROUNDER"
  | "WICKET_KEEPER";

export interface MatchConcussionSubstitute {
  id: string;
  teamSide: "A" | "B";
  replacedPlayerId: string;
  replacedPlayerName: string;
  replacementPlayerId: string;
  replacementPlayerName: string;
  roleCategory: ConcussionRoleCategory;
  refereeApproved: boolean;
  allowBowling: boolean;
  inheritedWarningsOrPenaltyTime?: string;
  incidentNote?: string;
  timestamp: number;
}

export interface TeamNewsDoc {
  id: string;
  teamSlug: "india-men" | "india-women";
  headline: string;
  summary: string;
  category: "SQUAD" | "MATCH" | "INJURY" | "MILESTONE" | "GENERAL";
  author?: string;
  publishedAt: number;
}

export interface CricketMatchDoc {
  id: string;
  seriesName: string;
  seriesSlug?: string;
  tourKey?: string;
  tourLabel?: string;
  isUnverified?: boolean;
  gender?: CricketGender;
  matchTitle: string;
  format: CricketFormat;
  oversPerInnings?: number;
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
  manOfTheMatch?: MatchAwardDetails | null;
  playerOfTheSeries?: string;
  manOfTheSeries?: MatchAwardDetails | null;
  matchNumber?: number;
  seriesLength?: number;
  isSeriesFinale?: boolean;
  isHidden?: boolean;
  archived?: boolean;
  isLocked?: boolean;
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
  externalCommentary?: MatchExternalCommentaryItem[];
  drsReviews?: MatchDrsReviews;
  activeDrs?: MatchDrsReviewEvent | null;
  drsHistory?: MatchDrsReviewEvent[];
  thirdUmpireReview?: MatchThirdUmpireReview | null;
  activeCelebration?: MatchCelebrationEvent | null;
  celebrationHistory?: MatchCelebrationEvent[];
  activeSubstituteFielders?: string[];
  droppedCatches?: MatchDroppedCatchEvent[];
  concussionSubstitutes?: MatchConcussionSubstitute[];
  matchOfficials?: MatchOfficialsInfo;
  createdAt: number;
  updatedAt: number;
}
