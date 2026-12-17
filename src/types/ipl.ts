export type PlayerRole =
  | "Batter"
  | "All-Rounder"
  | "Wicketkeeper"
  | "Fast Bowler"
  | "Spinner";

export type AuctionPlayerStatus =
  | "UPCOMING"
  | "LIVE"
  | "SOLD"
  | "UNSOLD"
  | "OPTED_OUT";

export type AvailabilityTag =
  | "AVAILABLE"
  | "PARTIAL"
  | "UNCERTAIN"
  | "LATE_ADDITION";

export type AcquiredType =
  | "RETAINED"
  | "AUCTION"
  | "TRADED"
  | "REPLACEMENT";

export interface SquadPlayer {
  id: string;
  name: string;
  role: PlayerRole;
  country: string;
  overseas: boolean;
  priceLakh: number;
  retainedPriceLakh?: number;
  amountLakh?: number;
  bidLakh?: number;
  acquiredType: AcquiredType;
  isRetained?: boolean;
  isTraded?: boolean;
  acquiredVia?: string;
  imageUrl: string;
  status: "ACTIVE" | "INJURED" | "TRADED_OUT";
  availabilityTag?: AvailabilityTag;
  availabilityNote?: string;
  replacementNote?: string;
  replacedPlayerName?: string;
  tradedFromTeam?: string;
}

export interface TradedPlayerSnapshot {
  id: string;
  name: string;
  originalTeam: string;
  targetTeam: string;
  previousAcquiredType: AcquiredType;
  previousPriceLakh: number;
  newPriceLakh: number;
  previousReplacementNote?: string;
  previousReplacedPlayerName?: string;
  previousTradedFromTeam?: string;
  priceLakh: number;
  overseas: boolean;
}

export interface TradeBannerPlayer {
  id: string;
  name: string;
  role: PlayerRole;
  country: string;
  overseas: boolean;
  imageUrl: string;
  priceLakh: number;
  fromTeamCode: string;
  fromTeamShortName: string;
  toTeamCode: string;
  toTeamShortName: string;
}

export interface TradeBannerSide {
  teamCode: string;
  teamName: string;
  teamShortName: string;
  teamLogoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  players: TradeBannerPlayer[];
}

export interface TradeBannerDoc {
  id: string;
  transactionId: string;
  headline: string;
  summary: string;
  isOneSidedCashDeal: boolean;
  cashFromAToBLakh: number;
  sideA: TradeBannerSide;
  sideB: TradeBannerSide;
  createdAt: number;
  expiresAt: number;
}

export interface RosterTransaction {
  id: string;
  type: "TRADE" | "INJURY_REPLACEMENT";
  summary: string;
  fromTeam?: string;
  toTeam?: string;
  teamCode?: string;
  playersInvolved: string[];
  cashDeltaLakh?: number;
  purseDeltaA?: number;
  purseDeltaB?: number;
  tradePlayers?: TradedPlayerSnapshot[];
  revoked?: boolean;
  revokedAt?: number;
  createdAt: number;
}

export type NewsCategory =
  | "TRADE_ALERT"
  | "REPLACEMENT_ALERT"
  | "MATCH_RESULT"
  | "IPL_UPDATE"
  | "ADMIN_NOTE";

export interface NewsItem {
  id: string;
  category: NewsCategory;
  title: string;
  body: string;
  createdAt: number;
  updatedAt?: number;
  sourceRefId?: string;
  isManual?: boolean;
}

export interface SupportStaffMember {
  id: string;
  role: string;
  name: string;
  photoUrl?: string;
}

export interface TeamDoc {
  code: string;
  name: string;
  shortName: string;
  primaryColor: string;
  secondaryColor: string;
  logoUrl?: string | null;
  purseRemainingLakh: number;
  slotsRemaining: number;
  overseasSlotsRemaining: number;
  captainId?: string | null;
  captainName?: string | null;
  viceCaptainId?: string | null;
  viceCaptainName?: string | null;
  supportStaff?: SupportStaffMember[];
  squad: SquadPlayer[];
}

export interface AuctionPlayer {
  id: string;
  srNo: number;
  setNo: number;
  setCode: string;
  setName?: string;
  isAccelerated?: boolean;
  name: string;
  country: string;
  overseas: boolean;
  role: PlayerRole;
  basePriceLakh: number;
  status: AuctionPlayerStatus;
  optedIn: boolean;
  availabilityTag: AvailabilityTag;
  availabilityNote?: string;
  isOnTheSpotAddition?: boolean;
  soldTo: string | null;
  soldPriceLakh: number | null;
  imageUrl: string;
}

export interface BidEntry {
  id: string;
  teamCode: string;
  amountLakh: number;
  isOverride?: boolean;
  timestamp: number;
}

export interface BreakInfo {
  active: boolean;
  label: string;
  durationMinutes: number;
  startedAt: number;
  endsAt: number;
}

export interface TrumpetCue {
  id: string;
  triggeredAt: number;
}

export interface LiveAuctionDoc {
  status:
    | "WAITING"
    | "LIVE"
    | "SOLD"
    | "UNSOLD"
    | "BREAK"
    | "COMPLETED"
    | "ENDED";
  playerId: string | null;
  playerName: string | null;
  role: PlayerRole | null;
  country: string | null;
  overseas: boolean;
  imageUrl: string | null;
  basePriceLakh: number;
  currentBidLakh: number;
  leadingTeam: string | null;
  bidHistory?: BidEntry[];
  breakInfo?: BreakInfo | null;
  auctionPhase?: "NORMAL" | "ACCELERATED";
  acceleratedStartedAt?: number | null;
  auctionStartedAt?: number | null;
  trumpetCue?: TrumpetCue | null;
  updatedAt: number;
}

export interface ActivityItem {
  id: string;
  type:
    | "SYSTEM"
    | "WELCOME"
    | "SOLD"
    | "UNSOLD"
    | "OPTED_OUT"
    | "OPTED_IN"
    | "PLAYER_ADDED"
    | "TRADE"
    | "REPLACEMENT"
    | "MATCH";
  title: string;
  description: string;
  teamCode?: string;
  amountLakh?: number;
  createdAt: number;
}

export type MatchStage =
  | "LEAGUE"
  | "QUALIFIER_1"
  | "ELIMINATOR"
  | "QUALIFIER_2"
  | "FINAL";

export type MatchStatus = "UPCOMING" | "LIVE" | "COMPLETED" | "ABANDONED";

export interface InningsScore {
  runs: number;
  wickets: number;
  overs: string;
  isAllOut?: boolean;
  maxOvers?: number;
}

export interface MatchDoc {
  id: string;
  matchNo: number;
  stage: MatchStage;
  teamACode: string;
  teamBCode: string;
  venue: string;
  startTimeIst: string;
  timestamp: number;
  status: MatchStatus;
  teamAScore?: InningsScore | null;
  teamBScore?: InningsScore | null;
  winnerCode?: string | null;
  superOverWinnerCode?: string | null;
  resultSummary?: string;
  liveNote?: string;
  playerOfMatch?: string;
  updatedAt: number;
}

export interface PointsTableRow {
  rank: number;
  teamCode: string;
  teamName: string;
  shortName: string;
  logoUrl?: string | null;
  primaryColor?: string;
  secondaryColor?: string;
  played: number;
  won: number;
  lost: number;
  noResult: number;
  points: number;
  nrr: number;
  runsFor: number;
  oversFacedDecimal: number;
  runsAgainst: number;
  oversBowledDecimal: number;
  recentForm: ("W" | "L" | "NR")[];
}
