"use client";

import React, { useEffect, useMemo, useState } from "react";

let nextCommentarySeq = 0;
function buildCommentaryId(isoTimestamp: string): string {
  nextCommentarySeq += 1;
  return `comm-${isoTimestamp.replace(/[^0-9]/g, "")}-${nextCommentarySeq}`;
}
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeftRight,
  Award,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  Flag,
  Image as ImageIcon,
  Layers,
  ListChecks,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  Trophy,
  Upload,
  Users,
  X,
} from "lucide-react";
import { collection, onSnapshot, orderBy, query } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import {
  compressImageFileToDataUrl,
  compressImageUrlToDataUrl,
  extractImageFromDataTransfer,
  ImageFitMode,
} from "@/lib/imageCompressor";
import {
  applyLiveBallToMatchState,
  BallOutcomeToken,
  buildMatchComparisonGraphs,
  buildMatchPlayerAvatarLookup,
  buildProjectedScoreLadder,
  clearActiveDrsReview,
  clearMatchCelebration,
  clearMatchExternalCommentary,
  clearThirdUmpireReview,
  computeBatterStrikeRate,
  computeBowlerEconomy,
  computeNextSeriesState,
  computePlayingXIChanges,
  createBatchSeriesFixtures,
  deleteCricketMatch,
  deleteDroppedCatchEvent,
  deriveFallOfWicketsFromInnings,
  deriveInningsExtrasTotal,
  derivePartnershipsFromInnings,
  derivePowerplaysFromInnings,
  enrichMatchesWithSeriesMediaAndDefaults,
  forceRefreshMatchSquadPreset,
  forceReseedSl2026Matches,
  formatDismissalDisplay,
  formatDismissalLine,
  formatTossSummaryText,
  getFormatProjectionConfig,
  getMatchSeriesSlug,
  getMaxInningsOvers,
  getMaxOversPerBowler,
  getPlayerInitials,
  hasBowlerReachedOverCap,
  INDIA_ODI_SQUAD_TEMPLATE,
  INDIA_T20I_SQUAD_TEMPLATE,
  IND_W_ODI_SQUAD,
  IND_W_T20I_SQUAD,
  SA_W_ODI_SQUAD,
  isIndiaCricketMatch,
  isMatchHidden,
  isSeriesFinaleMatch,
  oversStringToTotalBalls,
  prefillMatchContributionFromScorecard,
  prefillSeriesContributionFromMatches,
  recomputeInningsBowlingMaidens,
  reconcileCelebrationLifecycle,
  recordDroppedCatchEvent,
  resolveCanonicalTour,
  resolveLiveDrsReview,
  resolveTeamXINames,
  resolveThirdUmpireReview,
  RunOutEnd,
  RunOutExtraType,
  saveCricketFixture,
  saveMatchCheckpoints,
  saveMatchLiveCenter,
  saveMatchScorecardSnapshot,
  saveMatchSquads,
  saveTeamNewsItem,
  setMatchVisibility,
  SL_ODI_SQUAD_2026,
  SL_T20I_SQUAD_2026,
  ZIM_IN_IND_2027_ODI_SQUADS,
  sortFallOfWicketsEntries,
  startThirdUmpireReview,
  syncExternalCommentaryToMatch,
  syncOfficialCricketSchedules,
  triggerLiveDrsReview,
  triggerMatchCelebration,
  upsertCheckpointIntoListAndInnings,
  validatePartnershipsIntegrity,
} from "@/lib/matchesEngine";
import {
  ConcussionRoleCategory,
  CricketFormat,
  CricketGender,
  CricketMatchDoc,
  CricketMatchStatus,
  DismissalType,
  LiveDeliveryKind,
  LiveScoringMode,
  MatchConcussionSubstitute,
  MatchBatterLine,
  MatchBowlerLine,
  MatchCelebrationEvent,
  MatchCelebrationKind,
  MatchCheckpoint,
  MatchCommentaryEntry,
  MatchCommentaryKind,
  MatchDrsDecision,
  MatchDrsReviews,
  MatchDrsReviewType,
  MatchDroppedCatchEvent,
  MatchExternalCommentaryItem,
  MatchExtras,
  MatchFallOfWicketEntry,
  MatchInningsSnapshot,
  MatchLiveStrip,
  MatchOfficialsInfo,
  MatchPartnershipEntry,
  MatchPowerplayEntry,
  MatchSquadMember,
  MatchSupportStaffMember,
  MatchThirdUmpireReview,
  MatchTossInfo,
  ThirdUmpireReviewReason,
} from "@/types/matches";

const DISMISSAL_OPTIONS: Array<{ value: DismissalType; label: string }> = [
  { value: "not_out", label: "Not Out" },
  { value: "caught", label: "Caught" },
  { value: "caught_and_bowled", label: "Caught & Bowled (c & b)" },
  { value: "bowled", label: "Bowled" },
  { value: "lbw", label: "LBW" },
  { value: "stumped", label: "Stumped" },
  { value: "run_out", label: "Run Out" },
  { value: "retired_hurt", label: "Retired Hurt" },
  { value: "hit_wicket", label: "Hit Wicket" },
];

interface CreateSquadPlayerDraft {
  name: string;
  role: string;
  jerseyNumber: string;
  avatarUrl: string;
  isCaptain: boolean;
  isViceCaptain: boolean;
  isWicketkeeper: boolean;
}

function emptyCreatePlayerDraft(): CreateSquadPlayerDraft {
  return {
    name: "",
    role: "Batter",
    jerseyNumber: "",
    avatarUrl: "",
    isCaptain: false,
    isViceCaptain: false,
    isWicketkeeper: false,
  };
}

function DropzoneImageInput({
  label,
  value,
  onChange,
  fit = "cover",
  maxSize = 200,
  placeholder = "Paste image URL or drop file...",
  compact = false,
}: {
  label?: string;
  value: string;
  onChange: (nextVal: string) => void;
  fit?: ImageFitMode;
  maxSize?: number;
  placeholder?: string;
  compact?: boolean;
}) {
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  async function processFile(file: File) {
    setBusy(true);
    setErrMsg(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, maxSize, 0.84, fit);
      onChange(dataUrl);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Image upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    const payload = extractImageFromDataTransfer(e.dataTransfer);
    if (!payload) {
      setErrMsg("Drop an image file or image link from Chrome.");
      return;
    }
    if (payload.kind === "file") {
      await processFile(payload.file);
      return;
    }
    setBusy(true);
    setErrMsg(null);
    try {
      const compressed = await compressImageUrlToDataUrl(
        payload.url,
        maxSize,
        0.84,
        fit
      );
      onChange(compressed);
    } catch {
      onChange(payload.url);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1.5">
      {label && (
        <label className="block text-[11px] font-semibold text-slate-400">
          {label}
        </label>
      )}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => void handleDrop(e)}
        className={`flex flex-wrap items-center gap-2 rounded-xl border border-dashed transition ${
          compact ? "p-2" : "p-2.5"
        } ${
          dragging
            ? "border-emerald-400 bg-emerald-500/15"
            : "border-slate-700/80 bg-slate-950/75"
        }`}
      >
        {/* Thumbnail Preview */}
        <div
          className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-800 bg-slate-900 ${
            compact ? "h-9 w-9" : "h-11 w-11"
          }`}
        >
          {value.trim() ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={value.trim()}
              alt={label || "Preview"}
              className={`h-full w-full ${
                fit === "contain" ? "object-contain p-0.5" : "object-cover"
              }`}
            />
          ) : (
            <ImageIcon className="h-4 w-4 text-slate-600" />
          )}
        </div>

        {/* URL Fallback + Drag Prompt */}
        <div className="min-w-[130px] flex-1 space-y-1">
          <input
            type="text"
            value={value}
            onChange={(e) => {
              setErrMsg(null);
              onChange(e.target.value);
            }}
            placeholder={placeholder}
            className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-200 placeholder:text-slate-600 focus:border-emerald-400 focus:outline-none"
          />
          {!compact && (
            <p className="text-[10px] text-slate-500">
              {busy
                ? "Compressing image..."
                : "Drag & drop image here or browse"}
            </p>
          )}
        </div>

        {/* File Picker & Clear */}
        <div className="flex shrink-0 items-center gap-1">
          <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-[10px] font-bold text-sky-200 hover:bg-sky-500/25">
            <Upload className="h-3 w-3" />
            <span>{busy ? "..." : "Browse"}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void processFile(file);
              }}
            />
          </label>
          {value.trim() && (
            <button
              type="button"
              aria-label="Clear image"
              onClick={() => onChange("")}
              className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-400 hover:border-rose-500/50 hover:text-rose-300"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
      {errMsg && <p className="text-[10px] text-rose-300">{errMsg}</p>}
    </div>
  );
}

type MatchesDeskTab =
  | "fixtures"
  | "squads"
  | "playing_xi"
  | "scorecard"
  | "checkpoints";

const FORMATS: CricketFormat[] = ["T20I", "T20", "ODI", "Test"];
const STATUSES: CricketMatchStatus[] = ["UPCOMING", "LIVE", "COMPLETED"];
const LIVE_NOTE_PRESETS = [
  "End of 10 overs — 1st Innings",
  "End of 20 overs — 1st Innings",
  "Innings Break",
  "After 15 overs — 2nd Innings",
  "Stumps — Day 1",
  "Tea — Day 2",
];

function toIstDatetimeLocalValue(iso?: string): string {
  if (!iso) return "2027-03-27T19:30";
  const match = iso.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/);
  if (match) return match[1];
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "2027-03-27T19:30";
  const istMs = ms + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 16);
}

interface FixtureFormState {
  id: string;
  seriesName: string;
  matchTitle: string;
  format: CricketFormat;
  gender: CricketGender;
  teamACode: string;
  teamAName: string;
  teamALogoUrl: string;
  teamBCode: string;
  teamBName: string;
  teamBLogoUrl: string;
  venue: string;
  startTimeInput: string;
  status: CricketMatchStatus;
  isIndiaMatch: boolean;
  tossSummary: string;
  liveNote: string;
  resultSummary: string;
}

function emptyFixtureForm(): FixtureFormState {
  return {
    id: "",
    seriesName: "",
    matchTitle: "",
    format: "ODI",
    gender: "MEN",
    teamACode: "IND",
    teamAName: "India",
    teamALogoUrl: "",
    teamBCode: "",
    teamBName: "",
    teamBLogoUrl: "",
    venue: "",
    startTimeInput: "",
    status: "UPCOMING",
    isIndiaMatch: true,
    tossSummary: "",
    liveNote: "",
    resultSummary: "",
  };
}

export function AdminMatchesDeskClient() {
  const [matches, setMatches] = useState<CricketMatchDoc[]>([]);
  const [tab, setTab] = useState<MatchesDeskTab>("fixtures");
  const [notice, setNotice] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  // Fixtures form state
  const [fixtureForm, setFixtureForm] =
    useState<FixtureFormState>(emptyFixtureForm);
  const [savingFixture, setSavingFixture] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [syncingSchedules, setSyncingSchedules] = useState(false);
  const [confirmForceReseedSl, setConfirmForceReseedSl] = useState(false);
  const [forceOverwriteCompletedSl, setForceOverwriteCompletedSl] =
    useState(false);
  const [reSeedingSl, setReSeedingSl] = useState(false);

  // Batch Series Creator state
  const [showBatchSeries, setShowBatchSeries] = useState(false);
  const [batchSeriesName, setBatchSeriesName] = useState("");
  const [batchFormat, setBatchFormat] = useState<CricketFormat>("T20I");
  const [batchGender, setBatchGender] = useState<CricketGender>("MEN");
  const [batchTeamACode, setBatchTeamACode] = useState("IND");
  const [batchTeamAName, setBatchTeamAName] = useState("India");
  const [batchTeamALogoUrl, setBatchTeamALogoUrl] = useState("");
  const [batchTeamBCode, setBatchTeamBCode] = useState("AUS");
  const [batchTeamBName, setBatchTeamBName] = useState("Australia");
  const [batchTeamBLogoUrl, setBatchTeamBLogoUrl] = useState("");
  const [batchStartTime, setBatchStartTime] = useState("2027-03-10T19:00");
  const [batchMatchCount, setBatchMatchCount] = useState(3);
  const [batchIntervalDays, setBatchIntervalDays] = useState(2);
  const [batchVenuesText, setBatchVenuesText] = useState("TBA\nTBA\nTBA");
  const [batchIsIndia, setBatchIsIndia] = useState(true);
  const [batchReplaceExisting, setBatchReplaceExisting] = useState(false);
  const [confirmBatchReplace, setConfirmBatchReplace] = useState(false);
  const [savingBatchSeries, setSavingBatchSeries] = useState(false);

  // Selected match for Scorecard / Squads editors
  const [selectedMatchId, setSelectedMatchId] = useState<string>("");

  // Scorecard snapshot draft state
  const [scoreStatus, setScoreStatus] =
    useState<CricketMatchStatus>("UPCOMING");
  const [scoreLiveNote, setScoreLiveNote] = useState("");
  const [scoreToss, setScoreToss] = useState("");
  const [scoreResult, setScoreResult] = useState("");
  const [scorePotm, setScorePotm] = useState("");
  const [scoreMotmTeam, setScoreMotmTeam] = useState("");
  const [scoreMotmAvatar, setScoreMotmAvatar] = useState("");
  const [scoreMotmMatchContrib, setScoreMotmMatchContrib] = useState("");
  const [scoreMotmSeriesContrib, setScoreMotmSeriesContrib] = useState("");
  const [scorePotsName, setScorePotsName] = useState("");
  const [scorePotsTeam, setScorePotsTeam] = useState("");
  const [scorePotsAvatar, setScorePotsAvatar] = useState("");
  const [scorePotsMatchContrib, setScorePotsMatchContrib] = useState("");
  const [scorePotsSeriesContrib, setScorePotsSeriesContrib] = useState("");
  const [scoreMatchNumber, setScoreMatchNumber] = useState<string>("");
  const [scoreSeriesLength, setScoreSeriesLength] = useState<string>("");
  const [scoreForceFinale, setScoreForceFinale] = useState(false);
  const [dismissedNextSeriesIds, setDismissedNextSeriesIds] = useState<
    Record<string, boolean>
  >({});
  const [creatingNextSeries, setCreatingNextSeries] = useState(false);
  const [scoreBallByBall, setScoreBallByBall] = useState("");
  const [scoreInnings, setScoreInnings] = useState<MatchInningsSnapshot[]>([]);
  const [savingScorecard, setSavingScorecard] = useState(false);

  // Squads & Playing XI draft state
  const [squadDeclared, setSquadDeclared] = useState(false);
  const [teamASquad, setTeamASquad] = useState<MatchSquadMember[]>([]);
  const [teamBSquad, setTeamBSquad] = useState<MatchSquadMember[]>([]);
  const [playingXIA, setPlayingXIA] = useState<string[]>([]);
  const [playingXIB, setPlayingXIB] = useState<string[]>([]);
  const [playingXICaptainA, setPlayingXICaptainA] = useState("");
  const [playingXIKeeperA, setPlayingXIKeeperA] = useState("");
  const [playingXICaptainB, setPlayingXICaptainB] = useState("");
  const [playingXIKeeperB, setPlayingXIKeeperB] = useState("");
  const [supportStaffA, setSupportStaffA] = useState<MatchSupportStaffMember[]>(
    []
  );
  const [supportStaffB, setSupportStaffB] = useState<MatchSupportStaffMember[]>(
    []
  );
  const [bulkTextA, setBulkTextA] = useState("");
  const [bulkTextB, setBulkTextB] = useState("");
  const [createDraftA, setCreateDraftA] = useState<CreateSquadPlayerDraft>(
    emptyCreatePlayerDraft
  );
  const [createDraftB, setCreateDraftB] = useState<CreateSquadPlayerDraft>(
    emptyCreatePlayerDraft
  );
  const [creatingPlayerSide, setCreatingPlayerSide] = useState<
    "A" | "B" | null
  >(null);
  const [savingSquads, setSavingSquads] = useState(false);

  // Over Checkpoints state
  const [checkpoints, setCheckpoints] = useState<MatchCheckpoint[]>([]);
  const [cpInningsIndex, setCpInningsIndex] = useState(0);
  const [cpOver, setCpOver] = useState(15);
  const [cpTeamScore, setCpTeamScore] = useState("");
  const [cpWickets, setCpWickets] = useState(0);
  const [cpRunRate, setCpRunRate] = useState("");
  const [cpNote, setCpNote] = useState("");
  const [cpUpdateLiveNote, setCpUpdateLiveNote] = useState(true);
  const [savingCheckpoints, setSavingCheckpoints] = useState(false);

  // Toss, Live Strip, DRS, Officials & Commentary state
  const [tossWinnerSide, setTossWinnerSide] = useState<"A" | "B">("A");
  const [tossDecision, setTossDecision] = useState<"BAT" | "BOWL">("BAT");
  const [liveStrip, setLiveStrip] = useState<MatchLiveStrip>({
    strikerName: "",
    nonStrikerName: "",
    bowlerName: "",
    recentBalls: [],
    targetRuns: undefined,
    requiredRunRate: "",
    projectedScore: "",
  });
  const [drsReviews, setDrsReviews] = useState<MatchDrsReviews>({
    teamA: 2,
    teamB: 2,
    totalPerTeam: 2,
  });
  const [matchOfficials, setMatchOfficials] = useState<MatchOfficialsInfo>({
    umpires: "",
    tvUmpire: "",
    referee: "",
    pitchReport: "",
    weather: "",
  });
  const [commentaryFeed, setCommentaryFeed] = useState<MatchCommentaryEntry[]>(
    []
  );
  const [commOverInput, setCommOverInput] = useState("0.1");
  const [commKindInput, setCommKindInput] =
    useState<MatchCommentaryKind>("ball");
  const [commTextInput, setCommTextInput] = useState("");
  const [pushCommOnBallTap, setPushCommOnBallTap] = useState(true);
  const [savingLiveCenter, setSavingLiveCenter] = useState(false);
  const [syncingFeed, setSyncingFeed] = useState(false);
  const [extSourceLabel, setExtSourceLabel] = useState("Live Match Wire");
  const [extRawFeedLines, setExtRawFeedLines] = useState("");
  const [extFeedInnIdx, setExtFeedInnIdx] = useState(0);

  // Live DRS Console state
  const [drsConsoleTeamSide, setDrsConsoleTeamSide] = useState<"A" | "B">("A");
  const [drsConsoleType, setDrsConsoleType] =
    useState<MatchDrsReviewType>("LBW");
  const [drsConsoleOrig, setDrsConsoleOrig] =
    useState<MatchDrsDecision>("NOT_OUT");
  const [drsConsoleOver, setDrsConsoleOver] = useState("");
  const [drsConsoleBatter, setDrsConsoleBatter] = useState("");
  const [drsConsoleBowler, setDrsConsoleBowler] = useState("");
  const [drsConsoleDurationSec, setDrsConsoleDurationSec] = useState(15);
  const [drsConsoleNote, setDrsConsoleNote] = useState("");
  const [drsActionBusy, setDrsActionBusy] = useState(false);
  const [drsNowMs, setDrsNowMs] = useState<number | null>(null);

  // Selected Match Branding + Dual-Mode Live Scoring state
  const [selectedTeamALogoUrl, setSelectedTeamALogoUrl] = useState("");
  const [selectedTeamBLogoUrl, setSelectedTeamBLogoUrl] = useState("");
  const [savingBrandingLogos, setSavingBrandingLogos] = useState(false);
  const [scoringMode, setScoringMode] =
    useState<LiveScoringMode>("ball_by_ball");
  const [deskSubTab, setDeskSubTab] = useState<
    "match_xi" | "live_scoring" | "more"
  >("live_scoring");
  const [showDrsDrawer, setShowDrsDrawer] = useState(false);
  const [showThirdUmpireDrawer, setShowThirdUmpireDrawer] = useState(false);
  const [showCelebrationDrawer, setShowCelebrationDrawer] = useState(false);
  const [showFieldingDrawer, setShowFieldingDrawer] = useState(false);
  const [allowQuotaOverride, setAllowQuotaOverride] = useState(false);
  const [allowCompletedOverride, setAllowCompletedOverride] = useState(false);
  const [tuReason, setTuReason] = useState<ThirdUmpireReviewReason>("run_out");
  const [tuDismissalType, setTuDismissalType] =
    useState<DismissalType>("run_out");
  const [tuFielder, setTuFielder] = useState("");
  const [tuBowler, setTuBowler] = useState("");
  const [tuDismissedRole, setTuDismissedRole] = useState<
    "striker" | "nonStriker"
  >("striker");
  const [tuIncomingBatter, setTuIncomingBatter] = useState("");
  const [tuRunsAwarded, setTuRunsAwarded] = useState(0);
  const [tuDeliveryKind, setTuDeliveryKind] = useState<
    "legal" | "bye" | "leg_bye" | "wide" | "no_ball"
  >("legal");
  const [savingThirdUmpire, setSavingThirdUmpire] = useState(false);
  const [celKind, setCelKind] = useState<MatchCelebrationKind>("FIFTY");
  const [celTeamSide, setCelTeamSide] = useState<"A" | "B">("A");
  const [celPlayerName, setCelPlayerName] = useState("");
  const [celStatLine, setCelStatLine] = useState("");
  const [celOver, setCelOver] = useState("");
  const [celSubtext, setCelSubtext] = useState("");
  const [celDismissAfterBalls, setCelDismissAfterBalls] = useState<1 | 2>(2);
  const [savingCelebration, setSavingCelebration] = useState(false);
  const [liveInningsIndex, setLiveInningsIndex] = useState(0);
  const [autoSyncBallToDb, setAutoSyncBallToDb] = useState(true);
  const [extraRunsPerBall, setExtraRunsPerBall] = useState<number>(1);
  const [showWdNbOverride, setShowWdNbOverride] = useState(false);
  const [wdNbOverrideRuns, setWdNbOverrideRuns] = useState<number>(0);
  const [customRunsValue, setCustomRunsValue] = useState<number>(5);
  const [customRunsMode, setCustomRunsMode] = useState<"legal" | "penalty">(
    "legal"
  );
  const [showWicketForm, setShowWicketForm] = useState(false);
  const [wicketType, setWicketType] = useState<DismissalType>("caught");
  const [wicketFielder, setWicketFielder] = useState("");
  const [wicketBowler, setWicketBowler] = useState("");
  const [wicketOutRole, setWicketOutRole] = useState<"striker" | "nonStriker">(
    "striker"
  );
  const [wicketIncomingBatter, setWicketIncomingBatter] = useState("");
  const [wicketDeliveryKind, setWicketDeliveryKind] = useState<
    "legal" | "wide" | "no_ball"
  >("legal");
  const [runOutExtraType, setRunOutExtraType] =
    useState<RunOutExtraType>("NONE");
  const [runOutCompletedRuns, setRunOutCompletedRuns] = useState<
    0 | 1 | 2 | 3 | 4
  >(0);
  const [runOutEnd, setRunOutEnd] = useState<RunOutEnd>("STRIKER");
  const [wicketFielderIsSub, setWicketFielderIsSub] = useState(false);
  const [activeSubstituteFielders, setActiveSubstituteFielders] = useState<
    string[]
  >([]);
  const [concussionSubs, setConcussionSubs] = useState<
    MatchConcussionSubstitute[]
  >([]);
  const [concTeamSide, setConcTeamSide] = useState<"A" | "B">("A");
  const [concReplacedName, setConcReplacedName] = useState("");
  const [concReplacementName, setConcReplacementName] = useState("");
  const [concRole, setConcRole] = useState<ConcussionRoleCategory>("BATTER");
  const [concRefereeApproved, setConcRefereeApproved] = useState(true);
  const [concAllowBowling, setConcAllowBowling] = useState(true);
  const [concPenaltyNote, setConcPenaltyNote] = useState("");
  const [concIncidentNote, setConcIncidentNote] = useState("");
  const [tnewsTeam, setTnewsTeam] = useState<"india-men" | "india-women">(
    "india-men"
  );
  const [tnewsHeadline, setTnewsHeadline] = useState("");
  const [tnewsSummary, setTnewsSummary] = useState("");
  const [tnewsCategory, setTnewsCategory] = useState<
    "SQUAD" | "MATCH" | "INJURY" | "MILESTONE" | "GENERAL"
  >("GENERAL");
  const [savingTnews, setSavingTnews] = useState(false);
  const [subCustomInput, setSubCustomInput] = useState("");
  const [droppedCatches, setDroppedCatches] = useState<
    MatchDroppedCatchEvent[]
  >([]);
  const [dropFielderName, setDropFielderName] = useState("");
  const [dropFielderIsSub, setDropFielderIsSub] = useState(false);
  const [dropBatterName, setDropBatterName] = useState("");
  const [dropBowlerName, setDropBowlerName] = useState("");
  const [dropOver, setDropOver] = useState("");
  const [dropRunsOnChance, setDropRunsOnChance] = useState(0);
  const [savingDropCatch, setSavingDropCatch] = useState(false);
  const [autoSyncFow, setAutoSyncFow] = useState(true);
  const [autoSyncPowerplays, setAutoSyncPowerplays] = useState(true);
  const [autoSyncPartnerships, setAutoSyncPartnerships] = useState(true);
  const [ballUndoStack, setBallUndoStack] = useState<
    Array<{
      innings: MatchInningsSnapshot[];
      inningsIndex: number;
      status: CricketMatchStatus;
      resultSummary: string;
      completedAt?: number | null;
      liveStrip: MatchLiveStrip;
      commentaryFeed: MatchCommentaryEntry[];
      liveNote: string;
      activeCelebration?: MatchCelebrationEvent | null;
      celebrationHistory?: MatchCelebrationEvent[];
      thirdUmpireReview?: MatchThirdUmpireReview | null;
    }>
  >([]);

  useEffect(() => {
    if (!db) return;
    const q = query(
      collection(db, "cricket_matches"),
      orderBy("startTimeMs", "asc")
    );
    const unsub = onSnapshot(q, (snap) => {
      const list = snap.docs.map((d) => ({
        ...(d.data() as CricketMatchDoc),
        id: d.id,
      }));
      setMatches(enrichMatchesWithSeriesMediaAndDefaults(list));
    });
    return () => unsub();
  }, []);

  const selectedMatch = useMemo(
    () => matches.find((m) => m.id === selectedMatchId) ?? matches[0] ?? null,
    [matches, selectedMatchId]
  );

  const activeDrsOutcome =
    selectedMatch?.activeDrs?.outcome ?? selectedMatch?.activeDrs?.status;
  useEffect(() => {
    if (activeDrsOutcome !== "IN_REVIEW") {
      return;
    }
    const initTimer = window.setTimeout(() => setDrsNowMs(Date.now()), 0);
    const timer = window.setInterval(() => setDrsNowMs(Date.now()), 250);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(timer);
    };
  }, [activeDrsOutcome]);

  const previousMatchInSeries = useMemo(() => {
    if (!selectedMatch) return null;
    const slug = getMatchSeriesSlug(selectedMatch);
    const sameFmt = matches
      .filter(
        (m) =>
          m.id !== selectedMatch.id &&
          getMatchSeriesSlug(m) === slug &&
          m.format === selectedMatch.format &&
          (m.startTimeMs || 0) < (selectedMatch.startTimeMs || 0)
      )
      .sort((a, b) => (b.startTimeMs || 0) - (a.startTimeMs || 0));
    if (sameFmt.length > 0) return sameFmt[0];

    const sameSeries = matches
      .filter(
        (m) =>
          m.id !== selectedMatch.id &&
          getMatchSeriesSlug(m) === slug &&
          (m.startTimeMs || 0) < (selectedMatch.startTimeMs || 0)
      )
      .sort((a, b) => (b.startTimeMs || 0) - (a.startTimeMs || 0));
    return sameSeries[0] ?? null;
  }, [matches, selectedMatch]);

  function loadMatchIntoEditors(m: CricketMatchDoc) {
    setSelectedMatchId(m.id);
    setScoreStatus(m.status);
    setScoreLiveNote(m.liveNote ?? "");
    setScoreToss(m.tossSummary ?? "");
    setScoreResult(m.resultSummary ?? "");
    setScorePotm(m.manOfTheMatch?.name ?? m.playerOfTheMatch ?? "");
    setScoreMotmTeam(m.manOfTheMatch?.teamCode ?? "");
    setScoreMotmAvatar(m.manOfTheMatch?.avatarUrl ?? "");
    setScoreMotmMatchContrib(m.manOfTheMatch?.matchContribution ?? "");
    setScoreMotmSeriesContrib(m.manOfTheMatch?.seriesContribution ?? "");
    setScorePotsName(m.manOfTheSeries?.name ?? m.playerOfTheSeries ?? "");
    setScorePotsTeam(m.manOfTheSeries?.teamCode ?? "");
    setScorePotsAvatar(m.manOfTheSeries?.avatarUrl ?? "");
    setScorePotsMatchContrib(m.manOfTheSeries?.matchContribution ?? "");
    setScorePotsSeriesContrib(m.manOfTheSeries?.seriesContribution ?? "");
    const normalizedSeriesState = computeNextSeriesState(m, matches);
    setScoreMatchNumber(
      String(
        typeof m.matchNumber === "number" && m.matchNumber > 0
          ? m.matchNumber
          : normalizedSeriesState.matchNumber || ""
      )
    );
    setScoreSeriesLength(
      String(
        typeof m.seriesLength === "number" && m.seriesLength >= 2
          ? m.seriesLength
          : normalizedSeriesState.seriesLength || ""
      )
    );
    setScoreForceFinale(Boolean(m.isSeriesFinale));
    setScoreBallByBall(m.ballByBallNotes ?? "");
    setScoreInnings(
      Array.isArray(m.innings)
        ? m.innings.map((inn) => ({
            ...inn,
            extras: inn.extras
              ? { ...inn.extras }
              : { byes: 0, legByes: 0, wides: 0, noBalls: 0, penalty: 0, total: 0 },
            didNotBat: [...(inn.didNotBat ?? [])],
            fallOfWickets: [...(inn.fallOfWickets ?? [])],
            fallOfWicketsList: (inn.fallOfWicketsList ?? []).map((f) => ({
              ...f,
            })),
            powerplays: (inn.powerplays ?? []).map((pp) => ({ ...pp })),
            partnerships: (inn.partnerships ?? []).map((pt) => ({ ...pt })),
            batting: [...(inn.batting ?? [])],
            bowling: (inn.bowling ?? []).map((bw) => ({
              ...bw,
              maidens: Math.max(0, Math.round(Number(bw.maidens) || 0)),
              wicketMaidens: Math.max(
                0,
                Math.round(Number(bw.wicketMaidens) || 0)
              ),
              noBalls: bw.noBalls ?? 0,
              wides: bw.wides ?? 0,
            })),
            ...(inn.ballLog
              ? { ballLog: inn.ballLog.map((bl) => ({ ...bl })) }
              : {}),
          }))
        : []
    );

    const isIndWSaFixture = (match: CricketMatchDoc): boolean => {
      if (match.seriesSlug === "ind-w-in-sa-2026") return true;
      const codes = `${match.teamACode} ${match.teamBCode}`.toUpperCase();
      const names = `${match.teamAName} ${match.teamBName}`.toUpperCase();
      return (
        match.gender === "WOMEN" ||
        /\b(IND-W|SA-W|INDIA-W|SOUTH AFRICA-W)\b/.test(codes) ||
        /INDIA WOMEN|SOUTH AFRICA WOMEN/.test(names)
      );
    };
    const isWomenMatchSelected = isIndWSaFixture(m);
    const isThirdOdiWomen =
      isWomenMatchSelected &&
      (/3rd/i.test(m.matchTitle ?? "") || m.id === "sa-w-ind-w-2026-odi-3");

    const rawPoolA =
      m.teamASquadPool && m.teamASquadPool.length > 0
        ? [...m.teamASquadPool]
        : [...(m.teamASquad ?? [])];
    const rawPoolB =
      m.teamBSquadPool && m.teamBSquadPool.length > 0
        ? [...m.teamBSquadPool]
        : [...(m.teamBSquad ?? [])];

    const poolA =
      isThirdOdiWomen && rawPoolA.length === 0
        ? IND_W_ODI_SQUAD.map((p) => ({ ...p }))
        : rawPoolA;
    const poolB =
      isThirdOdiWomen && rawPoolB.length === 0
        ? SA_W_ODI_SQUAD.map((p) => ({ ...p }))
        : rawPoolB;

    const xiSetA = new Set(m.playingXIA ?? []);
    const xiSetB = new Set(m.playingXIB ?? []);

    const xiA =
      xiSetA.size > 0
        ? poolA
            .filter((p) => xiSetA.has(p.id) || xiSetA.has(p.name))
            .map((p) => p.id)
        : poolA.filter((p) => p.isPlayingXI).map((p) => p.id);
    const xiB =
      xiSetB.size > 0
        ? poolB
            .filter((p) => xiSetB.has(p.id) || xiSetB.has(p.name))
            .map((p) => p.id)
        : poolB.filter((p) => p.isPlayingXI).map((p) => p.id);

    setSquadDeclared(Boolean(m.squadDeclared));
    setTeamASquad(poolA);
    setTeamBSquad(poolB);
    setPlayingXIA(xiA);
    setPlayingXIB(xiB);
    setConcussionSubs(m.concussionSubstitutes ?? []);
    const capA = m.playingXICaptainA ?? "";
    const wkA = m.playingXIKeeperA ?? "";
    const capB = m.playingXICaptainB ?? "";
    const wkB = m.playingXIKeeperB ?? "";
    setPlayingXICaptainA(
      poolA.find((p) => p.id === capA || p.name === capA || p.isCaptain)?.id ??
        ""
    );
    setPlayingXIKeeperA(
      poolA.find((p) => p.id === wkA || p.name === wkA || p.isWicketkeeper)
        ?.id ?? ""
    );
    setPlayingXICaptainB(
      poolB.find((p) => p.id === capB || p.name === capB || p.isCaptain)?.id ??
        ""
    );
    setPlayingXIKeeperB(
      poolB.find((p) => p.id === wkB || p.name === wkB || p.isWicketkeeper)
        ?.id ?? ""
    );
    setSupportStaffA((m.supportStaffA ?? []).map((s) => ({ ...s })));
    setSupportStaffB((m.supportStaffB ?? []).map((s) => ({ ...s })));
    setCheckpoints((m.checkpoints ?? []).map((cp) => ({ ...cp })));

    setTossWinnerSide(m.toss?.winnerSide ?? "A");
    setTossDecision(m.toss?.decision ?? "BAT");
    setSelectedTeamALogoUrl(m.teamALogoUrl ?? "");
    setSelectedTeamBLogoUrl(m.teamBLogoUrl ?? "");
    setScoringMode(m.scoringMode ?? m.liveStrip?.scoringMode ?? "ball_by_ball");
    setDeskSubTab(m.status === "UPCOMING" ? "match_xi" : "live_scoring");
    setShowDrsDrawer(
      (m.activeDrs?.outcome ?? m.activeDrs?.status) === "IN_REVIEW"
    );
    setShowCelebrationDrawer(false);
    setCelKind("FIFTY");
    setCelTeamSide("A");
    setCelPlayerName("");
    setCelStatLine("");
    setCelOver("");
    setCelSubtext("");
    setCelDismissAfterBalls(2);
    setShowFieldingDrawer(false);
    const maxVisibleInnIdx =
      m.format === "Test"
        ? Math.max(0, (m.innings?.length ?? 1) - 1)
        : Math.min(1, Math.max(0, (m.innings?.length ?? 1) - 1));
    setLiveInningsIndex(maxVisibleInnIdx);
    setAllowCompletedOverride(false);
    setAutoSyncFow(true);
    setAutoSyncPowerplays(true);
    setAutoSyncPartnerships(true);
    setBallUndoStack([]);
    setShowWicketForm(false);
    setLiveStrip({
      scoringMode: m.scoringMode ?? m.liveStrip?.scoringMode ?? "ball_by_ball",
      strikerName: m.liveStrip?.strikerName ?? "",
      nonStrikerName: m.liveStrip?.nonStrikerName ?? "",
      bowlerName: m.liveStrip?.bowlerName ?? "",
      recentBalls: [...(m.liveStrip?.recentBalls ?? [])],
      targetRuns: m.liveStrip?.targetRuns,
      requiredRunRate: m.liveStrip?.requiredRunRate ?? "",
      projectedScore: m.liveStrip?.projectedScore ?? "",
      lastCompletedOverSummary: m.liveStrip?.lastCompletedOverSummary ?? null,
      awaitingNextBowler: Boolean(m.liveStrip?.awaitingNextBowler),
    });
    setDrsReviews({
      teamA: m.drsReviews?.teamA ?? 2,
      teamB: m.drsReviews?.teamB ?? 2,
      totalPerTeam: m.drsReviews?.totalPerTeam ?? 2,
    });
    setMatchOfficials({
      umpires: m.matchOfficials?.umpires ?? "",
      tvUmpire: m.matchOfficials?.tvUmpire ?? "",
      referee: m.matchOfficials?.referee ?? "",
      pitchReport: m.matchOfficials?.pitchReport ?? "",
      weather: m.matchOfficials?.weather ?? "",
    });
    setCommentaryFeed((m.commentaryFeed ?? []).map((c) => ({ ...c })));
    setActiveSubstituteFielders([
      ...(m.activeSubstituteFielders ??
        m.liveStrip?.activeSubstituteFielders ??
        []),
    ]);
    setDroppedCatches((m.droppedCatches ?? []).map((d) => ({ ...d })));
    setWicketFielderIsSub(false);
    setDropFielderIsSub(false);
  }

  function handleSelectToss(winnerSide: "A" | "B", decision: "BAT" | "BOWL") {
    setTossWinnerSide(winnerSide);
    setTossDecision(decision);
    if (!selectedMatch) return;
    const summary = formatTossSummaryText(
      selectedMatch.teamAName,
      selectedMatch.teamBName,
      winnerSide,
      decision
    );
    setScoreToss(summary);
  }

  function handleAlignInningsWithToss() {
    if (!selectedMatch) return;
    const firstBattingSide: "A" | "B" =
      tossDecision === "BAT"
        ? tossWinnerSide
        : tossWinnerSide === "A"
          ? "B"
          : "A";
    const secondBattingSide: "A" | "B" = firstBattingSide === "A" ? "B" : "A";
    const code1 =
      firstBattingSide === "A"
        ? selectedMatch.teamACode
        : selectedMatch.teamBCode;
    const name1 =
      firstBattingSide === "A"
        ? selectedMatch.teamAName
        : selectedMatch.teamBName;
    const code2 =
      secondBattingSide === "A"
        ? selectedMatch.teamACode
        : selectedMatch.teamBCode;
    const name2 =
      secondBattingSide === "A"
        ? selectedMatch.teamAName
        : selectedMatch.teamBName;

    const existingInn1 = scoreInnings.find(
      (inn) => inn.battingTeamCode.toUpperCase() === code1.toUpperCase()
    );
    const existingInn2 = scoreInnings.find(
      (inn) => inn.battingTeamCode.toUpperCase() === code2.toUpperCase()
    );

    const inn1: MatchInningsSnapshot = existingInn1
      ? { ...existingInn1, inningsNumber: 1 }
      : {
          id: `inn-1-${code1.toLowerCase()}`,
          inningsNumber: 1,
          battingTeamCode: code1,
          battingTeamName: name1,
          runs: 0,
          wickets: 0,
          overs: "0.0",
          note: "1st Innings",
          extras: { byes: 0, legByes: 0, wides: 0, noBalls: 0, penalty: 0, total: 0 },
          didNotBat: [],
          fallOfWickets: [],
          fallOfWicketsList: [],
          powerplays: [],
          partnerships: [],
          batting: [],
          bowling: [],
        };

    const inn2: MatchInningsSnapshot = existingInn2
      ? { ...existingInn2, inningsNumber: 2 }
      : {
          id: `inn-2-${code2.toLowerCase()}`,
          inningsNumber: 2,
          battingTeamCode: code2,
          battingTeamName: name2,
          runs: 0,
          wickets: 0,
          overs: "0.0",
          note: "2nd Innings",
          extras: { byes: 0, legByes: 0, wides: 0, noBalls: 0, penalty: 0, total: 0 },
          didNotBat: [],
          fallOfWickets: [],
          fallOfWicketsList: [],
          powerplays: [],
          partnerships: [],
          batting: [],
          bowling: [],
        };

    setScoreInnings([inn1, inn2]);
    setNotice({
      kind: "success",
      text: `Aligned innings order with toss: 1st Inn = ${code1}, 2nd Inn = ${code2}. Click "Save Scorecard Snapshot" to persist.`,
    });
  }

  async function handleLiveBallTap(token: BallOutcomeToken) {
    if (!selectedMatch) return;
    if (token === "W") {
      setWicketBowler(liveStrip.bowlerName ?? "");
      setWicketFielder("");
      setWicketFielderIsSub(false);
      setWicketIncomingBatter("");
      setWicketOutRole("striker");
      setWicketDeliveryKind("legal");
      setShowWicketForm(true);
      return;
    }

    await commitLiveBallAction(token);
  }

  async function commitLiveBallAction(
    token: BallOutcomeToken,
    wicketDetails?: {
      dismissalType: DismissalType;
      fielder?: string;
      fielderIsSubstitute?: boolean;
      bowler?: string;
      dismissedRole?: "striker" | "nonStriker";
      incomingBatter?: string;
      runOutEnd?: RunOutEnd;
      runOutExtraType?: RunOutExtraType;
      runOutCompletedRuns?: number;
    },
    deliveryOptions?: {
      deliveryKind?: LiveDeliveryKind;
      extraRuns?: number;
      batRuns?: number;
      isWicket?: boolean;
    }
  ) {
    if (!selectedMatch) return;

    const targetIdx = Math.max(0, liveInningsIndex);
    const firstTeamCode =
      scoreInnings[0]?.battingTeamCode || selectedMatch.teamACode;
    const secondTeamCode =
      firstTeamCode === selectedMatch.teamACode
        ? selectedMatch.teamBCode
        : selectedMatch.teamACode;
    const battingTeamCode =
      scoreInnings[targetIdx]?.battingTeamCode ||
      (targetIdx % 2 === 0 ? firstTeamCode : secondTeamCode);
    const battingTeamName =
      battingTeamCode === selectedMatch.teamACode
        ? selectedMatch.teamAName
        : selectedMatch.teamBName;

    const prevSnapshot = {
      innings: scoreInnings.map((inn) => ({
        ...inn,
        extras: inn.extras ? { ...inn.extras } : undefined,
        didNotBat: [...(inn.didNotBat ?? [])],
        fallOfWickets: [...(inn.fallOfWickets ?? [])],
        fallOfWicketsList: (inn.fallOfWicketsList ?? []).map((f) => ({ ...f })),
        powerplays: (inn.powerplays ?? []).map((p) => ({ ...p })),
        partnerships: (inn.partnerships ?? []).map((p) => ({ ...p })),
        batting: (inn.batting ?? []).map((b) => ({ ...b })),
        bowling: (inn.bowling ?? []).map((bw) => ({ ...bw })),
        ...(inn.ballLog
          ? { ballLog: inn.ballLog.map((bl) => ({ ...bl })) }
          : {}),
      })),
      inningsIndex: targetIdx,
      status: scoreStatus,
      resultSummary: scoreResult,
      completedAt: selectedMatch.completedAt ?? null,
      liveStrip: {
        ...liveStrip,
        recentBalls: [...(liveStrip.recentBalls ?? [])],
      },
      commentaryFeed: commentaryFeed.map((c) => ({ ...c })),
      liveNote: scoreLiveNote,
      activeCelebration: selectedMatch.activeCelebration ?? null,
      celebrationHistory: [...(selectedMatch.celebrationHistory ?? [])],
      thirdUmpireReview: selectedMatch.thirdUmpireReview ?? null,
    };

    const nowIso = new Date().toISOString();
    const nowMs = Date.parse(nowIso);
    let result;
    try {
      result = applyLiveBallToMatchState({
        token,
        deliveryKind: deliveryOptions?.deliveryKind,
        extraRuns:
          deliveryOptions?.extraRuns ??
          (token === "B" || token === "LB" ? extraRunsPerBall : undefined),
        batRuns: deliveryOptions?.batRuns,
        isWicket: deliveryOptions?.isWicket,
        inningsList: scoreInnings,
        inningsIndex: targetIdx,
        battingTeamCode,
        battingTeamName,
        liveStrip,
        commentaryFeed,
        wicketDetails,
        pushCommentary: pushCommOnBallTap,
        entryId: buildCommentaryId(nowIso),
        nowIso,
        nowMs,
        format: selectedMatch.format,
        oversPerInnings: selectedMatch.oversPerInnings,
        checkpoints,
        autoSyncDerived: {
          fow: autoSyncFow,
          powerplays: autoSyncPowerplays,
          partnerships: autoSyncPartnerships,
        },
        activeCelebration: selectedMatch.activeCelebration ?? null,
        celebrationHistory: selectedMatch.celebrationHistory ?? [],
        celebrationDismissAfterBalls: celDismissAfterBalls,
        activeDrs: selectedMatch.activeDrs ?? null,
        teamACode: selectedMatch.teamACode,
        teamAName: selectedMatch.teamAName,
        teamBCode: selectedMatch.teamBCode,
        teamBName: selectedMatch.teamBName,
        matchStatus: scoreStatus,
        allowQuotaOverride,
        allowCompletedOverride,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Cannot record ball for this bowler.",
      });
      return;
    }

    setBallUndoStack((prev) => [...prev.slice(-19), prevSnapshot]);
    setScoreInnings(result.inningsList);
    setLiveStrip(result.liveStrip);
    setCommentaryFeed(result.commentaryFeed);
    setScoreLiveNote(result.liveNote);
    setCommOverInput(result.ballLabel);
    if (result.nextInningsIndex !== targetIdx) {
      setLiveInningsIndex(result.nextInningsIndex);
    }
    if (result.matchCompleted && result.nextStatus) {
      setScoreStatus(result.nextStatus);
      setScoreResult(result.resultSummary ?? "");
      setAllowCompletedOverride(false);
    }
    if (token === "W") {
      setShowWicketForm(false);
    }
    if (result.inningsBreakTriggered) {
      setNotice({
        kind: "success",
        text: `Innings #1 complete! Switched to 2nd Innings chase (Target ${result.liveStrip.targetRuns ?? ""}).`,
      });
    } else if (result.matchCompleted && result.resultSummary) {
      setNotice({
        kind: "success",
        text: `Match Completed: ${result.resultSummary}`,
      });
    }

    const shouldResetThirdUmpire =
      Boolean(selectedMatch.thirdUmpireReview) &&
      selectedMatch.thirdUmpireReview?.status !== "idle";

    if (autoSyncBallToDb && db) {
      setSavingLiveCenter(true);
      try {
        await saveMatchLiveCenter(db, selectedMatch.id, {
          scoringMode: "ball_by_ball",
          liveStrip: result.liveStrip,
          commentaryFeed: result.commentaryFeed,
          liveNote: result.liveNote,
          innings: result.inningsList,
          activeSubstituteFielders,
          activeCelebration: result.activeCelebration,
          celebrationHistory: result.celebrationHistory,
          ...(result.matchCompleted && result.nextStatus
            ? {
                status: result.nextStatus,
                resultSummary: result.resultSummary ?? "",
                completedAt: nowMs,
              }
            : {}),
          ...(shouldResetThirdUmpire
            ? { thirdUmpireReview: { status: "idle" } }
            : {}),
        });
      } catch (err) {
        setNotice({
          kind: "error",
          text:
            err instanceof Error
              ? err.message
              : "Updated locally, but failed to sync ball to Firestore.",
        });
      } finally {
        setSavingLiveCenter(false);
      }
    }
  }

  async function handleUndoLastBall() {
    if (ballUndoStack.length === 0) return;
    const prev = ballUndoStack[ballUndoStack.length - 1];
    const restoredInnings = prev.innings.map((inn, idx) => {
      const withMaidens =
        inn.ballLog && inn.ballLog.length > 0
          ? {
              ...inn,
              bowling: recomputeInningsBowlingMaidens(inn.bowling, inn.ballLog),
            }
          : inn;
      if (!autoSyncPartnerships || withMaidens.batting.length < 2) {
        return withMaidens;
      }
      const isLiveInn = idx === Math.max(0, liveInningsIndex);
      return {
        ...withMaidens,
        partnerships: derivePartnershipsFromInnings(
          withMaidens,
          withMaidens.extras,
          {
            preservePerStandExtras: withMaidens.partnerships,
            activeStrikerName: isLiveInn ? prev.liveStrip.strikerName : undefined,
            activeNonStrikerName: isLiveInn
              ? prev.liveStrip.nonStrikerName
              : undefined,
          }
        ),
      };
    });
    const activeInnAfterUndo =
      restoredInnings[Math.max(0, liveInningsIndex)] ??
      restoredInnings[restoredInnings.length - 1];
    const restoredLegalBalls = activeInnAfterUndo
      ? oversStringToTotalBalls(activeInnAfterUndo.overs)
      : 0;
    const cleanedCommentary = prev.commentaryFeed.filter(
      (c) =>
        !(
          c.kind === "over_summary" &&
          typeof c.afterLegalBalls === "number" &&
          c.afterLegalBalls > restoredLegalBalls
        )
    );
    setBallUndoStack((s) => s.slice(0, -1));
    setScoreInnings(restoredInnings);
    setLiveInningsIndex(prev.inningsIndex);
    setScoreStatus(prev.status);
    setScoreResult(prev.resultSummary);
    setLiveStrip(prev.liveStrip);
    setCommentaryFeed(cleanedCommentary);
    setScoreLiveNote(prev.liveNote);
    setShowWicketForm(false);

    if (autoSyncBallToDb && db && selectedMatch) {
      setSavingLiveCenter(true);
      try {
        await saveMatchLiveCenter(db, selectedMatch.id, {
          scoringMode: "ball_by_ball",
          status: prev.status,
          resultSummary: prev.resultSummary,
          completedAt: prev.completedAt ?? null,
          liveStrip: prev.liveStrip,
          commentaryFeed: cleanedCommentary,
          liveNote: prev.liveNote,
          innings: restoredInnings,
          activeCelebration: prev.activeCelebration ?? null,
          celebrationHistory: prev.celebrationHistory ?? [],
          thirdUmpireReview: prev.thirdUmpireReview ?? { status: "idle" },
        });
        setNotice({
          kind: "success",
          text: "Undid last ball and synced scorecard + live strip.",
        });
      } catch (err) {
        setNotice({
          kind: "error",
          text:
            err instanceof Error
              ? err.message
              : "Undid locally, failed to sync undo to Firestore.",
        });
      } finally {
        setSavingLiveCenter(false);
      }
    }
  }

  function handleSwapStrike() {
    setLiveStrip((prev) => ({
      ...prev,
      strikerName: prev.nonStrikerName ?? "",
      nonStrikerName: prev.strikerName ?? "",
    }));
  }

  async function handleSaveBrandingLogos() {
    if (!db || !selectedMatch) return;
    setSavingBrandingLogos(true);
    setNotice(null);
    try {
      await saveMatchLiveCenter(db, selectedMatch.id, {
        teamALogoUrl: selectedTeamALogoUrl,
        teamBLogoUrl: selectedTeamBLogoUrl,
      });
      setNotice({
        kind: "success",
        text: `Updated team logos for ${selectedMatch.teamACode} vs ${selectedMatch.teamBCode}.`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error ? err.message : "Failed to save team logos.",
      });
    } finally {
      setSavingBrandingLogos(false);
    }
  }

  async function handleLogDroppedCatch() {
    if (!db || !selectedMatch) return;
    const cleanFielder = dropFielderName.trim();
    if (!cleanFielder) {
      setNotice({
        kind: "error",
        text: "Select or enter the fielder who dropped the catch.",
      });
      return;
    }
    setSavingDropCatch(true);
    setNotice(null);
    try {
      const safeIdx = Math.min(
        Math.max(0, liveInningsIndex),
        Math.max(0, scoreInnings.length - 1)
      );
      const activeInn = scoreInnings[safeIdx];
      const res = await recordDroppedCatchEvent(db, selectedMatch.id, {
        inningsIndex: safeIdx,
        over: dropOver.trim() || activeInn?.overs || commOverInput || "0.0",
        fielderName: cleanFielder,
        isSubstitute: dropFielderIsSub,
        batterName: dropBatterName.trim() || liveStrip.strikerName,
        bowlerName: dropBowlerName.trim() || liveStrip.bowlerName,
        runsOnChance: dropRunsOnChance,
      });
      setDroppedCatches(res.droppedCatches);
      setCommentaryFeed(res.commentaryFeed);
      setDropFielderName("");
      setDropFielderIsSub(false);
      setDropRunsOnChance(0);
      setNotice({
        kind: "success",
        text: `Logged dropped catch by ${cleanFielder}${dropFielderIsSub ? " (sub)" : ""}.`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error ? err.message : "Failed to log dropped catch.",
      });
    } finally {
      setSavingDropCatch(false);
    }
  }

  async function handleDeleteDroppedCatch(eventId: string) {
    if (!db || !selectedMatch) return;
    try {
      const next = await deleteDroppedCatchEvent(db, selectedMatch.id, eventId);
      setDroppedCatches(next);
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to remove dropped catch entry.",
      });
    }
  }

  function toggleActiveSubstituteFielder(name: string) {
    const clean = name.trim();
    if (!clean) return;
    setActiveSubstituteFielders((prev) =>
      prev.some((n) => n.toLowerCase() === clean.toLowerCase())
        ? prev.filter((n) => n.toLowerCase() !== clean.toLowerCase())
        : [...prev, clean]
    );
  }

  function addCustomSubstituteFielder() {
    const clean = subCustomInput.trim();
    if (!clean) return;
    setActiveSubstituteFielders((prev) =>
      prev.some((n) => n.toLowerCase() === clean.toLowerCase())
        ? prev
        : [...prev, clean]
    );
    setSubCustomInput("");
  }

  function handleAddCommentaryEntry() {
    const txt = commTextInput.trim();
    if (!txt) return;
    const nowIso = new Date().toISOString();
    const entry: MatchCommentaryEntry = {
      id: buildCommentaryId(nowIso),
      over: commOverInput.trim() || "0.0",
      kind: commKindInput,
      text: txt,
      createdAt: nowIso,
      inningsIndex: Math.max(0, liveInningsIndex),
    };
    setCommentaryFeed((prev) => [entry, ...prev].slice(0, 80));
    setCommTextInput("");
  }

  async function handleSyncExternalCommentary(
    syncMode: "auto" | "provider" | "payload" = "auto"
  ) {
    if (!db || !selectedMatch) return;
    const idToken = await auth?.currentUser?.getIdToken().catch(() => null);
    if (!idToken) {
      setNotice({
        kind: "error",
        text: "Sign in as Admin before syncing commentary.",
      });
      return;
    }

    const usePayload =
      syncMode === "payload" ||
      (syncMode === "auto" && extRawFeedLines.trim().length > 0);
    if (syncMode === "payload" && !extRawFeedLines.trim()) {
      setNotice({
        kind: "error",
        text: "Paste at least one commentary line before syncing payload.",
      });
      return;
    }

    setSyncingFeed(true);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/matches/${encodeURIComponent(selectedMatch.id)}/commentary-sync`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            mode: usePayload ? "payload" : "provider",
            sourceLabel: extSourceLabel.trim() || "Live Match Wire",
            inningsIndex: Math.max(0, extFeedInnIdx),
            ...(usePayload ? { rawLines: extRawFeedLines } : {}),
          }),
        }
      );

      const json = (await res.json()) as {
        ok?: boolean;
        mode?: string;
        configured?: boolean;
        items?: MatchExternalCommentaryItem[];
        count?: number;
        message?: string;
        error?: string;
      };

      if (!res.ok || !json.ok) {
        throw new Error(json.error || `Sync failed (HTTP ${res.status}).`);
      }

      const incoming = json.items ?? [];
      if (incoming.length > 0) {
        const mergedExt = await syncExternalCommentaryToMatch(
          db,
          selectedMatch.id,
          incoming
        );
        if (usePayload) {
          setExtRawFeedLines("");
        }
        setNotice({
          kind: "success",
          text: `Synced ${incoming.length} external commentary line${incoming.length === 1 ? "" : "s"} (${mergedExt.length} total in Wallet).`,
        });
      } else {
        setNotice({
          kind: "success",
          text:
            json.message ||
            "Sync checked: no new external commentary items returned.",
        });
      }
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to sync external commentary feed.",
      });
    } finally {
      setSyncingFeed(false);
    }
  }

  async function handleClearExternalCommentary() {
    if (!db || !selectedMatch) return;
    setSyncingFeed(true);
    setNotice(null);
    try {
      await clearMatchExternalCommentary(db, selectedMatch.id);
      setNotice({
        kind: "success",
        text: "Cleared synced external commentary items for this match.",
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to clear external commentary.",
      });
    } finally {
      setSyncingFeed(false);
    }
  }

  async function handleStartLiveDrs() {
    if (!db || !selectedMatch) return;
    setDrsActionBusy(true);
    setNotice(null);
    try {
      const activeInn =
        scoreInnings[Math.max(0, liveInningsIndex)] ??
        scoreInnings[scoreInnings.length - 1];
      const event = await triggerLiveDrsReview(db, selectedMatch.id, {
        teamSide: drsConsoleTeamSide,
        reviewType: drsConsoleType,
        originalDecision: drsConsoleOrig,
        over: drsConsoleOver.trim() || activeInn?.overs || commOverInput,
        batterName: drsConsoleBatter.trim() || liveStrip.strikerName,
        bowlerName: drsConsoleBowler.trim() || liveStrip.bowlerName,
        durationSec: drsConsoleDurationSec,
        note: drsConsoleNote,
      });
      setDrsNowMs(event.startedAtMs);
      setNotice({
        kind: "success",
        text: `Live DRS started (${event.durationSec}s timer) for ${
          event.teamSide === "A" ? selectedMatch.teamACode : selectedMatch.teamBCode
        }.`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error ? err.message : "Failed to start Live DRS.",
      });
    } finally {
      setDrsActionBusy(false);
    }
  }

  async function handleResolveLiveDrs(
    outcome: "RETAINED" | "OVERTURNED" | "UMPIRES_CALL"
  ) {
    if (!db || !selectedMatch) return;
    setDrsActionBusy(true);
    setNotice(null);
    try {
      const res = await resolveLiveDrsReview(db, selectedMatch.id, {
        outcome,
        note: drsConsoleNote,
      });
      setDrsReviews(res.drsReviews);
      setDrsConsoleNote("");
      setNotice({
        kind: "success",
        text:
          outcome === "OVERTURNED"
            ? "DRS resolved: Decision OVERTURNED (review retained)."
            : outcome === "UMPIRES_CALL"
              ? "DRS resolved: UMPIRE'S CALL (review retained)."
              : "DRS resolved: Original decision HELD / RETAINED (review deducted).",
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error ? err.message : "Failed to resolve Live DRS.",
      });
    } finally {
      setDrsActionBusy(false);
    }
  }

  async function handleDismissLiveDrs() {
    if (!db || !selectedMatch) return;
    setDrsActionBusy(true);
    try {
      await clearActiveDrsReview(db, selectedMatch.id);
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error ? err.message : "Failed to dismiss DRS banner.",
      });
    } finally {
      setDrsActionBusy(false);
    }
  }

  async function handleSaveLiveCenter() {
    if (!db || !selectedMatch) return;
    setSavingLiveCenter(true);
    setNotice(null);
    try {
      const tossPayload: MatchTossInfo = {
        winnerSide: tossWinnerSide,
        decision: tossDecision,
        summary:
          scoreToss.trim() ||
          formatTossSummaryText(
            selectedMatch.teamAName,
            selectedMatch.teamBName,
            tossWinnerSide,
            tossDecision
          ),
      };
      const activeIdx = Math.max(0, liveInningsIndex);
      const activeInn =
        scoreInnings[activeIdx] ??
        scoreInnings[scoreInnings.length - 1];
      let nextProjectedScore = activeIdx === 1 ? "" : liveStrip.projectedScore ?? "";
      if (activeIdx !== 1 && activeInn) {
        const cfg = getFormatProjectionConfig(selectedMatch.format);
        if (cfg.maxOvers > 0 && activeInn.wickets < 10) {
          const ladder = buildProjectedScoreLadder({
            runs: activeInn.runs,
            oversStr: activeInn.overs,
            maxOvers: cfg.maxOvers,
            stretchRates: cfg.stretchRates,
          });
          if (!ladder.isComplete && ladder.completedBalls > 0) {
            nextProjectedScore = `${ladder.primaryRows[0].projectedScore} (at ${ladder.crrFormatted})`;
          }
        }
      }
      const nextStrip: MatchLiveStrip = {
        ...liveStrip,
        scoringMode,
        projectedScore: nextProjectedScore,
      };
      setLiveStrip(nextStrip);

      const celState = reconcileCelebrationLifecycle({
        activeCelebration: selectedMatch.activeCelebration,
        celebrationHistory: selectedMatch.celebrationHistory,
        currentLegalBalls: activeInn
          ? oversStringToTotalBalls(activeInn.overs)
          : undefined,
        nowMs: Date.now(),
        activeDrs: selectedMatch.activeDrs,
      });

      const parsedMatchNum = Number.parseInt(scoreMatchNumber, 10);
      const parsedSeriesLen = Number.parseInt(scoreSeriesLength, 10);
      const motmPayload = scorePotm.trim()
        ? {
            name: scorePotm.trim(),
            teamCode: scoreMotmTeam.trim() || undefined,
            avatarUrl: scoreMotmAvatar.trim() || undefined,
            matchContribution: scoreMotmMatchContrib.trim() || undefined,
            seriesContribution: scoreMotmSeriesContrib.trim() || undefined,
          }
        : null;
      const potsPayload = scorePotsName.trim()
        ? {
            name: scorePotsName.trim(),
            teamCode: scorePotsTeam.trim() || undefined,
            avatarUrl: scorePotsAvatar.trim() || undefined,
            matchContribution: scorePotsMatchContrib.trim() || undefined,
            seriesContribution: scorePotsSeriesContrib.trim() || undefined,
          }
        : null;

      await saveMatchLiveCenter(db, selectedMatch.id, {
        scoringMode,
        teamALogoUrl: selectedTeamALogoUrl,
        teamBLogoUrl: selectedTeamBLogoUrl,
        toss: tossPayload,
        tossSummary: tossPayload.summary,
        liveStrip: nextStrip,
        commentaryFeed,
        drsReviews,
        matchOfficials,
        liveNote: scoreLiveNote,
        ballByBallNotes: scoreBallByBall,
        playerOfTheMatch: scorePotm,
        manOfTheMatch: motmPayload,
        playerOfTheSeries: scorePotsName,
        manOfTheSeries: potsPayload,
        ...(Number.isFinite(parsedMatchNum) && parsedMatchNum > 0
          ? { matchNumber: parsedMatchNum }
          : {}),
        ...(Number.isFinite(parsedSeriesLen) && parsedSeriesLen > 0
          ? { seriesLength: parsedSeriesLen }
          : {}),
        isSeriesFinale:
          scoreForceFinale || isSeriesFinaleMatch(selectedMatch, matches),
        innings: scoreInnings,
        activeSubstituteFielders,
        concussionSubstitutes: concussionSubs,
        activeCelebration: celState.activeCelebration,
        celebrationHistory: celState.celebrationHistory,
        playingXIA: playingXIA.slice(0, 11),
        playingXIB: playingXIB.slice(0, 11),
        playingXICaptainA,
        playingXIKeeperA,
        playingXICaptainB,
        playingXIKeeperB,
        teamASquad,
        teamBSquad,
      });
      setNotice({
        kind: "success",
        text: `Saved ${scoringMode === "checkpoints" ? "Over Checkpoints mode" : "Ball-by-Ball Live"}, Logos, Toss & DRS for ${selectedMatch.teamACode} vs ${selectedMatch.teamBCode}!`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to save live center controls.",
      });
    } finally {
      setSavingLiveCenter(false);
    }
  }

  async function handleSaveCheckpointEntry(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!db || !selectedMatch) return;
    if (!cpTeamScore.trim()) {
      setNotice({
        kind: "error",
        text: "Enter the team score (e.g. 112/2) for this over checkpoint.",
      });
      return;
    }

    setSavingCheckpoints(true);
    setNotice(null);
    try {
      const cleanIdx = Math.max(0, cpInningsIndex);
      const firstCode =
        scoreInnings[0]?.battingTeamCode || selectedMatch.teamACode;
      const secondCode =
        firstCode === selectedMatch.teamACode
          ? selectedMatch.teamBCode
          : selectedMatch.teamACode;
      const battingTeamCode =
        scoreInnings[cleanIdx]?.battingTeamCode ||
        (cleanIdx % 2 === 0 ? firstCode : secondCode);
      const battingTeamName =
        battingTeamCode === selectedMatch.teamACode
          ? selectedMatch.teamAName
          : selectedMatch.teamBName;

      const synced = upsertCheckpointIntoListAndInnings({
        checkpoints,
        inningsList: scoreInnings,
        inningsIndex: cleanIdx,
        over: cpOver,
        teamScore: cpTeamScore,
        wickets: cpWickets,
        runRate: cpRunRate,
        note: cpNote,
        battingTeamCode,
        battingTeamName,
        nowIso: new Date().toISOString(),
        nowMs: Date.now(),
        autoSyncDerived: {
          fow: autoSyncFow,
          powerplays: autoSyncPowerplays,
          partnerships: autoSyncPartnerships,
        },
        activeCelebration: selectedMatch.activeCelebration,
        celebrationHistory: selectedMatch.celebrationHistory,
        activeDrs: selectedMatch.activeDrs,
      });

      const nextLiveNote = cpUpdateLiveNote ? synced.liveNote : scoreLiveNote;

      const cpInn = synced.inningsList[cleanIdx];
      let cpProjectedScore = cleanIdx === 1 ? "" : liveStrip.projectedScore ?? "";
      if (cleanIdx !== 1 && cpInn) {
        const cfg = getFormatProjectionConfig(selectedMatch.format);
        if (cfg.maxOvers > 0 && cpInn.wickets < 10) {
          const ladder = buildProjectedScoreLadder({
            runs: cpInn.runs,
            oversStr: cpInn.overs,
            maxOvers: cfg.maxOvers,
            stretchRates: cfg.stretchRates,
          });
          if (!ladder.isComplete && ladder.completedBalls > 0) {
            cpProjectedScore = `${ladder.primaryRows[0].projectedScore} (at ${ladder.crrFormatted})`;
          }
        }
      }
      const nextStrip: MatchLiveStrip = {
        ...liveStrip,
        scoringMode: "checkpoints",
        projectedScore: cpProjectedScore,
      };

      await saveMatchLiveCenter(db, selectedMatch.id, {
        scoringMode: "checkpoints",
        checkpoints: synced.checkpoints,
        innings: synced.inningsList,
        liveStrip: nextStrip,
        activeCelebration: synced.activeCelebration,
        celebrationHistory: synced.celebrationHistory,
        ...(cpUpdateLiveNote ? { liveNote: nextLiveNote } : {}),
      });

      setCheckpoints(synced.checkpoints);
      setScoreInnings(synced.inningsList);
      setLiveStrip(nextStrip);
      setScoringMode("checkpoints");
      if (cpUpdateLiveNote) setScoreLiveNote(nextLiveNote);
      setNotice({
        kind: "success",
        text: `Saved ${cpOver} Ov checkpoint (${cpTeamScore.trim()}) & synced innings non-destructively.`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error ? err.message : "Failed to save checkpoint.",
      });
    } finally {
      setSavingCheckpoints(false);
    }
  }

  async function handleDeleteCheckpoint(idxToRemove: number) {
    if (!db || !selectedMatch) return;
    setSavingCheckpoints(true);
    setNotice(null);
    try {
      const nextList = checkpoints.filter((_, i) => i !== idxToRemove);
      await saveMatchCheckpoints(db, selectedMatch.id, nextList);
      setCheckpoints(nextList);
      setNotice({
        kind: "success",
        text: "Checkpoint removed.",
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error ? err.message : "Failed to remove checkpoint.",
      });
    } finally {
      setSavingCheckpoints(false);
    }
  }

  async function handleStartThirdUmpire() {
    if (!db || !selectedMatch) return;
    setSavingThirdUmpire(true);
    setNotice(null);
    try {
      const safeIdx = Math.min(
        Math.max(0, liveInningsIndex),
        Math.max(0, scoreInnings.length - 1)
      );
      const activeInn = scoreInnings[safeIdx];
      const res = await startThirdUmpireReview(db, selectedMatch.id, {
        reason: tuReason,
        over: activeInn?.overs || commOverInput || "0.0",
        batterName:
          tuDismissedRole === "nonStriker"
            ? liveStrip.nonStrikerName || liveStrip.strikerName
            : liveStrip.strikerName,
        bowlerName: tuBowler || liveStrip.bowlerName,
        fielderName: tuFielder,
        inningsIndex: safeIdx,
      });
      setCommentaryFeed(res.commentaryFeed);
      setNotice({
        kind: "success",
        text: "Third Umpire review set to DECISION PENDING.",
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to start Third Umpire review.",
      });
    } finally {
      setSavingThirdUmpire(false);
    }
  }

  async function handleResolveThirdUmpire(verdict: "OUT" | "NOT_OUT") {
    if (!db || !selectedMatch) return;
    setSavingThirdUmpire(true);
    setNotice(null);
    try {
      const safeIdx = Math.min(
        Math.max(0, liveInningsIndex),
        Math.max(0, scoreInnings.length - 1)
      );
      const res = await resolveThirdUmpireReview(db, selectedMatch.id, {
        verdict,
        reason: tuReason,
        dismissalType: tuDismissalType,
        fielder: tuFielder,
        bowler: tuBowler || liveStrip.bowlerName,
        dismissedRole: tuDismissedRole,
        incomingBatter: tuIncomingBatter,
        runsAwarded: tuRunsAwarded,
        deliveryKind: tuDeliveryKind,
        inningsIndex: safeIdx,
        allowQuotaOverride,
        allowCompletedOverride,
      });
      setScoreInnings(res.innings);
      setLiveStrip(res.liveStrip);
      setCommentaryFeed(res.commentaryFeed);
      setScoreLiveNote(res.liveNote);
      if (res.nextInningsIndex !== safeIdx) {
        setLiveInningsIndex(res.nextInningsIndex);
      }
      if (res.matchCompleted && res.nextStatus) {
        setScoreStatus(res.nextStatus);
        setScoreResult(res.resultSummary ?? "");
      }
      setNotice({
        kind: "success",
        text: `Third Umpire verdict resolved: ${verdict === "OUT" ? "OUT" : "NOT OUT"}.`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to resolve Third Umpire verdict.",
      });
    } finally {
      setSavingThirdUmpire(false);
    }
  }

  async function handleClearThirdUmpire() {
    if (!db || !selectedMatch) return;
    setSavingThirdUmpire(true);
    setNotice(null);
    try {
      await clearThirdUmpireReview(db, selectedMatch.id);
      setNotice({
        kind: "success",
        text: "Cleared Third Umpire banner.",
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to clear Third Umpire banner.",
      });
    } finally {
      setSavingThirdUmpire(false);
    }
  }

  async function handleFireCelebration() {
    if (!db || !selectedMatch) return;
    const cleanPlayer = celPlayerName.trim();
    if (!cleanPlayer) {
      setNotice({
        kind: "error",
        text: "Select or enter a player name for the celebration banner.",
      });
      return;
    }
    setSavingCelebration(true);
    setNotice(null);
    try {
      const activeInn =
        scoreInnings[Math.max(0, liveInningsIndex)] ??
        scoreInnings[scoreInnings.length - 1];
      const currentLegalBalls = activeInn
        ? oversStringToTotalBalls(activeInn.overs)
        : undefined;
      const res = await triggerMatchCelebration(db, selectedMatch.id, {
        kind: celKind,
        teamSide: celTeamSide,
        playerName: cleanPlayer,
        statLine: celStatLine.trim() || "Milestone",
        over: celOver.trim() || activeInn?.overs || undefined,
        subtext: celSubtext.trim() || undefined,
        dismissAfterBalls: celDismissAfterBalls,
        triggeredAtLegalBalls: currentLegalBalls,
      });
      setNotice({
        kind: "success",
        text: res.deferredToHistory
          ? `DRS is IN REVIEW — queued ${cleanPlayer}'s banner into Recent Moments without overwriting DRS.`
          : `Celebration banner fired for ${cleanPlayer} (auto-expires after ${celDismissAfterBalls} ball${celDismissAfterBalls === 1 ? "" : "s"}).`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to trigger celebration banner.",
      });
    } finally {
      setSavingCelebration(false);
    }
  }

  async function handleClearCelebration() {
    if (!db || !selectedMatch) return;
    setSavingCelebration(true);
    setNotice(null);
    try {
      await clearMatchCelebration(db, selectedMatch.id, true);
      setNotice({
        kind: "success",
        text: "Cleared active celebration banner.",
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to clear celebration banner.",
      });
    } finally {
      setSavingCelebration(false);
    }
  }

  async function handleSyncOfficialSchedules() {
    if (!db) return;
    setSyncingSchedules(true);
    setNotice(null);
    try {
      const res = await syncOfficialCricketSchedules(db);
      setNotice({
        kind: "success",
        text: `Official schedules synced: ${res.createdCount} new fixture(s) seeded, ${res.updatedSquadsCount} Sri Lanka squad(s) backfilled, ${res.skippedCount} existing fixture(s) preserved untouched.`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to sync official cricket schedules.",
      });
    } finally {
      setSyncingSchedules(false);
    }
  }

  async function handleForceReseedSl2026() {
    if (!db) return;
    if (!confirmForceReseedSl) {
      setConfirmForceReseedSl(true);
      return;
    }
    setReSeedingSl(true);
    setNotice(null);
    try {
      const { updatedCount, skippedCompletedCount } =
        await forceReseedSl2026Matches(db, {
          forceOverwriteCompleted: forceOverwriteCompletedSl,
        });
      setConfirmForceReseedSl(false);
      setForceOverwriteCompletedSl(false);
      setNotice({
        kind: "success",
        text: `Re-seeded ${updatedCount} SL 2026 fixture${updatedCount === 1 ? "" : "s"}${
          skippedCompletedCount > 0
            ? ` (skipped ${skippedCompletedCount} completed/locked match${skippedCompletedCount === 1 ? "" : "es"}).`
            : "."
        }`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to force re-seed SL 2026 matches.",
      });
    } finally {
      setReSeedingSl(false);
    }
  }

  function handleCopyXIFromPreviousMatch(side: "A" | "B") {
    if (!previousMatchInSeries || !selectedMatch) return;
    const prevXiNames = resolveTeamXINames(previousMatchInSeries, side);
    if (prevXiNames.length === 0) {
      setNotice({
        kind: "error",
        text: `No Playing XI found on ${previousMatchInSeries.matchTitle} for Team ${side}.`,
      });
      return;
    }

    const currPool = side === "A" ? [...teamASquad] : [...teamBSquad];
    const prevPool =
      side === "A"
        ? previousMatchInSeries.teamASquadPool?.length
          ? previousMatchInSeries.teamASquadPool
          : previousMatchInSeries.teamASquad
        : previousMatchInSeries.teamBSquadPool?.length
          ? previousMatchInSeries.teamBSquadPool
          : previousMatchInSeries.teamBSquad;

    const selectedIds: string[] = [];
    for (const xiName of prevXiNames) {
      let existing = currPool.find(
        (p) => p.name.toLowerCase() === xiName.toLowerCase()
      );
      if (!existing) {
        const fromPrev = prevPool.find(
          (p) => p.name.toLowerCase() === xiName.toLowerCase()
        );
        const slugKey = xiName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
        existing = fromPrev
          ? {
              ...fromPrev,
              id: fromPrev.id || `sq-${side.toLowerCase()}-copy-${slugKey}-${currPool.length}`,
            }
          : {
              id: `sq-${side.toLowerCase()}-copy-${slugKey}-${currPool.length}`,
              name: xiName,
              role: "Batter",
              isPlayingXI: true,
            };
        currPool.push(existing);
      }
      selectedIds.push(existing.id);
    }

    const prevCap =
      side === "A"
        ? previousMatchInSeries.playingXICaptainA
        : previousMatchInSeries.playingXICaptainB;
    const prevWk =
      side === "A"
        ? previousMatchInSeries.playingXIKeeperA
        : previousMatchInSeries.playingXIKeeperB;

    const capId =
      currPool.find(
        (p) =>
          p.id === prevCap ||
          p.name.toLowerCase() === (prevCap ?? "").toLowerCase() ||
          p.isCaptain
      )?.id ?? "";
    const wkId =
      currPool.find(
        (p) =>
          p.id === prevWk ||
          p.name.toLowerCase() === (prevWk ?? "").toLowerCase() ||
          p.isWicketkeeper
      )?.id ?? "";

    const xiSet = new Set(selectedIds);
    const updatedPool = currPool.map((p) => ({
      ...p,
      isPlayingXI: xiSet.has(p.id),
    }));

    if (side === "A") {
      setTeamASquad(updatedPool);
      setPlayingXIA(selectedIds);
      if (capId) setPlayingXICaptainA(capId);
      if (wkId) setPlayingXIKeeperA(wkId);
    } else {
      setTeamBSquad(updatedPool);
      setPlayingXIB(selectedIds);
      if (capId) setPlayingXICaptainB(capId);
      if (wkId) setPlayingXIKeeperB(wkId);
    }

    setNotice({
      kind: "success",
      text: `Copied ${selectedIds.length} Playing XI players from ${previousMatchInSeries.matchTitle} for ${side === "A" ? selectedMatch.teamACode : selectedMatch.teamBCode}. Click "Save Playing XI" to persist.`,
    });
  }

  async function handleCreateBatchSeries(e: React.FormEvent) {
    e.preventDefault();
    if (!db) return;
    if (batchReplaceExisting && !confirmBatchReplace) {
      setConfirmBatchReplace(true);
      return;
    }
    setSavingBatchSeries(true);
    setNotice(null);
    try {
      const venues = batchVenuesText
        .split(/\n+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await createBatchSeriesFixtures(db, {
        seriesName: batchSeriesName,
        format: batchFormat,
        gender: batchGender,
        teamACode: batchTeamACode,
        teamAName: batchTeamAName,
        teamALogoUrl: batchTeamALogoUrl,
        teamBCode: batchTeamBCode,
        teamBName: batchTeamBName,
        teamBLogoUrl: batchTeamBLogoUrl,
        startTimeInput: batchStartTime,
        matchCount: batchMatchCount,
        intervalDays: batchIntervalDays,
        venues,
        isIndiaMatch: batchIsIndia,
        replaceExistingInSeries: batchReplaceExisting,
      });
      setConfirmBatchReplace(false);
      setShowBatchSeries(false);
      setNotice({
        kind: "success",
        text: `Series "${batchSeriesName}" saved: ${res.createdCount} fixture(s) created${res.deletedCount > 0 ? `, ${res.deletedCount} existing series fixture(s) replaced` : ""}.`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error ? err.message : "Failed to create series batch.",
      });
    } finally {
      setSavingBatchSeries(false);
    }
  }

  async function handleSaveFixture(e: React.FormEvent) {
    e.preventDefault();
    if (!db) return;
    setSavingFixture(true);
    setNotice(null);
    try {
      const saved = await saveCricketFixture(db, {
        id: fixtureForm.id || undefined,
        seriesName: fixtureForm.seriesName,
        matchTitle: fixtureForm.matchTitle,
        format: fixtureForm.format,
        gender: fixtureForm.gender,
        teamACode: fixtureForm.teamACode,
        teamAName: fixtureForm.teamAName,
        teamALogoUrl: fixtureForm.teamALogoUrl,
        teamBCode: fixtureForm.teamBCode,
        teamBName: fixtureForm.teamBName,
        teamBLogoUrl: fixtureForm.teamBLogoUrl,
        venue: fixtureForm.venue,
        startTimeInput: fixtureForm.startTimeInput,
        status: fixtureForm.status,
        isIndiaMatch: fixtureForm.isIndiaMatch,
        tossSummary: fixtureForm.tossSummary,
        liveNote: fixtureForm.liveNote,
        resultSummary: fixtureForm.resultSummary,
      });
      setFixtureForm(emptyFixtureForm());
      loadMatchIntoEditors(saved);
      setNotice({
        kind: "success",
        text: `${fixtureForm.id ? "Updated" : "Added"} ${saved.teamACode} vs ${saved.teamBCode} (${saved.matchTitle}).`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to save fixture.",
      });
    } finally {
      setSavingFixture(false);
    }
  }

  async function handleDeleteFixture(id: string) {
    if (!db) return;
    try {
      await deleteCricketMatch(db, id);
      setConfirmDeleteId(null);
      if (selectedMatchId === id) setSelectedMatchId("");
      setNotice({
        kind: "success",
        text: "Fixture deleted from cricket_matches.",
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to delete fixture.",
      });
    }
  }

  function handleAddInnings(teamSide: "A" | "B") {
    if (!selectedMatch) return;
    if (selectedMatch.format !== "Test" && scoreInnings.length >= 2) {
      setNotice({
        kind: "error",
        text: "Limited-overs matches (ODI / T20 / IPL) only allow 2 innings.",
      });
      return;
    }
    const code =
      teamSide === "A" ? selectedMatch.teamACode : selectedMatch.teamBCode;
    const name =
      teamSide === "A" ? selectedMatch.teamAName : selectedMatch.teamBName;
    const nextNum = scoreInnings.length + 1;
    setScoreInnings((prev) => [
      ...prev,
      {
        id: `inn-${nextNum}-${Date.now()}`,
        inningsNumber: nextNum,
        battingTeamCode: code,
        battingTeamName: name,
        runs: 0,
        wickets: 0,
        overs: "0.0",
        note: "",
        extras: {
          byes: 0,
          legByes: 0,
          wides: 0,
          noBalls: 0,
          penalty: 0,
          total: 0,
        },
        didNotBat: [],
        fallOfWickets: [],
        fallOfWicketsList: [],
        powerplays: [],
        partnerships: [],
        batting: [],
        bowling: [],
      },
    ]);
  }

  function applyDerivedSectionsLocal(
    inn: MatchInningsSnapshot,
    flags: { fow: boolean; powerplays: boolean; partnerships: boolean }
  ): MatchInningsSnapshot {
    const next: MatchInningsSnapshot = { ...inn };
    if (flags.fow && next.batting.length > 0) {
      const derivedFow = sortFallOfWicketsEntries(
        deriveFallOfWicketsFromInnings(next)
      );
      next.fallOfWicketsList = derivedFow;
      next.fallOfWickets = derivedFow.map(
        (f) => `${f.score} (${f.player}, ${f.over})`
      );
    }
    if (flags.powerplays) {
      const derivedPp = derivePowerplaysFromInnings(next, checkpoints);
      if (derivedPp.length > 0) {
        next.powerplays = derivedPp;
      }
    }
    if (flags.partnerships && next.batting.length >= 2) {
      next.partnerships = derivePartnershipsFromInnings(next, next.extras, {
        preservePerStandExtras: next.partnerships,
        activeStrikerName: liveStrip.strikerName,
        activeNonStrikerName: liveStrip.nonStrikerName,
      });
    }
    return next;
  }

  function syncInningsSectionNow(
    innIdx: number,
    section: "fow" | "powerplays" | "partnerships"
  ) {
    if (section === "fow") setAutoSyncFow(true);
    if (section === "powerplays") setAutoSyncPowerplays(true);
    if (section === "partnerships") setAutoSyncPartnerships(true);
    setScoreInnings((prev) =>
      prev.map((inn, i) =>
        i === innIdx
          ? applyDerivedSectionsLocal(inn, {
              fow: section === "fow",
              powerplays: section === "powerplays",
              partnerships: section === "partnerships",
            })
          : inn
      )
    );
  }

  function updateInningsExtras(innIdx: number, patch: Partial<MatchExtras>) {
    setScoreInnings((prev) =>
      prev.map((inn, i) => {
        if (i !== innIdx) return inn;
        const next: MatchExtras = {
          byes: inn.extras?.byes ?? 0,
          legByes: inn.extras?.legByes ?? 0,
          wides: inn.extras?.wides ?? 0,
          noBalls: inn.extras?.noBalls ?? 0,
          penalty: inn.extras?.penalty ?? 0,
          ...patch,
        };
        next.total = deriveInningsExtrasTotal(next);
        return applyDerivedSectionsLocal(
          { ...inn, extras: next },
          {
            fow: autoSyncFow,
            powerplays: autoSyncPowerplays,
            partnerships: autoSyncPartnerships,
          }
        );
      })
    );
  }

  function addFowRow(innIdx: number) {
    setAutoSyncFow(false);
    const row: MatchFallOfWicketEntry = { player: "", score: "", over: "" };
    setScoreInnings((prev) =>
      prev.map((inn, i) =>
        i === innIdx
          ? {
              ...inn,
              fallOfWicketsList: [...(inn.fallOfWicketsList ?? []), row],
            }
          : inn
      )
    );
  }

  function updateFowRow(
    innIdx: number,
    rowIdx: number,
    patch: Partial<MatchFallOfWicketEntry>
  ) {
    setAutoSyncFow(false);
    setScoreInnings((prev) =>
      prev.map((inn, i) =>
        i === innIdx
          ? {
              ...inn,
              fallOfWicketsList: (inn.fallOfWicketsList ?? []).map((f, fi) =>
                fi === rowIdx ? { ...f, ...patch } : f
              ),
            }
          : inn
      )
    );
  }

  function removeFowRow(innIdx: number, rowIdx: number) {
    setAutoSyncFow(false);
    setScoreInnings((prev) =>
      prev.map((inn, i) =>
        i === innIdx
          ? {
              ...inn,
              fallOfWicketsList: (inn.fallOfWicketsList ?? []).filter(
                (_, fi) => fi !== rowIdx
              ),
            }
          : inn
      )
    );
  }

  function addPowerplayRow(innIdx: number) {
    setAutoSyncPowerplays(false);
    const row: MatchPowerplayEntry = { label: "Mandatory", overs: "", runs: 0 };
    setScoreInnings((prev) =>
      prev.map((inn, i) =>
        i === innIdx
          ? { ...inn, powerplays: [...(inn.powerplays ?? []), row] }
          : inn
      )
    );
  }

  function updatePowerplayRow(
    innIdx: number,
    rowIdx: number,
    patch: Partial<MatchPowerplayEntry>
  ) {
    setAutoSyncPowerplays(false);
    setScoreInnings((prev) =>
      prev.map((inn, i) =>
        i === innIdx
          ? {
              ...inn,
              powerplays: (inn.powerplays ?? []).map((pp, pi) =>
                pi === rowIdx ? { ...pp, ...patch } : pp
              ),
            }
          : inn
      )
    );
  }

  function removePowerplayRow(innIdx: number, rowIdx: number) {
    setAutoSyncPowerplays(false);
    setScoreInnings((prev) =>
      prev.map((inn, i) =>
        i === innIdx
          ? {
              ...inn,
              powerplays: (inn.powerplays ?? []).filter((_, pi) => pi !== rowIdx),
            }
          : inn
      )
    );
  }

  function addPartnershipRow(innIdx: number) {
    setAutoSyncPartnerships(false);
    const row: MatchPartnershipEntry = {
      batter1Name: "",
      batter1Runs: 0,
      batter1Balls: 0,
      totalRuns: 0,
      totalBalls: 0,
      batter2Name: "",
      batter2Runs: 0,
      batter2Balls: 0,
      batterRuns: 0,
      wides: 0,
      noBalls: 0,
      byes: 0,
      legByes: 0,
      penalty: 0,
      extrasIncluded: 0,
    };
    setScoreInnings((prev) =>
      prev.map((inn, i) =>
        i === innIdx
          ? { ...inn, partnerships: [...(inn.partnerships ?? []), row] }
          : inn
      )
    );
  }

  function updatePartnershipRow(
    innIdx: number,
    rowIdx: number,
    patch: Partial<MatchPartnershipEntry>
  ) {
    const touchesComponents =
      "batter1Runs" in patch ||
      "batter2Runs" in patch ||
      "wides" in patch ||
      "noBalls" in patch ||
      "byes" in patch ||
      "legByes" in patch ||
      "penalty" in patch;
    if (!touchesComponents || "totalRuns" in patch) {
      setAutoSyncPartnerships(false);
    }
    setScoreInnings((prev) =>
      prev.map((inn, i) => {
        if (i !== innIdx) return inn;
        return {
          ...inn,
          partnerships: (inn.partnerships ?? []).map((pt, pi) => {
            if (pi !== rowIdx) return pt;
            const merged: MatchPartnershipEntry = { ...pt, ...patch };
            const bRuns =
              (Number(merged.batter1Runs) || 0) +
              (Number(merged.batter2Runs) || 0);
            const extrasInc =
              (Number(merged.wides) || 0) +
              (Number(merged.noBalls) || 0) +
              (Number(merged.byes) || 0) +
              (Number(merged.legByes) || 0) +
              (Number(merged.penalty) || 0);
            merged.batterRuns = bRuns;
            merged.extrasIncluded = extrasInc;
            if (!("totalRuns" in patch) && touchesComponents) {
              merged.totalRuns = bRuns + extrasInc;
            }
            if (
              !("totalBalls" in patch) &&
              ("batter1Balls" in patch || "batter2Balls" in patch)
            ) {
              merged.totalBalls =
                (Number(merged.batter1Balls) || 0) +
                (Number(merged.batter2Balls) || 0);
            }
            return merged;
          }),
        };
      })
    );
  }

  function removePartnershipRow(innIdx: number, rowIdx: number) {
    setAutoSyncPartnerships(false);
    setScoreInnings((prev) =>
      prev.map((inn, i) =>
        i === innIdx
          ? {
              ...inn,
              partnerships: (inn.partnerships ?? []).filter(
                (_, pi) => pi !== rowIdx
              ),
            }
          : inn
      )
    );
  }

  function updateInningsField(
    innIdx: number,
    patch: Partial<MatchInningsSnapshot>
  ) {
    const target = scoreInnings[innIdx];
    const nextRuns = patch.runs ?? target?.runs ?? 0;
    const nextOvers = patch.overs ?? target?.overs ?? "0.0";
    const nextWickets = patch.wickets ?? target?.wickets ?? 0;

    setScoreInnings((prev) =>
      prev.map((inn, i) => (i === innIdx ? { ...inn, ...patch } : inn))
    );

    if (
      selectedMatch &&
      innIdx !== 1 &&
      innIdx === Math.min(Math.max(0, liveInningsIndex), Math.max(0, scoreInnings.length - 1)) &&
      ("runs" in patch || "overs" in patch || "wickets" in patch)
    ) {
      const cfg = getFormatProjectionConfig(selectedMatch.format);
      if (cfg.maxOvers > 0 && nextWickets < 10) {
        const ladder = buildProjectedScoreLadder({
          runs: nextRuns,
          oversStr: nextOvers,
          maxOvers: cfg.maxOvers,
          stretchRates: cfg.stretchRates,
        });
        if (!ladder.isComplete && ladder.completedBalls > 0) {
          setLiveStrip((ls) => ({
            ...ls,
            projectedScore: `${ladder.primaryRows[0].projectedScore} (at ${ladder.crrFormatted})`,
          }));
        }
      }
    }
  }

  function addBatterRow(innIdx: number) {
    const newRow: MatchBatterLine = {
      id: `bat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      playerId: "",
      name: "",
      status: "not out",
      dismissalType: "not_out",
      dismissedByFielder: "",
      dismissedByBowler: "",
      dismissalText: "not out",
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
    };
    setScoreInnings((prev) =>
      prev.map((inn, i) =>
        i === innIdx ? { ...inn, batting: [...inn.batting, newRow] } : inn
      )
    );
  }

  function updateBatterRow(
    innIdx: number,
    batIdx: number,
    patch: Partial<MatchBatterLine>
  ) {
    setScoreInnings((prev) =>
      prev.map((inn, i) => {
        if (i !== innIdx) return inn;
        const nextBatting = inn.batting.map((b, bi) => {
          if (bi !== batIdx) return b;
          const merged: MatchBatterLine = { ...b, ...patch };
          const touchedDismissalStruct =
            "dismissalType" in patch ||
            "dismissedByFielder" in patch ||
            "fielderIsSubstitute" in patch ||
            "dismissedByBowler" in patch;
          if (touchedDismissalStruct) {
            const formatted = formatDismissalLine(merged);
            merged.dismissalText = formatted;
            merged.status = formatted;
          } else if ("dismissalText" in patch) {
            merged.status = (patch.dismissalText ?? "").trim() || "not out";
          }
          return merged;
        });
        return applyDerivedSectionsLocal(
          { ...inn, batting: nextBatting },
          {
            fow: autoSyncFow,
            powerplays: autoSyncPowerplays,
            partnerships: autoSyncPartnerships,
          }
        );
      })
    );
  }

  function getRosterOptionsForInnings(battingTeamCode: string): {
    battingOptions: MatchSquadMember[];
    fieldingOptions: MatchSquadMember[];
    substituteOptions: MatchSquadMember[];
  } {
    const cleanCode = battingTeamCode.trim().toUpperCase();
    const isTeamABatting =
      !selectedMatch ||
      cleanCode === selectedMatch.teamACode.trim().toUpperCase() ||
      cleanCode !== selectedMatch.teamBCode.trim().toUpperCase();

    const batPool = isTeamABatting ? teamASquad : teamBSquad;
    const batXiIds = new Set(isTeamABatting ? playingXIA : playingXIB);
    const bowlPool = isTeamABatting ? teamBSquad : teamASquad;
    const bowlXiIds = new Set(isTeamABatting ? playingXIB : playingXIA);

    const batXI = batPool.filter(
      (p) => batXiIds.has(p.id) || batXiIds.has(p.name) || p.isPlayingXI
    );
    const bowlXI = bowlPool.filter(
      (p) => bowlXiIds.has(p.id) || bowlXiIds.has(p.name) || p.isPlayingXI
    );
    const bowlXiSet = new Set(bowlXI.map((p) => p.name.trim().toLowerCase()));
    const substituteOptions = bowlPool.filter(
      (p) => !bowlXiSet.has(p.name.trim().toLowerCase())
    );

    return {
      battingOptions: batXI.length > 0 ? batXI : batPool,
      fieldingOptions: bowlXI.length > 0 ? bowlXI : bowlPool,
      substituteOptions,
    };
  }

  async function handleCreateSquadPlayer(side: "A" | "B") {
    if (!db || !selectedMatch) return;
    const draft = side === "A" ? createDraftA : createDraftB;
    const cleanName = draft.name.trim();
    if (!cleanName) {
      setNotice({
        kind: "error",
        text: "Enter a player name before adding to the squad.",
      });
      return;
    }

    const newMember: MatchSquadMember = {
      id: `sq-${side.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      role: draft.role || "Batter",
      ...(draft.jerseyNumber.trim()
        ? { jerseyNumber: draft.jerseyNumber.trim() }
        : {}),
      ...(draft.avatarUrl.trim() ? { avatarUrl: draft.avatarUrl.trim() } : {}),
      isCaptain: draft.isCaptain,
      isViceCaptain: draft.isViceCaptain,
      isWicketkeeper: draft.isWicketkeeper,
      isPlayingXI: false,
    };

    const nextA = side === "A" ? [...teamASquad, newMember] : teamASquad;
    const nextB = side === "B" ? [...teamBSquad, newMember] : teamBSquad;

    setCreatingPlayerSide(side);
    setNotice(null);
    try {
      if (side === "A") {
        setTeamASquad(nextA);
        setCreateDraftA(emptyCreatePlayerDraft());
      } else {
        setTeamBSquad(nextB);
        setCreateDraftB(emptyCreatePlayerDraft());
      }

      await saveMatchSquads(db, selectedMatch.id, {
        squadDeclared,
        teamASquadPool: nextA,
        teamBSquadPool: nextB,
        playingXIA,
        playingXIB,
        playingXICaptainA:
          side === "A" && newMember.isCaptain
            ? newMember.id
            : playingXICaptainA,
        playingXIKeeperA:
          side === "A" && newMember.isWicketkeeper
            ? newMember.id
            : playingXIKeeperA,
        playingXICaptainB:
          side === "B" && newMember.isCaptain
            ? newMember.id
            : playingXICaptainB,
        playingXIKeeperB:
          side === "B" && newMember.isWicketkeeper
            ? newMember.id
            : playingXIKeeperB,
        supportStaffA,
        supportStaffB,
      });

      setNotice({
        kind: "success",
        text: `Added ${cleanName} to ${side === "A" ? selectedMatch.teamACode : selectedMatch.teamBCode} squad pool and saved to Firestore.`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error ? err.message : "Failed to create squad player.",
      });
    } finally {
      setCreatingPlayerSide(null);
    }
  }

  function removeBatterRow(innIdx: number, batIdx: number) {
    setScoreInnings((prev) =>
      prev.map((inn, i) =>
        i === innIdx
          ? applyDerivedSectionsLocal(
              {
                ...inn,
                batting: inn.batting.filter((_, bi) => bi !== batIdx),
              },
              {
                fow: autoSyncFow,
                powerplays: autoSyncPowerplays,
                partnerships: autoSyncPartnerships,
              }
            )
          : inn
      )
    );
  }

  function addBowlerRow(innIdx: number) {
    const newRow: MatchBowlerLine = {
      id: `bowl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: "",
      overs: "0.0",
      maidens: 0,
      wicketMaidens: 0,
      runs: 0,
      wickets: 0,
      noBalls: 0,
      wides: 0,
    };
    setScoreInnings((prev) =>
      prev.map((inn, i) =>
        i === innIdx ? { ...inn, bowling: [...inn.bowling, newRow] } : inn
      )
    );
  }

  function updateBowlerRow(
    innIdx: number,
    bowlIdx: number,
    patch: Partial<MatchBowlerLine>
  ) {
    setScoreInnings((prev) =>
      prev.map((inn, i) =>
        i === innIdx
          ? {
              ...inn,
              bowling: inn.bowling.map((bw, bwi) =>
                bwi === bowlIdx ? { ...bw, ...patch } : bw
              ),
            }
          : inn
      )
    );
  }

  function removeBowlerRow(innIdx: number, bowlIdx: number) {
    setScoreInnings((prev) =>
      prev.map((inn, i) =>
        i === innIdx
          ? {
              ...inn,
              bowling: inn.bowling.filter((_, bwi) => bwi !== bowlIdx),
            }
          : inn
      )
    );
  }

  async function handleSaveScorecard(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !selectedMatch) return;
    setSavingScorecard(true);
    setNotice(null);
    try {
      const parsedMatchNum = Number.parseInt(scoreMatchNumber, 10);
      const parsedSeriesLen = Number.parseInt(scoreSeriesLength, 10);
      const motmPayload = scorePotm.trim()
        ? {
            name: scorePotm.trim(),
            teamCode: scoreMotmTeam.trim() || undefined,
            avatarUrl: scoreMotmAvatar.trim() || undefined,
            matchContribution: scoreMotmMatchContrib.trim() || undefined,
            seriesContribution: scoreMotmSeriesContrib.trim() || undefined,
          }
        : null;
      const potsPayload = scorePotsName.trim()
        ? {
            name: scorePotsName.trim(),
            teamCode: scorePotsTeam.trim() || undefined,
            avatarUrl: scorePotsAvatar.trim() || undefined,
            matchContribution: scorePotsMatchContrib.trim() || undefined,
            seriesContribution: scorePotsSeriesContrib.trim() || undefined,
          }
        : null;

      await saveMatchScorecardSnapshot(db, selectedMatch.id, {
        status: scoreStatus,
        liveNote: scoreLiveNote,
        resultSummary: scoreResult,
        tossSummary: scoreToss,
        playerOfTheMatch: scorePotm,
        manOfTheMatch: motmPayload,
        playerOfTheSeries: scorePotsName,
        manOfTheSeries: potsPayload,
        ...(Number.isFinite(parsedMatchNum) && parsedMatchNum > 0
          ? { matchNumber: parsedMatchNum }
          : {}),
        ...(Number.isFinite(parsedSeriesLen) && parsedSeriesLen > 0
          ? { seriesLength: parsedSeriesLen }
          : {}),
        isSeriesFinale:
          scoreForceFinale || isSeriesFinaleMatch(selectedMatch, matches),
        ballByBallNotes: scoreBallByBall,
        innings: scoreInnings,
        teamALogoUrl: selectedTeamALogoUrl,
        teamBLogoUrl: selectedTeamBLogoUrl,
        scoringMode,
        checkpoints,
        autoSyncDerived: {
          fow: autoSyncFow,
          powerplays: autoSyncPowerplays,
          partnerships: autoSyncPartnerships,
        },
      });
      setNotice({
        kind: "success",
        text: `Saved live scorecard snapshot for ${selectedMatch.teamACode} vs ${selectedMatch.teamBCode}!`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to save scorecard snapshot.",
      });
    } finally {
      setSavingScorecard(false);
    }
  }

  function parseBulkNames(raw: string, prefix: string): MatchSquadMember[] {
    return raw
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((name, idx) => ({
        id: `${prefix}-bulk-${Date.now()}-${idx}`,
        name,
        role: "Batter",
        isCaptain: false,
        isWicketkeeper: false,
        isPlayingXI: idx < 11,
      }));
  }

  function togglePlayingXIMember(side: "A" | "B", playerId: string) {
    if (side === "A") {
      const alreadyIn = playingXIA.includes(playerId);
      if (!alreadyIn && playingXIA.length >= 11) {
        setNotice({
          kind: "error",
          text: `${selectedMatch?.teamACode ?? "Team A"} Playing XI already has 11 starters. Remove a starter before adding another.`,
        });
        return;
      }
      setPlayingXIA((prev) =>
        alreadyIn ? prev.filter((id) => id !== playerId) : [...prev, playerId]
      );
      setTeamASquad((prev) =>
        prev.map((p) =>
          p.id === playerId ? { ...p, isPlayingXI: !alreadyIn } : p
        )
      );
    } else {
      const alreadyIn = playingXIB.includes(playerId);
      if (!alreadyIn && playingXIB.length >= 11) {
        setNotice({
          kind: "error",
          text: `${selectedMatch?.teamBCode ?? "Team B"} Playing XI already has 11 starters. Remove a starter before adding another.`,
        });
        return;
      }
      setPlayingXIB((prev) =>
        alreadyIn ? prev.filter((id) => id !== playerId) : [...prev, playerId]
      );
      setTeamBSquad((prev) =>
        prev.map((p) =>
          p.id === playerId ? { ...p, isPlayingXI: !alreadyIn } : p
        )
      );
    }
  }

  function applySquadTemplate(
    side: "A" | "B",
    template: MatchSquadMember[],
    mode: "ODI" | "T20I"
  ) {
    const cloned = template.map((p) => ({
      ...p,
      id: `${side.toLowerCase()}-${mode.toLowerCase()}-${p.id}-${Date.now()}`,
      isPlayingXI: false,
    }));
    const cap = cloned.find((p) => p.isCaptain)?.id ?? "";
    const wk = cloned.find((p) => p.isWicketkeeper)?.id ?? "";
    if (side === "A") {
      setTeamASquad(cloned);
      setPlayingXIA([]);
      setPlayingXICaptainA(cap);
      setPlayingXIKeeperA(wk);
    } else {
      setTeamBSquad(cloned);
      setPlayingXIB([]);
      setPlayingXICaptainB(cap);
      setPlayingXIKeeperB(wk);
    }
  }

  function applySquadPreservingXI(
    side: "A" | "B",
    template: MatchSquadMember[],
    label: string
  ) {
    const existingPool = side === "A" ? teamASquad : teamBSquad;
    const existingXI = side === "A" ? playingXIA : playingXIB;
    const existingPhotoByName = new Map<string, string>();
    for (const p of existingPool) {
      if (p.avatarUrl?.trim()) {
        existingPhotoByName.set(p.name.trim().toLowerCase(), p.avatarUrl.trim());
      }
    }
    const existingXINames = new Set(
      existingXI.map((entry) => {
        const matched = existingPool.find((p) => p.id === entry);
        return (matched?.name ?? entry).trim().toLowerCase();
      })
    );
    const cloned = template.map((p) => {
      const normName = p.name.trim().toLowerCase();
      const preservedPhoto = existingPhotoByName.get(normName) ?? p.avatarUrl;
      const inExistingXI =
        existingXI.includes(p.id) ||
        existingXI.includes(p.name) ||
        existingXINames.has(normName);
      return {
        ...p,
        ...(preservedPhoto ? { avatarUrl: preservedPhoto } : {}),
        isPlayingXI: inExistingXI,
      };
    });
    if (side === "A") {
      setTeamASquad(cloned);
      // Preserve existing playingXIA selections without clearing them
    } else {
      setTeamBSquad(cloned);
      // Preserve existing playingXIB selections without clearing them
    }
    setSquadDeclared(true);
    setNotice({
      kind: "success",
      text: `Loaded ${label} (${cloned.length} players). Existing Playing XI selections (${existingXI.length}/11) were preserved — click "Save Live" to persist.`,
    });
  }

  async function handleForceApplyPresetToFirestore(
    side: "A" | "B",
    template: MatchSquadMember[],
    presetLabel: string
  ) {
    if (!db || !selectedMatch) return;
    setSavingSquads(true);
    setNotice(null);
    try {
      const savedPool = await forceRefreshMatchSquadPreset(
        db,
        selectedMatch.id,
        {
          side,
          presetSquad: template,
        }
      );
      const capId = savedPool.find((m) => m.isCaptain)?.id ?? "";
      const wkId = savedPool.find((m) => m.isWicketkeeper)?.id ?? "";
      if (side === "A") {
        setTeamASquad(savedPool);
        setPlayingXIA([]);
        setPlayingXICaptainA(capId);
        setPlayingXIKeeperA(wkId);
      } else {
        setTeamBSquad(savedPool);
        setPlayingXIB([]);
        setPlayingXICaptainB(capId);
        setPlayingXIKeeperB(wkId);
      }
      setSquadDeclared(true);
      setNotice({
        kind: "success",
        text: `Force-applied ${presetLabel} (${savedPool.length} players) to ${side === "A" ? selectedMatch.teamACode : selectedMatch.teamBCode} while keeping existing scorecard snapshots intact.`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to force-apply squad preset.",
      });
    } finally {
      setSavingSquads(false);
    }
  }

  async function handleSaveSquads(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !selectedMatch) return;
    setSavingSquads(true);
    setNotice(null);
    try {
      await saveMatchSquads(db, selectedMatch.id, {
        squadDeclared,
        teamASquadPool: teamASquad,
        teamBSquadPool: teamBSquad,
        playingXIA,
        playingXIB,
        playingXICaptainA,
        playingXIKeeperA,
        playingXICaptainB,
        playingXIKeeperB,
        supportStaffA,
        supportStaffB,
      });
      setNotice({
        kind: "success",
        text: `Saved squads (${squadDeclared ? "Declared" : "Hidden / TBA"}) for ${selectedMatch.teamACode} vs ${selectedMatch.teamBCode}.`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to save squads.",
      });
    } finally {
      setSavingSquads(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Matches Desk Header */}
      <div className="flex flex-col gap-3 rounded-2xl border border-emerald-500/30 bg-slate-900/70 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.45)] backdrop-blur-md sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-black text-white">
              Live &amp; Upcoming Matches Desk
            </h1>
            <p className="text-xs text-slate-400">
              Manage India &amp; international fixtures, manual scorecards, and
              Playing XI squads ({matches.length} total)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSyncOfficialSchedules}
            disabled={syncingSchedules}
            className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-3.5 py-2 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${syncingSchedules ? "animate-spin" : ""}`}
            />
            <span>
              {syncingSchedules
                ? "Syncing Schedules..."
                : "Seed / Sync Official Schedules"}
            </span>
          </button>

          {!confirmForceReseedSl ? (
            <button
              type="button"
              onClick={() => setConfirmForceReseedSl(true)}
              disabled={reSeedingSl}
              className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Force Re-Seed SL 2026 Scorecards &amp; Squads</span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-950/30 px-2.5 py-1.5 text-[11px] font-semibold text-rose-200">
                <input
                  type="checkbox"
                  checked={forceOverwriteCompletedSl}
                  onChange={(e) =>
                    setForceOverwriteCompletedSl(e.target.checked)
                  }
                  className="h-3.5 w-3.5 accent-rose-500"
                />
                Overwrite completed/locked
              </label>
              <button
                type="button"
                onClick={() => void handleForceReseedSl2026()}
                disabled={reSeedingSl}
                className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-black text-white hover:bg-rose-400 disabled:opacity-50"
              >
                {reSeedingSl
                  ? "Re-Seeding..."
                  : "Confirm Overwrite SL 2026"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmForceReseedSl(false);
                  setForceOverwriteCompletedSl(false);
                }}
                className="inline-flex min-h-[40px] cursor-pointer items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
            </div>
          )}

          <Link
            href="/matches"
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3.5 py-2 text-xs font-bold text-sky-200 transition hover:bg-sky-500/25"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>View Public Matches</span>
          </Link>
        </div>
      </div>

      {notice && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
            notice.kind === "success"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
              : "border-rose-500/40 bg-rose-500/10 text-rose-200"
          }`}
        >
          {notice.kind === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Guided Sequential Workflow Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            {
              id: "fixtures",
              label: `0. Fixtures & Series (${matches.length})`,
              icon: Calendar,
            },
            { id: "squads", label: "1. Squads", icon: Users },
            { id: "playing_xi", label: "2. Playing XI", icon: ListChecks },
            {
              id: "scorecard",
              label: "3. Scorecard & Live Desk",
              icon: ClipboardList,
            },
            {
              id: "checkpoints",
              label: "4. Over Checkpoints (10 / 15 / 20 / 30 Ov)",
              icon: Clock,
            },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id !== "fixtures" && selectedMatch) {
                  loadMatchIntoEditors(selectedMatch);
                }
                setTab(item.id);
              }}
              className={`inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition sm:min-h-0 ${
                active
                  ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                  : "border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-700 hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: FIXTURES */}
      {tab === "fixtures" && (
        <div className="space-y-5">
          {/* Batch Series Builder Toggle + Panel */}
          <div className="rounded-2xl border border-sky-500/30 bg-slate-900/75 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-sky-400" />
                <div>
                  <h2 className="text-sm font-bold text-white">
                    Create New Series (Batch Fixtures)
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Generate an entire multi-match bilateral series in one click
                    with optional series replacement.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowBatchSeries((prev) => !prev);
                  setConfirmBatchReplace(false);
                }}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/15 px-3 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/25"
              >
                <Plus className="h-3.5 w-3.5" />
                {showBatchSeries ? "Close Batch Builder" : "Open Batch Builder"}
              </button>
            </div>

            {showBatchSeries && (
              <form
                onSubmit={handleCreateBatchSeries}
                className="mt-4 space-y-3 border-t border-slate-800 pt-4"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-semibold text-slate-400">
                      Series Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={batchSeriesName}
                      onChange={(e) => setBatchSeriesName(e.target.value)}
                      placeholder="e.g. India in England 2027"
                      className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400">
                      Format
                    </label>
                    <select
                      value={batchFormat}
                      onChange={(e) =>
                        setBatchFormat(e.target.value as CricketFormat)
                      }
                      className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
                    >
                      {FORMATS.map((fmt) => (
                        <option key={fmt} value={fmt}>
                          {fmt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400">
                      Category
                    </label>
                    <select
                      value={batchGender}
                      onChange={(e) =>
                        setBatchGender(e.target.value as CricketGender)
                      }
                      className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
                    >
                      <option value="MEN">Men&apos;s</option>
                      <option value="WOMEN">Women&apos;s</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-400">
                      Team A Code *
                    </label>
                    <input
                      type="text"
                      required
                      value={batchTeamACode}
                      onChange={(e) =>
                        setBatchTeamACode(e.target.value.toUpperCase())
                      }
                      className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold uppercase text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400">
                      Team A Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={batchTeamAName}
                      onChange={(e) => setBatchTeamAName(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400">
                      Team B Code *
                    </label>
                    <input
                      type="text"
                      required
                      value={batchTeamBCode}
                      onChange={(e) =>
                        setBatchTeamBCode(e.target.value.toUpperCase())
                      }
                      className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold uppercase text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400">
                      Team B Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={batchTeamBName}
                      onChange={(e) => setBatchTeamBName(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <DropzoneImageInput
                      label={`Team A Logo (${batchTeamACode || "Team A"})`}
                      value={batchTeamALogoUrl}
                      onChange={setBatchTeamALogoUrl}
                      fit="contain"
                      compact
                      placeholder="Drop Team A logo or paste URL..."
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <DropzoneImageInput
                      label={`Team B Logo (${batchTeamBCode || "Team B"})`}
                      value={batchTeamBLogoUrl}
                      onChange={setBatchTeamBLogoUrl}
                      fit="contain"
                      compact
                      placeholder="Drop Team B logo or paste URL..."
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-semibold text-slate-400">
                      Match 1 Start Date &amp; Time (IST) *
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={batchStartTime}
                      onChange={(e) => setBatchStartTime(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400">
                      Match Count
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={batchMatchCount}
                      onChange={(e) =>
                        setBatchMatchCount(
                          Math.max(1, Math.min(10, Number(e.target.value) || 1))
                        )
                      }
                      className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400">
                      Days Between Matches
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={batchIntervalDays}
                      onChange={(e) =>
                        setBatchIntervalDays(
                          Math.max(1, Number(e.target.value) || 2)
                        )
                      }
                      className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <label className="text-[11px] font-semibold text-slate-400">
                      Venues (one per line; missing lines default to &ldquo;TBA&rdquo;)
                    </label>
                    <textarea
                      rows={3}
                      value={batchVenuesText}
                      onChange={(e) => setBatchVenuesText(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-sky-200">
                      <input
                        type="checkbox"
                        checked={batchIsIndia}
                        onChange={(e) => setBatchIsIndia(e.target.checked)}
                        className="h-4 w-4 accent-sky-500"
                      />
                      Pin as India Series
                    </label>

                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-amber-200">
                      <input
                        type="checkbox"
                        checked={batchReplaceExisting}
                        onChange={(e) => {
                          setBatchReplaceExisting(e.target.checked);
                          setConfirmBatchReplace(false);
                        }}
                        className="h-4 w-4 accent-amber-500"
                      />
                      Replace existing fixtures in this series
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={savingBatchSeries}
                    className={`inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-black transition disabled:opacity-50 ${
                      confirmBatchReplace
                        ? "bg-rose-500 text-white hover:bg-rose-400"
                        : "bg-sky-500 text-slate-950 hover:bg-sky-400"
                    }`}
                  >
                    <Layers className="h-4 w-4" />
                    {savingBatchSeries
                      ? "Creating Series..."
                      : confirmBatchReplace
                        ? "Confirm Replace & Create Series"
                        : `Create ${batchMatchCount} Series Fixtures`}
                  </button>
                </div>
              </form>
            )}
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form
            onSubmit={handleSaveFixture}
            className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 lg:col-span-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-white">
                {fixtureForm.id ? "Edit Fixture" : "Add Cricket Fixture"}
              </h2>
              {fixtureForm.id && (
                <button
                  type="button"
                  onClick={() => setFixtureForm(emptyFixtureForm())}
                  className="text-xs font-semibold text-slate-400 hover:text-white"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400">
                  Series Name *
                </label>
                <input
                  type="text"
                  required
                  value={fixtureForm.seriesName}
                  onChange={(e) =>
                    setFixtureForm((f) => ({
                      ...f,
                      seriesName: e.target.value,
                    }))
                  }
                  placeholder="e.g. Border-Gavaskar Trophy 2027"
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400">
                  Match Title *
                </label>
                <input
                  type="text"
                  required
                  value={fixtureForm.matchTitle}
                  onChange={(e) =>
                    setFixtureForm((f) => ({
                      ...f,
                      matchTitle: e.target.value,
                    }))
                  }
                  placeholder="e.g. 1st T20I"
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400">
                  Format
                </label>
                <select
                  value={fixtureForm.format}
                  onChange={(e) =>
                    setFixtureForm((f) => ({
                      ...f,
                      format: e.target.value as CricketFormat,
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                >
                  {FORMATS.map((fmt) => (
                    <option key={fmt} value={fmt}>
                      {fmt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400">
                  Category
                </label>
                <select
                  value={fixtureForm.gender}
                  onChange={(e) =>
                    setFixtureForm((f) => ({
                      ...f,
                      gender: e.target.value as CricketGender,
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                >
                  <option value="MEN">Men&apos;s</option>
                  <option value="WOMEN">Women&apos;s</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400">
                  Team A Code *
                </label>
                <input
                  type="text"
                  required
                  value={fixtureForm.teamACode}
                  onChange={(e) => {
                    const code = e.target.value.toUpperCase();
                    setFixtureForm((f) => ({
                      ...f,
                      teamACode: code,
                      isIndiaMatch:
                        f.isIndiaMatch ||
                        code === "IND" ||
                        f.teamBCode === "IND",
                    }));
                  }}
                  placeholder="IND"
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold uppercase text-white focus:border-emerald-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400">
                  Team A Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={fixtureForm.teamAName}
                  onChange={(e) =>
                    setFixtureForm((f) => ({ ...f, teamAName: e.target.value }))
                  }
                  placeholder="India"
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400">
                  Team B Code *
                </label>
                <input
                  type="text"
                  required
                  value={fixtureForm.teamBCode}
                  onChange={(e) => {
                    const code = e.target.value.toUpperCase();
                    setFixtureForm((f) => ({
                      ...f,
                      teamBCode: code,
                      isIndiaMatch:
                        f.isIndiaMatch ||
                        code === "IND" ||
                        f.teamACode === "IND",
                    }));
                  }}
                  placeholder="AUS"
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold uppercase text-white focus:border-emerald-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400">
                  Team B Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={fixtureForm.teamBName}
                  onChange={(e) =>
                    setFixtureForm((f) => ({ ...f, teamBName: e.target.value }))
                  }
                  placeholder="Australia"
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <DropzoneImageInput
                  label={`Team A Logo (${fixtureForm.teamACode || "Team A"})`}
                  value={fixtureForm.teamALogoUrl}
                  onChange={(val) =>
                    setFixtureForm((f) => ({ ...f, teamALogoUrl: val }))
                  }
                  fit="contain"
                  placeholder="Drop Team A logo or paste URL..."
                />
              </div>

              <div className="sm:col-span-2">
                <DropzoneImageInput
                  label={`Team B Logo (${fixtureForm.teamBCode || "Team B"})`}
                  value={fixtureForm.teamBLogoUrl}
                  onChange={(val) =>
                    setFixtureForm((f) => ({ ...f, teamBLogoUrl: val }))
                  }
                  fit="contain"
                  placeholder="Drop Team B logo or paste URL..."
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-400">
                  Venue
                </label>
                <input
                  type="text"
                  value={fixtureForm.venue}
                  onChange={(e) =>
                    setFixtureForm((f) => ({ ...f, venue: e.target.value }))
                  }
                  placeholder="Stadium, City"
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400">
                  Date &amp; Time (IST) *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={fixtureForm.startTimeInput}
                  onChange={(e) =>
                    setFixtureForm((f) => ({
                      ...f,
                      startTimeInput: e.target.value,
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400">
                  Status
                </label>
                <select
                  value={fixtureForm.status}
                  onChange={(e) =>
                    setFixtureForm((f) => ({
                      ...f,
                      status: e.target.value as CricketMatchStatus,
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                >
                  {STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400">
                  Category
                </label>
                <select
                  value={fixtureForm.gender}
                  onChange={(e) =>
                    setFixtureForm((f) => ({
                      ...f,
                      gender: e.target.value as CricketGender,
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                >
                  <option value="MEN">Men&apos;s</option>
                  <option value="WOMEN">Women&apos;s</option>
                </select>
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-sky-200">
              <input
                type="checkbox"
                checked={fixtureForm.isIndiaMatch}
                onChange={(e) =>
                  setFixtureForm((f) => ({
                    ...f,
                    isIndiaMatch: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-slate-700 bg-slate-950 accent-sky-500"
              />
              <Flag className="h-3.5 w-3.5 text-amber-300" />
              Pin as India Fixture (Top of Upcoming)
            </label>

            <button
              type="submit"
              disabled={savingFixture}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-black text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {savingFixture
                ? "Saving..."
                : fixtureForm.id
                  ? "Update Fixture"
                  : "Create Fixture"}
            </button>
          </form>

          {/* Fixtures List */}
          <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 lg:col-span-7">
            <h2 className="text-base font-bold text-white">
              Scheduled &amp; Live Fixtures ({matches.length})
            </h2>

            {matches.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-800 py-10 text-center text-xs text-slate-500">
                No fixtures added yet. Use the form to create India or
                international matches.
              </p>
            ) : (
              <div className="space-y-2.5">
                {matches.map((m) => {
                  const isInd = isIndiaCricketMatch(m);
                  const confirming = confirmDeleteId === m.id;
                  return (
                    <div
                      key={m.id}
                      className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-black uppercase ${
                              m.status === "LIVE"
                                ? "border-rose-400/60 bg-rose-500/20 text-rose-200"
                                : m.status === "COMPLETED"
                                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                                  : "border-amber-500/40 bg-amber-500/15 text-amber-200"
                            }`}
                          >
                            {m.status}
                          </span>
                          <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                            {m.format}
                          </span>
                          {isInd && (
                            <span className="rounded border border-sky-400/50 bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-black text-sky-200">
                              INDIA PINNED
                            </span>
                          )}
                          {isMatchHidden(m) && (
                            <span className="rounded border border-slate-500/60 bg-slate-800 px-1.5 py-0.5 text-[10px] font-black uppercase text-slate-300">
                              Hidden
                            </span>
                          )}
                        </div>

                        <div className="mt-1 text-sm font-extrabold text-white">
                          {m.teamAName} ({m.teamACode}) vs {m.teamBName} (
                          {m.teamBCode})
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {m.seriesName} • {m.matchTitle} • {m.startTimeDisplayIst}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {m.venue}
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            if (!db) return;
                            const nextHidden = !isMatchHidden(m);
                            try {
                              await setMatchVisibility(db, m.id, nextHidden);
                              setNotice({
                                kind: "success",
                                text: `${nextHidden ? "Hidden" : "Restored"} ${m.seriesName} • ${m.matchTitle} from public views.`,
                              });
                            } catch (err) {
                              setNotice({
                                kind: "error",
                                text:
                                  err instanceof Error
                                    ? err.message
                                    : "Failed to toggle match visibility.",
                              });
                            }
                          }}
                          className={`min-h-[38px] rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                            isMatchHidden(m)
                              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                              : "border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-400/50 hover:text-amber-200"
                          }`}
                        >
                          {isMatchHidden(m) ? "Unhide" : "Hide"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            loadMatchIntoEditors(m);
                            setTab("squads");
                          }}
                          className="min-h-[38px] rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-500/25"
                        >
                          1. Squads
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            loadMatchIntoEditors(m);
                            setTab("playing_xi");
                          }}
                          className="min-h-[38px] rounded-lg border border-purple-500/40 bg-purple-500/15 px-2.5 py-1 text-[11px] font-bold text-purple-200 hover:bg-purple-500/25"
                        >
                          2. XI
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            loadMatchIntoEditors(m);
                            setTab("scorecard");
                          }}
                          className="min-h-[38px] rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                        >
                          3. Scorecard
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            loadMatchIntoEditors(m);
                            setTab("checkpoints");
                          }}
                          className="min-h-[38px] rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25"
                        >
                          4. Overs
                        </button>
                        <button
                          type="button"
                          aria-label={`Edit ${m.matchTitle}`}
                          onClick={() =>
                            setFixtureForm({
                              id: m.id,
                              seriesName: m.seriesName,
                              matchTitle: m.matchTitle,
                              format: m.format,
                              gender: m.gender ?? "MEN",
                              teamACode: m.teamACode,
                              teamAName: m.teamAName,
                              teamALogoUrl: m.teamALogoUrl ?? "",
                              teamBCode: m.teamBCode,
                              teamBName: m.teamBName,
                              teamBLogoUrl: m.teamBLogoUrl ?? "",
                              venue: m.venue,
                              startTimeInput: toIstDatetimeLocalValue(
                                m.startTimeIso
                              ),
                              status: m.status,
                              isIndiaMatch: Boolean(m.isIndiaMatch),
                              tossSummary: m.tossSummary ?? "",
                              liveNote: m.liveNote ?? "",
                              resultSummary: m.resultSummary ?? "",
                            })
                          }
                          className="min-h-[38px] rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 hover:text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        {!confirming ? (
                          <button
                            type="button"
                            aria-label={`Delete ${m.matchTitle}`}
                            onClick={() => setConfirmDeleteId(m.id)}
                            className="min-h-[38px] rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-400 hover:border-rose-500/50 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteFixture(m.id)}
                              className="min-h-[38px] rounded-lg bg-rose-500 px-2.5 py-1 text-[11px] font-black text-white"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[38px] rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        </div>
      )}

      {/* TAB 2: MANUAL SCORECARD SNAPSHOT EDITOR */}
      {tab === "scorecard" && (
        <div className="space-y-4">
          {matches.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/60 p-8 text-center text-xs text-slate-400">
              Add a fixture first in <strong>1. Fixtures</strong> before
              updating scorecards.
            </div>
          ) : (
            <form onSubmit={handleSaveScorecard} className="space-y-5">
              {/* Compact Match Status & Mode Header + 3-Step Workspace Bar */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-4 space-y-3">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="text-[11px] font-semibold text-slate-400">
                        Selected Match
                      </label>
                      {selectedMatch && (
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-black uppercase ${
                            scoreStatus === "LIVE"
                              ? "border-rose-400/60 bg-rose-500/20 text-rose-200"
                              : scoreStatus === "COMPLETED"
                                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                                : "border-amber-500/40 bg-amber-500/15 text-amber-200"
                          }`}
                        >
                          {scoreStatus}
                        </span>
                      )}
                      {scoreToss && (
                        <span className="truncate text-[11px] text-slate-400">
                          • {scoreToss}
                        </span>
                      )}
                    </div>
                    <select
                      value={selectedMatch?.id ?? ""}
                      onChange={(e) => {
                        const found = matches.find(
                          (m) => m.id === e.target.value
                        );
                        if (found) loadMatchIntoEditors(found);
                      }}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold text-white focus:border-emerald-400 focus:outline-none"
                    >
                      {matches.map((m) => (
                        <option key={m.id} value={m.id}>
                          [{m.status}] {m.teamACode} vs {m.teamBCode} —{" "}
                          {m.seriesName} ({m.matchTitle})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Match Status"
                      value={scoreStatus}
                      onChange={(e) =>
                        setScoreStatus(e.target.value as CricketMatchStatus)
                      }
                      className="min-h-[38px] rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs font-bold text-white focus:border-emerald-400 focus:outline-none"
                    >
                      {STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>

                    <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950 p-1">
                      <button
                        type="button"
                        onClick={() => {
                          setScoringMode("ball_by_ball");
                          setLiveStrip((ls) => ({
                            ...ls,
                            scoringMode: "ball_by_ball",
                          }));
                        }}
                        className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-black transition ${
                          scoringMode === "ball_by_ball"
                            ? "bg-emerald-500 text-slate-950 shadow"
                            : "text-slate-400 hover:text-white"
                        }`}
                      >
                        Ball-by-Ball
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setScoringMode("checkpoints");
                          setLiveStrip((ls) => ({
                            ...ls,
                            scoringMode: "checkpoints",
                          }));
                        }}
                        className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-black transition ${
                          scoringMode === "checkpoints"
                            ? "bg-amber-400 text-slate-950 shadow"
                            : "text-slate-400 hover:text-white"
                        }`}
                      >
                        Checkpoints
                      </button>
                    </div>

                    {selectedMatch && (
                      <>
                        <button
                          type="button"
                          disabled={syncingFeed}
                          onClick={() => void handleSyncExternalCommentary()}
                          title="Sync external commentary feed into user Wallet"
                          className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-400/50 bg-indigo-500/20 px-3 py-1.5 text-xs font-black text-indigo-100 hover:bg-indigo-500/30 disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${syncingFeed ? "animate-spin" : ""}`}
                          />
                          {syncingFeed ? "Syncing..." : "Sync Feed"}
                        </button>
                        <button
                          type="button"
                          disabled={savingLiveCenter}
                          onClick={() => void handleSaveLiveCenter()}
                          className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-1.5 text-xs font-black text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                        >
                          <Save className="h-3.5 w-3.5" />
                          {savingLiveCenter ? "Saving..." : "Save Live"}
                        </button>
                        <button
                          type="submit"
                          disabled={savingScorecard}
                          className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                        >
                          <Save className="h-3.5 w-3.5" />
                          {savingScorecard ? "Saving..." : "Save Snapshot"}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* 3-Step Sub-Tabs */}
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3">
                  {(
                    [
                      {
                        id: "match_xi" as const,
                        label: "1. Match & XI",
                      },
                      {
                        id: "live_scoring" as const,
                        label: "2. Live Scoring",
                      },
                      {
                        id: "more" as const,
                        label: `3. More (Scorecard & Meta • ${scoreInnings.length} Inn)`,
                      },
                    ] as const
                  ).map((step) => {
                    const active = deskSubTab === step.id;
                    return (
                      <button
                        key={step.id}
                        type="button"
                        onClick={() => setDeskSubTab(step.id)}
                        className={`min-h-[36px] cursor-pointer rounded-xl border px-3.5 py-1.5 text-xs font-extrabold transition ${
                          active
                            ? "border-amber-400 bg-amber-500/20 text-amber-200"
                            : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-white"
                        }`}
                      >
                        {step.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* STEP 1: MATCH & XI (Logos, Toss, Result/POTM, Squad & XI Diff) */}
              {deskSubTab === "match_xi" && selectedMatch && (
                <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/75 p-4 sm:p-5">
                  <div className="space-y-3 rounded-xl border border-amber-500/25 bg-slate-950/65 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-black text-amber-200">
                          Team Branding &amp; Logos
                        </div>
                        <p className="text-[11px] text-slate-400">
                          Upload, drag-and-drop, or paste logo URLs for{" "}
                          {selectedMatch.teamACode} and{" "}
                          {selectedMatch.teamBCode}.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={savingBrandingLogos}
                        onClick={() => void handleSaveBrandingLogos()}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/20 px-3 py-1.5 text-xs font-black text-amber-200 hover:bg-amber-500/30 disabled:opacity-50"
                      >
                        <Save className="h-3.5 w-3.5" />
                        {savingBrandingLogos ? "Saving Logos..." : "Save Team Logos"}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <DropzoneImageInput
                        label={`Team A Logo (${selectedMatch.teamACode})`}
                        value={selectedTeamALogoUrl}
                        onChange={setSelectedTeamALogoUrl}
                        fit="contain"
                        placeholder="Drop Team A logo or paste URL..."
                      />
                      <DropzoneImageInput
                        label={`Team B Logo (${selectedMatch.teamBCode})`}
                        value={selectedTeamBLogoUrl}
                        onChange={setSelectedTeamBLogoUrl}
                        fit="contain"
                        placeholder="Drop Team B logo or paste URL..."
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-400">
                        Live Snapshot Note (shown on match card &amp; header)
                      </label>
                      <input
                        type="text"
                        value={scoreLiveNote}
                        onChange={(e) => setScoreLiveNote(e.target.value)}
                        placeholder="e.g. After 20 overs — 1st Innings"
                        className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                      />
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {LIVE_NOTE_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setScoreLiveNote(preset)}
                            className="rounded border border-slate-800 bg-slate-950 px-2 py-0.5 text-[10px] text-slate-400 hover:border-slate-600 hover:text-white"
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div>
                        <label className="text-[11px] font-semibold text-slate-400">
                          Toss Controls (Winner &amp; Decision)
                        </label>
                        <div className="mt-1 space-y-2 rounded-xl border border-slate-800 bg-slate-950/80 p-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-bold uppercase text-slate-400">
                              Winner:
                            </span>
                            {(
                              [
                                {
                                  side: "A" as const,
                                  label: selectedMatch.teamACode,
                                },
                                {
                                  side: "B" as const,
                                  label: selectedMatch.teamBCode,
                                },
                              ] as const
                            ).map((t) => (
                              <button
                                key={t.side}
                                type="button"
                                onClick={() =>
                                  handleSelectToss(t.side, tossDecision)
                                }
                                className={`rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
                                  tossWinnerSide === t.side
                                    ? "border-sky-400 bg-sky-500/20 text-sky-200"
                                    : "border-slate-700 bg-slate-900 text-slate-400"
                                }`}
                              >
                                {t.label}
                              </button>
                            ))}

                            <span className="ml-1 text-[10px] font-bold uppercase text-slate-400">
                              Elected:
                            </span>
                            {(["BAT", "BOWL"] as const).map((dec) => (
                              <button
                                key={dec}
                                type="button"
                                onClick={() =>
                                  handleSelectToss(tossWinnerSide, dec)
                                }
                                className={`rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
                                  tossDecision === dec
                                    ? "border-amber-400 bg-amber-500/20 text-amber-200"
                                    : "border-slate-700 bg-slate-900 text-slate-400"
                                }`}
                              >
                                {dec === "BAT" ? "Bat" : "Bowl"}
                              </button>
                            ))}

                            <button
                              type="button"
                              onClick={handleAlignInningsWithToss}
                              className="ml-auto rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                            >
                              Align Innings Order
                            </button>
                          </div>

                          <input
                            type="text"
                            value={scoreToss}
                            onChange={(e) => setScoreToss(e.target.value)}
                            placeholder="e.g. India won the toss and elected to bat"
                            className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-400">
                          Result Summary (when COMPLETED)
                        </label>
                        <input
                          type="text"
                          value={scoreResult}
                          onChange={(e) => setScoreResult(e.target.value)}
                          placeholder="e.g. India won by 24 runs"
                          className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-950/15 px-3.5 py-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2 text-amber-200">
                      <Award className="h-4 w-4 text-amber-300" />
                      <span className="font-bold">
                        Awards (MoM / MoS) moved to Tab 3 for quick access.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDeskSubTab("more")}
                      className="cursor-pointer rounded-lg border border-amber-400/50 bg-amber-500/20 px-2.5 py-1 text-[11px] font-black text-amber-100 hover:bg-amber-500/30"
                    >
                      Open Awards (MoM / MoS) →
                    </button>
                  </div>

                  {/* Playing XI Status & Series Diff Arrows Summary */}
                  {(() => {
                    const diff = computePlayingXIChanges(
                      selectedMatch,
                      previousMatchInSeries
                    );
                    return (
                      <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-black text-sky-200">
                            Playing XI &amp; Series Changes
                            {previousMatchInSeries
                              ? ` (vs ${previousMatchInSeries.matchTitle})`
                              : ""}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => setTab("squads")}
                              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-sky-400"
                            >
                              Edit Squads ({teamASquad.length}/
                              {teamBSquad.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => setTab("playing_xi")}
                              className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                            >
                              Edit Playing XI ({playingXIA.length}/11 •{" "}
                              {playingXIB.length}/11)
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 gap-2 text-[11px] sm:grid-cols-2">
                          <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                            <div className="font-bold text-sky-300">
                              {selectedMatch.teamACode}: {playingXIA.length} / 11
                            </div>
                            {previousMatchInSeries && (
                              <div className="mt-1 space-y-0.5 text-slate-300">
                                {diff.inA.length > 0 && (
                                  <div className="text-emerald-300">
                                    ▲ IN: {diff.inA.join(", ")}
                                  </div>
                                )}
                                {diff.outA.length > 0 && (
                                  <div className="text-rose-300">
                                    ▼ OUT: {diff.outA.join(", ")}
                                  </div>
                                )}
                                {diff.inA.length === 0 && diff.outA.length === 0 && (
                                  <div className="text-slate-500">
                                    Unchanged XI from {previousMatchInSeries.matchTitle}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                          <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                            <div className="font-bold text-amber-300">
                              {selectedMatch.teamBCode}: {playingXIB.length} / 11
                            </div>
                            {previousMatchInSeries && (
                              <div className="mt-1 space-y-0.5 text-slate-300">
                                {diff.inB.length > 0 && (
                                  <div className="text-emerald-300">
                                    ▲ IN: {diff.inB.join(", ")}
                                  </div>
                                )}
                                {diff.outB.length > 0 && (
                                  <div className="text-rose-300">
                                    ▼ OUT: {diff.outB.join(", ")}
                                  </div>
                                )}
                                {diff.inB.length === 0 && diff.outB.length === 0 && (
                                  <div className="text-slate-500">
                                    Unchanged XI from {previousMatchInSeries.matchTitle}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* STEP 2: LIVE SCORING (Active Mode + Expandable Drawers) */}
              {deskSubTab === "live_scoring" && selectedMatch && (
                <div className="space-y-4 rounded-2xl border border-sky-500/30 bg-slate-900/75 p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div>
                      <h3 className="text-sm font-black text-sky-200">
                        {scoringMode === "ball_by_ball"
                          ? "Ball-by-Ball Live Console"
                          : "Over Checkpoints Console (10 / 15 / 20 / 30 Ov)"}
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        {scoringMode === "ball_by_ball"
                          ? "Record balls, compound extras, and wickets live. Use the drawers below for DRS or Catch Drops."
                          : "Log milestone overs non-destructively while preserving full batter/bowler rows."}
                      </p>
                    </div>
                  </div>

                  {scoringMode === "ball_by_ball" ? (
                    <>
                      {/* Active Innings Selector & Live Mini Scoreboard */}
                      {(() => {
                        const safeIdx = Math.min(
                          Math.max(0, liveInningsIndex),
                          Math.max(0, scoreInnings.length - 1)
                        );
                        const activeInn = scoreInnings[safeIdx];
                        const activeInnCode =
                          activeInn?.battingTeamCode || selectedMatch.teamACode;
                        const {
                          battingOptions,
                          fieldingOptions,
                          substituteOptions,
                        } = getRosterOptionsForInnings(activeInnCode);
                        const allNamesBat = battingOptions.map((p) => p.name);
                        const allNamesBowl = fieldingOptions.map((p) => p.name);
                        const subPoolNames = substituteOptions.map(
                          (p) => p.name
                        );
                        const subSetLower = new Set([
                          ...subPoolNames.map((n) => n.toLowerCase()),
                          ...activeSubstituteFielders.map((n) =>
                            n.toLowerCase()
                          ),
                        ]);

                        const strikerLine = activeInn?.batting.find(
                          (b) =>
                            b.name.toLowerCase() ===
                            (liveStrip.strikerName ?? "").trim().toLowerCase()
                        );
                        const nonStrikerLine = activeInn?.batting.find(
                          (b) =>
                            b.name.toLowerCase() ===
                            (liveStrip.nonStrikerName ?? "").trim().toLowerCase()
                        );
                        const bowlerLine = activeInn?.bowling.find(
                          (bw) =>
                            bw.name.toLowerCase() ===
                            (liveStrip.bowlerName ?? "").trim().toLowerCase()
                        );

                        const outNames = new Set(
                          (activeInn?.batting ?? [])
                            .filter(
                              (b) =>
                                b.dismissalType && b.dismissalType !== "not_out"
                            )
                            .map((b) => b.name.toLowerCase())
                        );
                        const incomingCandidates = allNamesBat.filter(
                          (n) =>
                            !outNames.has(n.toLowerCase()) &&
                            n.toLowerCase() !==
                              (liveStrip.strikerName ?? "").trim().toLowerCase() &&
                            n.toLowerCase() !==
                              (liveStrip.nonStrikerName ?? "").trim().toLowerCase()
                        );

                        const maxInningsOvers = getMaxInningsOvers(
                          selectedMatch.format,
                          selectedMatch.oversPerInnings
                        );
                        const maxInningsBalls =
                          maxInningsOvers > 0 ? maxInningsOvers * 6 : 0;
                        const activeInnBalls = activeInn
                          ? oversStringToTotalBalls(activeInn.overs)
                          : 0;
                        const activeChaseTarget =
                          safeIdx === 1
                            ? liveStrip.targetRuns && liveStrip.targetRuns > 0
                              ? liveStrip.targetRuns
                              : scoreInnings[0]
                                ? scoreInnings[0].runs + 1
                                : 0
                            : 0;
                        const isScoringLocked =
                          !allowCompletedOverride &&
                          (scoreStatus === "COMPLETED" ||
                            Boolean(
                              activeInn &&
                                (activeInn.wickets >= 10 ||
                                  (maxInningsBalls > 0 &&
                                    activeInnBalls >= maxInningsBalls) ||
                                  (safeIdx === 1 &&
                                    activeChaseTarget > 0 &&
                                    activeInn.runs >= activeChaseTarget))
                            ));
                        const selectableInnings =
                          selectedMatch.format === "Test"
                            ? scoreInnings
                            : scoreInnings.slice(0, 2);
                        const phaseRec = buildMatchComparisonGraphs({
                          ...selectedMatch,
                          innings: scoreInnings,
                          checkpoints,
                          liveStrip,
                        }).phaseReconciliation;

                        return (
                          <div className="space-y-3">
                            {(scoreStatus === "COMPLETED" || isScoringLocked) && (
                              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/45 bg-emerald-950/35 px-3.5 py-2.5 text-xs">
                                <div className="space-y-0.5">
                                  <span className="font-black uppercase tracking-wider text-emerald-300">
                                    {scoreStatus === "COMPLETED"
                                      ? "Match Completed — Ball Scoring Locked"
                                      : `Innings #${safeIdx + 1} Complete (${maxInningsOvers > 0 ? `${maxInningsOvers} ov / ` : ""}all out) — Locked`}
                                  </span>
                                  {scoreResult && (
                                    <p className="font-bold text-white">
                                      {scoreResult}
                                    </p>
                                  )}
                                </div>
                                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/15 px-2.5 py-1 text-[11px] font-black text-amber-200">
                                  <input
                                    type="checkbox"
                                    checked={allowCompletedOverride}
                                    onChange={(e) =>
                                      setAllowCompletedOverride(e.target.checked)
                                    }
                                    className="h-3.5 w-3.5 accent-amber-400"
                                  />
                                  Reopen / Override
                                </label>
                              </div>
                            )}

                            {(!phaseRec.teamA.matched || !phaseRec.teamB.matched) && (
                              <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 px-3 py-2 font-mono text-[11px] text-amber-200">
                                Phase vs Innings Reconciliation Delta:{" "}
                                {!phaseRec.teamA.matched
                                  ? `${selectedMatch.teamACode} phase sum ${phaseRec.teamA.phaseRunsSum} vs inn ${phaseRec.teamA.inningsRuns} (delta ${phaseRec.teamA.delta >= 0 ? "+" : ""}${phaseRec.teamA.delta})`
                                  : ""}{" "}
                                {!phaseRec.teamB.matched
                                  ? `${selectedMatch.teamBCode} phase sum ${phaseRec.teamB.phaseRunsSum} vs inn ${phaseRec.teamB.inningsRuns} (delta ${phaseRec.teamB.delta >= 0 ? "+" : ""}${phaseRec.teamB.delta})`
                                  : ""}
                              </div>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-950/20 px-3.5 py-2.5">
                              <div className="flex flex-wrap items-center gap-3">
                                <div>
                                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                                    Live Scoring Innings
                                  </span>
                                  <div className="mt-0.5 flex items-center gap-2">
                                    <select
                                      value={Math.min(
                                        safeIdx,
                                        Math.max(0, selectableInnings.length - 1)
                                      )}
                                      onChange={(e) =>
                                        setLiveInningsIndex(
                                          Number(e.target.value) || 0
                                        )
                                      }
                                      className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-bold text-white"
                                    >
                                      {selectableInnings.length === 0 ? (
                                        <option value={0}>
                                          1st Innings ({selectedMatch.teamACode})
                                        </option>
                                      ) : (
                                        selectableInnings.map((inn, i) => (
                                          <option key={inn.id} value={i}>
                                            Inn {inn.inningsNumber}:{" "}
                                            {inn.battingTeamCode} ({inn.runs}/
                                            {inn.wickets}, {inn.overs} ov)
                                          </option>
                                        ))
                                      )}
                                    </select>
                                    {activeInn && (
                                      <span className="font-mono text-base font-black text-white">
                                        {activeInn.battingTeamCode}{" "}
                                        {activeInn.runs}/{activeInn.wickets}{" "}
                                        <span className="text-xs font-semibold text-slate-300">
                                          ({activeInn.overs} ov)
                                        </span>
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                {strikerLine && (
                                  <span className="rounded-lg border border-emerald-500/35 bg-slate-950/80 px-2.5 py-1 font-bold text-emerald-200">
                                    {strikerLine.name}*: {strikerLine.runs}(
                                    {strikerLine.balls}) SR{" "}
                                    {computeBatterStrikeRate(
                                      strikerLine.runs,
                                      strikerLine.balls
                                    )}
                                  </span>
                                )}
                                {nonStrikerLine && (
                                  <span className="rounded-lg border border-slate-700 bg-slate-950/80 px-2.5 py-1 font-semibold text-slate-300">
                                    {nonStrikerLine.name}: {nonStrikerLine.runs}(
                                    {nonStrikerLine.balls})
                                  </span>
                                )}
                                {bowlerLine && (
                                  <span className="rounded-lg border border-sky-500/35 bg-slate-950/80 px-2.5 py-1 font-bold text-sky-200">
                                    {bowlerLine.name}: {bowlerLine.wickets}-
                                    {bowlerLine.runs} ({bowlerLine.overs} ov
                                    {bowlerLine.maidens > 0
                                      ? ` • ${bowlerLine.maidens}M${
                                          (bowlerLine.wicketMaidens ?? 0) > 0
                                            ? ` (${bowlerLine.wicketMaidens}WM)`
                                            : ""
                                        }`
                                      : ""}{" "}
                                    • Eco{" "}
                                    {computeBowlerEconomy(
                                      bowlerLine.runs,
                                      bowlerLine.overs
                                    )}
                                    )
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Striker / Swap / Non-Striker / Bowler / Chase Metrics */}
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                              <div>
                                <div className="flex items-center justify-between">
                                  <label className="text-[10px] font-semibold text-slate-400">
                                    Striker *
                                  </label>
                                  <button
                                    type="button"
                                    onClick={handleSwapStrike}
                                    className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 hover:border-amber-400"
                                  >
                                    <ArrowLeftRight className="h-2.5 w-2.5" />
                                    Swap Strike
                                  </button>
                                </div>
                                <select
                                  value={liveStrip.strikerName ?? ""}
                                  onChange={(e) =>
                                    setLiveStrip((ls) => ({
                                      ...ls,
                                      strikerName: e.target.value,
                                    }))
                                  }
                                  className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs text-white"
                                >
                                  <option value="">-- Striker --</option>
                                  {allNamesBat.map((n) => (
                                    <option key={`st-${n}`} value={n}>
                                      {n}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div>
                                <label className="text-[10px] font-semibold text-slate-400">
                                  Non-Striker
                                </label>
                                <select
                                  value={liveStrip.nonStrikerName ?? ""}
                                  onChange={(e) =>
                                    setLiveStrip((ls) => ({
                                      ...ls,
                                      nonStrikerName: e.target.value,
                                    }))
                                  }
                                  className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs text-white"
                                >
                                  <option value="">-- Non-Striker --</option>
                                  {allNamesBat.map((n) => (
                                    <option key={`ns-${n}`} value={n}>
                                      {n}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              {(() => {
                                const maxOversCap = getMaxOversPerBowler(
                                  selectedMatch.format
                                );
                                const getBowlerLine = (name: string) =>
                                  activeInn?.bowling.find(
                                    (bw) =>
                                      bw.name.trim().toLowerCase() ===
                                      name.trim().toLowerCase()
                                  );
                                const isNameMaxed = (name: string) =>
                                  hasBowlerReachedOverCap(
                                    getBowlerLine(name),
                                    selectedMatch.format
                                  );
                                const selectedBowlerMaxed = Boolean(
                                  liveStrip.bowlerName &&
                                    isNameMaxed(liveStrip.bowlerName)
                                );
                                const suggestedNext =
                                  liveStrip.lastCompletedOverSummary
                                    ?.nextBowlerName;
                                const suggestedNextAvailable =
                                  suggestedNext && !isNameMaxed(suggestedNext);

                                return (
                                  <div>
                                    <div className="flex items-center justify-between gap-1">
                                      <label
                                        className={`text-[10px] font-semibold ${
                                          liveStrip.awaitingNextBowler ||
                                          selectedBowlerMaxed
                                            ? "font-black text-amber-300"
                                            : "text-slate-400"
                                        }`}
                                      >
                                        {liveStrip.awaitingNextBowler
                                          ? "Next Bowler *"
                                          : "Current Bowler"}
                                      </label>
                                      {liveStrip.awaitingNextBowler &&
                                        suggestedNextAvailable && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setLiveStrip((ls) => ({
                                                ...ls,
                                                bowlerName: suggestedNext,
                                                awaitingNextBowler: false,
                                              }))
                                            }
                                            className="cursor-pointer rounded border border-amber-400/60 bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-black text-amber-200 hover:bg-amber-500/30"
                                          >
                                            Use {suggestedNext}
                                          </button>
                                        )}
                                    </div>
                                    <select
                                      value={liveStrip.bowlerName ?? ""}
                                      onChange={(e) =>
                                        setLiveStrip((ls) => ({
                                          ...ls,
                                          bowlerName: e.target.value,
                                          awaitingNextBowler: false,
                                        }))
                                      }
                                      className={`mt-1 w-full rounded-lg border px-2 py-1.5 text-xs text-white transition ${
                                        selectedBowlerMaxed &&
                                        !allowQuotaOverride
                                          ? "border-rose-500 bg-rose-950/35 ring-2 ring-rose-500/45"
                                          : liveStrip.awaitingNextBowler
                                            ? "border-amber-400 bg-amber-950/35 ring-2 ring-amber-400/45"
                                            : "border-slate-800 bg-slate-950"
                                      }`}
                                    >
                                      <option value="">-- Bowler --</option>
                                      {allNamesBowl.map((n) => {
                                        const bwStats = getBowlerLine(n);
                                        const maxed = isNameMaxed(n);
                                        return (
                                          <option
                                            key={`bw-${n}`}
                                            value={n}
                                            disabled={maxed && !allowQuotaOverride}
                                          >
                                            {n}
                                            {bwStats ? ` (${bwStats.overs})` : ""}
                                            {maxed ? " — MAXED" : ""}
                                          </option>
                                        );
                                      })}
                                    </select>
                                    {liveStrip.awaitingNextBowler && (
                                      <p className="mt-1 text-[10px] font-bold text-amber-300">
                                        Over complete — confirm next bowler
                                      </p>
                                    )}
                                    {selectedBowlerMaxed && (
                                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                                        <span className="rounded bg-rose-500/25 px-1.5 py-0.5 font-black text-rose-200">
                                          MAXED ({maxOversCap}.0 ov cap)
                                        </span>
                                        <label className="inline-flex cursor-pointer items-center gap-1 font-semibold text-amber-200">
                                          <input
                                            type="checkbox"
                                            checked={allowQuotaOverride}
                                            onChange={(e) =>
                                              setAllowQuotaOverride(
                                                e.target.checked
                                              )
                                            }
                                            className="h-3 w-3 accent-amber-400"
                                          />
                                          Quota override
                                        </label>
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}

                              <div>
                                <label className="text-[10px] font-semibold text-slate-400">
                                  Target Runs
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  value={liveStrip.targetRuns ?? ""}
                                  onChange={(e) =>
                                    setLiveStrip((ls) => ({
                                      ...ls,
                                      targetRuns: e.target.value
                                        ? Number(e.target.value)
                                        : undefined,
                                    }))
                                  }
                                  placeholder="e.g. 285"
                                  className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                                />
                              </div>

                              <div>
                                <label className="text-[10px] font-semibold text-slate-400">
                                  Required Run Rate
                                </label>
                                <input
                                  type="text"
                                  value={liveStrip.requiredRunRate ?? ""}
                                  onChange={(e) =>
                                    setLiveStrip((ls) => ({
                                      ...ls,
                                      requiredRunRate: e.target.value,
                                    }))
                                  }
                                  placeholder="e.g. 7.45"
                                  className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                                />
                              </div>

                              {safeIdx !== 1 && (
                                <div>
                                  <label className="text-[10px] font-semibold text-slate-400">
                                    Projected Score
                                  </label>
                                  <input
                                    type="text"
                                    value={liveStrip.projectedScore ?? ""}
                                    onChange={(e) =>
                                      setLiveStrip((ls) => ({
                                        ...ls,
                                        projectedScore: e.target.value,
                                      }))
                                    }
                                    placeholder="e.g. 328 (at 6.56)"
                                    className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                                  />
                                </div>
                              )}
                            </div>

                            {/* Last Completed Over Summary Chip + Quick Ball Buttons + Undo + Recent Balls */}
                            {liveStrip.lastCompletedOverSummary && (
                              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-950/20 px-3 py-2 text-xs">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="rounded bg-amber-400 px-2 py-0.5 text-[10px] font-black uppercase text-slate-950">
                                    Over {liveStrip.lastCompletedOverSummary.overNumber} Done
                                  </span>
                                  <span className="font-bold text-white">
                                    {liveStrip.lastCompletedOverSummary.overRuns}{" "}
                                    run
                                    {liveStrip.lastCompletedOverSummary.overRuns === 1
                                      ? ""
                                      : "s"}{" "}
                                    ({liveStrip.lastCompletedOverSummary.bowlerName})
                                  </span>
                                  {liveStrip.lastCompletedOverSummary.isWicketMaiden ? (
                                    <span className="rounded border border-fuchsia-400/60 bg-fuchsia-500/20 px-2 py-0.5 text-[10px] font-black uppercase text-fuchsia-200">
                                      WICKET MAIDEN
                                    </span>
                                  ) : liveStrip.lastCompletedOverSummary.isMaiden ? (
                                    <span className="rounded border border-emerald-400/60 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-black uppercase text-emerald-200">
                                      MAIDEN
                                    </span>
                                  ) : null}
                                  {liveStrip.lastCompletedOverSummary.teamScore && (
                                    <span className="font-mono text-[11px] text-slate-300">
                                      {liveStrip.lastCompletedOverSummary.teamScore}
                                      {liveStrip.lastCompletedOverSummary.crr
                                        ? ` (CRR ${liveStrip.lastCompletedOverSummary.crr})`
                                        : ""}
                                    </span>
                                  )}
                                </div>
                                {liveStrip.lastCompletedOverSummary.nextBowlerName && (
                                  <span className="text-[11px] font-bold text-sky-200">
                                    Next up:{" "}
                                    <strong>
                                      {liveStrip.lastCompletedOverSummary.nextBowlerName}
                                    </strong>
                                  </span>
                                )}
                              </div>
                            )}

                            {/* Quick Ball Buttons + Undo + Recent Balls */}
                            <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/75 p-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                                    Record Ball:
                                  </span>
                                  {(
                                    [
                                      "0",
                                      "1",
                                      "2",
                                      "3",
                                      "4",
                                      "6",
                                      "W",
                                      "WD",
                                      "NB",
                                      "B",
                                      "LB",
                                    ] as BallOutcomeToken[]
                                  ).map((chip) => (
                                    <button
                                      key={chip}
                                      type="button"
                                      disabled={savingLiveCenter || isScoringLocked}
                                      onClick={() => void handleLiveBallTap(chip)}
                                      className={`min-h-[34px] min-w-[34px] cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-black transition disabled:opacity-50 ${
                                        chip === "W"
                                          ? "border-rose-500/70 bg-rose-500/25 text-rose-100 hover:bg-rose-500/40"
                                          : chip === "4" || chip === "6"
                                            ? "border-emerald-500/70 bg-emerald-500/25 text-emerald-100 hover:bg-emerald-500/40"
                                            : chip === "WD" ||
                                                chip === "NB" ||
                                                chip === "B" ||
                                                chip === "LB"
                                              ? "border-sky-500/50 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
                                              : "border-slate-700 bg-slate-900 text-slate-200 hover:border-sky-400"
                                      }`}
                                    >
                                      {chip}
                                    </button>
                                  ))}

                                  <div className="ml-1 flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-[10px] text-slate-400">
                                    <span>B/LB runs:</span>
                                    {[1, 2, 3, 4].map((rVal) => (
                                      <button
                                        key={rVal}
                                        type="button"
                                        onClick={() => setExtraRunsPerBall(rVal)}
                                        className={`rounded px-1.5 py-0.5 font-bold ${
                                          extraRunsPerBall === rVal
                                            ? "bg-sky-500 text-slate-950"
                                            : "text-slate-300 hover:bg-slate-800"
                                        }`}
                                      >
                                        {rVal}
                                      </button>
                                    ))}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-3">
                                  <button
                                    type="button"
                                    disabled={
                                      ballUndoStack.length === 0 ||
                                      savingLiveCenter
                                    }
                                    onClick={() => void handleUndoLastBall()}
                                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-amber-500/45 bg-amber-500/15 px-2.5 py-1 text-[11px] font-black text-amber-200 hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                    Undo Last Ball
                                    {ballUndoStack.length > 0
                                      ? ` (${ballUndoStack.length})`
                                      : ""}
                                  </button>

                                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-emerald-200">
                                    <input
                                      type="checkbox"
                                      checked={autoSyncBallToDb}
                                      onChange={(e) =>
                                        setAutoSyncBallToDb(e.target.checked)
                                      }
                                      className="h-3.5 w-3.5 accent-emerald-500"
                                    />
                                    Auto-sync ball
                                  </label>

                                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-sky-200">
                                    <input
                                      type="checkbox"
                                      checked={pushCommOnBallTap}
                                      onChange={(e) =>
                                        setPushCommOnBallTap(e.target.checked)
                                      }
                                      className="h-3.5 w-3.5 accent-sky-500"
                                    />
                                    Auto-commentary
                                  </label>

                                  {(liveStrip.recentBalls?.length ?? 0) > 0 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setLiveStrip((ls) => ({
                                          ...ls,
                                          recentBalls: [],
                                        }))
                                      }
                                      className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-slate-400 hover:text-rose-300"
                                    >
                                      Clear Balls
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* Compound Extras Bar: Wide+, No Ball+, WD+NB Override */}
                              <div className="space-y-2 rounded-lg border border-slate-800/90 bg-slate-900/65 p-2.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-[10px] font-black uppercase tracking-wider text-sky-300">
                                    Wide +:
                                  </span>
                                  {[0, 1, 2, 3, 4].map((wExtra) => (
                                    <button
                                      key={`wd-${wExtra}`}
                                      type="button"
                                      disabled={savingLiveCenter || isScoringLocked}
                                      onClick={() =>
                                        void commitLiveBallAction(
                                          "WD",
                                          undefined,
                                          {
                                            deliveryKind: "wide",
                                            extraRuns: wExtra,
                                          }
                                        )
                                      }
                                      className="cursor-pointer rounded-md border border-sky-500/40 bg-sky-500/15 px-2 py-1 text-[11px] font-extrabold text-sky-200 hover:bg-sky-500/30 disabled:opacity-50"
                                    >
                                      {wExtra === 0 ? "WD (0)" : `WD+${wExtra}`}
                                    </button>
                                  ))}

                                  <span className="ml-1 text-[10px] font-black uppercase tracking-wider text-amber-300">
                                    No Ball +:
                                  </span>
                                  {[0, 1, 2, 3, 4, 6].map((nbBat) => (
                                    <button
                                      key={`nb-${nbBat}`}
                                      type="button"
                                      disabled={savingLiveCenter || isScoringLocked}
                                      onClick={() =>
                                        void commitLiveBallAction(
                                          "NB",
                                          undefined,
                                          {
                                            deliveryKind: "no_ball",
                                            batRuns: nbBat,
                                          }
                                        )
                                      }
                                      className="cursor-pointer rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-[11px] font-extrabold text-amber-200 hover:bg-amber-500/30 disabled:opacity-50"
                                    >
                                      {nbBat === 0 ? "NB (0)" : `NB+${nbBat}`}
                                    </button>
                                  ))}

                                  <button
                                    type="button"
                                    onClick={() =>
                                      setShowWdNbOverride((v) => !v)
                                    }
                                    className={`ml-auto cursor-pointer rounded-md border px-2.5 py-1 text-[11px] font-black transition ${
                                      showWdNbOverride
                                        ? "border-rose-400 bg-rose-500/25 text-rose-200"
                                        : "border-slate-700 bg-slate-950 text-slate-300 hover:border-rose-400"
                                    }`}
                                  >
                                    Override: WD+NB
                                  </button>
                                </div>

                                {showWdNbOverride && (
                                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-2 text-[11px]">
                                    <span className="font-bold text-rose-200">
                                      WD+NB Override (+1wd +1nb + extra runs):
                                    </span>
                                    {[0, 1, 2, 3, 4].map((rVal) => (
                                      <button
                                        key={`ov-${rVal}`}
                                        type="button"
                                        onClick={() =>
                                          setWdNbOverrideRuns(rVal)
                                        }
                                        className={`rounded px-2 py-0.5 font-bold ${
                                          wdNbOverrideRuns === rVal
                                            ? "bg-rose-500 text-white"
                                            : "border border-slate-700 bg-slate-950 text-slate-300"
                                        }`}
                                      >
                                        +{rVal}
                                      </button>
                                    ))}
                                    <button
                                      type="button"
                                      disabled={savingLiveCenter || isScoringLocked}
                                      onClick={() =>
                                        void commitLiveBallAction(
                                          "NB",
                                          undefined,
                                          {
                                            deliveryKind:
                                              "wide_no_ball_override",
                                            extraRuns: wdNbOverrideRuns,
                                          }
                                        )
                                      }
                                      className="rounded-md bg-rose-500 px-3 py-1 text-[11px] font-black text-white hover:bg-rose-400 disabled:opacity-50"
                                    >
                                      Log WD+NB
                                      {wdNbOverrideRuns > 0
                                        ? `+${wdNbOverrideRuns}`
                                        : ""}{" "}
                                      ({2 + wdNbOverrideRuns} runs)
                                    </button>
                                  </div>
                                )}

                                {/* Custom Runs (Quick 5 + Arbitrary 0–20 Input + Bat/Run vs Penalty Toggle) */}
                                <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-2">
                                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                                    Custom Runs:
                                  </span>

                                  <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-[10px]">
                                    <button
                                      type="button"
                                      onClick={() => setCustomRunsMode("legal")}
                                      className={`cursor-pointer rounded-md px-2 py-0.5 font-extrabold transition ${
                                        customRunsMode === "legal"
                                          ? "bg-emerald-500 text-slate-950"
                                          : "text-slate-400 hover:text-white"
                                      }`}
                                    >
                                      Bat/Run
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setCustomRunsMode("penalty")}
                                      className={`cursor-pointer rounded-md px-2 py-0.5 font-extrabold transition ${
                                        customRunsMode === "penalty"
                                          ? "bg-rose-500 text-white"
                                          : "text-slate-400 hover:text-white"
                                      }`}
                                    >
                                      Penalty
                                    </button>
                                  </div>

                                  <button
                                    type="button"
                                    disabled={savingLiveCenter || isScoringLocked}
                                    onClick={() => {
                                      if (customRunsMode === "penalty") {
                                        void commitLiveBallAction("0", undefined, {
                                          deliveryKind: "penalty",
                                          extraRuns: 5,
                                        });
                                      } else {
                                        void commitLiveBallAction("0", undefined, {
                                          deliveryKind: "legal",
                                          batRuns: 5,
                                        });
                                      }
                                    }}
                                    title={
                                      customRunsMode === "penalty"
                                        ? "Award 5 penalty runs (non-ball)"
                                        : "Record 5 runs (overthrow / all-run, legal ball)"
                                    }
                                    className="cursor-pointer rounded-lg border border-emerald-500/55 bg-emerald-500/20 px-2.5 py-1 text-xs font-black text-emerald-100 hover:bg-emerald-500/35 disabled:opacity-50"
                                  >
                                    5
                                  </button>

                                  <input
                                    type="number"
                                    min={0}
                                    max={20}
                                    aria-label="Custom runs amount"
                                    value={customRunsValue}
                                    onChange={(e) => {
                                      const parsed = Number(e.target.value);
                                      if (Number.isNaN(parsed)) {
                                        setCustomRunsValue(0);
                                      } else {
                                        setCustomRunsValue(
                                          Math.min(20, Math.max(0, Math.round(parsed)))
                                        );
                                      }
                                    }}
                                    className="w-16 rounded-lg border border-slate-800 bg-slate-950 px-2 py-1 text-center text-xs font-bold text-white"
                                  />

                                  <button
                                    type="button"
                                    disabled={
                                      savingLiveCenter ||
                                      isScoringLocked ||
                                      (customRunsMode === "penalty" &&
                                        customRunsValue < 1)
                                    }
                                    onClick={() => {
                                      const val = Math.min(
                                        20,
                                        Math.max(0, Math.round(customRunsValue))
                                      );
                                      if (customRunsMode === "penalty") {
                                        if (val < 1) return;
                                        void commitLiveBallAction("0", undefined, {
                                          deliveryKind: "penalty",
                                          extraRuns: val,
                                        });
                                      } else {
                                        void commitLiveBallAction("0", undefined, {
                                          deliveryKind: "legal",
                                          batRuns: val,
                                        });
                                      }
                                    }}
                                    className="cursor-pointer rounded-lg bg-emerald-500 px-3 py-1 text-[11px] font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                                  >
                                    Apply
                                  </button>

                                  <span className="text-[10px] text-slate-400">
                                    {customRunsMode === "penalty"
                                      ? "Adds to extras.penalty (ball not counted)"
                                      : "Legal ball • rotates strike on odd runs"}
                                  </span>
                                </div>
                              </div>

                              {/* Inline Wicket Dismissal Panel */}
                              {showWicketForm && (
                                <div className="space-y-3 rounded-xl border border-rose-500/50 bg-rose-950/25 p-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-xs font-black uppercase tracking-wider text-rose-200">
                                      Confirm Wicket &amp; Dismissal Details
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => setShowWicketForm(false)}
                                      className="text-xs text-slate-400 hover:text-white"
                                    >
                                      <X className="h-4 w-4" />
                                    </button>
                                  </div>

                                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                                    <div>
                                      <label className="text-[10px] font-semibold text-rose-200">
                                        Dismissal Type
                                      </label>
                                      <select
                                        value={wicketType}
                                        onChange={(e) =>
                                          setWicketType(
                                            e.target.value as DismissalType
                                          )
                                        }
                                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
                                      >
                                        {DISMISSAL_OPTIONS.filter(
                                          (d) => d.value !== "not_out"
                                        ).map((opt) => (
                                          <option
                                            key={opt.value}
                                            value={opt.value}
                                          >
                                            {opt.label}
                                          </option>
                                        ))}
                                      </select>
                                    </div>

                                    {(wicketType === "caught" ||
                                      wicketType === "stumped" ||
                                      wicketType === "run_out") && (
                                      <div className="space-y-1">
                                        <div className="flex items-center justify-between">
                                          <label className="text-[10px] font-semibold text-rose-200">
                                            {wicketType === "stumped"
                                              ? "Wicketkeeper"
                                              : "Fielder"}
                                          </label>
                                          <label className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-bold text-amber-300">
                                            <input
                                              type="checkbox"
                                              checked={wicketFielderIsSub}
                                              onChange={(e) =>
                                                setWicketFielderIsSub(
                                                  e.target.checked
                                                )
                                              }
                                              className="h-3 w-3 accent-amber-400"
                                            />
                                            Sub (sub)
                                          </label>
                                        </div>
                                        <select
                                          value={wicketFielder}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setWicketFielder(val);
                                            setWicketFielderIsSub(
                                              subSetLower.has(val.toLowerCase())
                                            );
                                          }}
                                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
                                        >
                                          <option value="">
                                            -- Select Fielder --
                                          </option>
                                          <optgroup label="Playing XI">
                                            {allNamesBowl.map((n) => (
                                              <option key={`wf-xi-${n}`} value={n}>
                                                {n}
                                              </option>
                                            ))}
                                          </optgroup>
                                          {activeSubstituteFielders.length > 0 && (
                                            <optgroup label="Active Substitutes on Field">
                                              {activeSubstituteFielders.map(
                                                (n) => (
                                                  <option
                                                    key={`wf-actsub-${n}`}
                                                    value={n}
                                                  >
                                                    {n} (sub)
                                                  </option>
                                                )
                                              )}
                                            </optgroup>
                                          )}
                                          {subPoolNames.length > 0 && (
                                            <optgroup label="Substitute / Squad Pool">
                                              {subPoolNames.map((n) => (
                                                <option
                                                  key={`wf-sub-${n}`}
                                                  value={n}
                                                >
                                                  {n} (sub)
                                                </option>
                                              ))}
                                            </optgroup>
                                          )}
                                          {wicketFielder &&
                                            !allNamesBowl.includes(wicketFielder) &&
                                            !subPoolNames.includes(wicketFielder) &&
                                            !activeSubstituteFielders.includes(
                                              wicketFielder
                                            ) && (
                                              <option value={wicketFielder}>
                                                {wicketFielder}
                                              </option>
                                            )}
                                        </select>
                                        <input
                                          type="text"
                                          placeholder="Or custom fielder name..."
                                          value={wicketFielder}
                                          onChange={(e) =>
                                            setWicketFielder(e.target.value)
                                          }
                                          className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-1 text-[11px] text-white"
                                        />
                                      </div>
                                    )}

                                    {(wicketType === "caught" ||
                                      wicketType === "caught_and_bowled" ||
                                      wicketType === "stumped" ||
                                      wicketType === "bowled" ||
                                      wicketType === "lbw" ||
                                      wicketType === "hit_wicket") && (
                                      <div>
                                        <label className="text-[10px] font-semibold text-rose-200">
                                          Bowler
                                        </label>
                                        <select
                                          value={
                                            wicketBowler ||
                                            liveStrip.bowlerName ||
                                            ""
                                          }
                                          onChange={(e) =>
                                            setWicketBowler(e.target.value)
                                          }
                                          className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
                                        >
                                          <option value="">
                                            -- Select Bowler --
                                          </option>
                                          {allNamesBowl.map((n) => (
                                            <option key={`wb-${n}`} value={n}>
                                              {n}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    )}

                                    {wicketType === "run_out" && (
                                      <>
                                        <div>
                                          <label className="text-[10px] font-semibold text-rose-200">
                                            Batter Out
                                          </label>
                                          <select
                                            value={wicketOutRole}
                                            onChange={(e) =>
                                              setWicketOutRole(
                                                e.target.value as
                                                  | "striker"
                                                  | "nonStriker"
                                              )
                                            }
                                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
                                          >
                                            <option value="striker">
                                              Striker (
                                              {liveStrip.strikerName || "Striker"})
                                            </option>
                                            <option value="nonStriker">
                                              Non-Striker (
                                              {liveStrip.nonStrikerName ||
                                                "Non-Striker"}
                                              )
                                            </option>
                                          </select>
                                        </div>
                                        <div>
                                          <label className="text-[10px] font-semibold text-rose-200">
                                            Run Out End
                                          </label>
                                          <select
                                            value={runOutEnd}
                                            onChange={(e) =>
                                              setRunOutEnd(
                                                e.target.value as RunOutEnd
                                              )
                                            }
                                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
                                          >
                                            <option value="STRIKER">
                                              Striker&apos;s End
                                            </option>
                                            <option value="NON_STRIKER">
                                              Non-Striker&apos;s End
                                            </option>
                                          </select>
                                        </div>
                                        <div>
                                          <label className="text-[10px] font-semibold text-rose-200">
                                            Runs / Extra Type (Combined)
                                          </label>
                                          <select
                                            value={runOutExtraType}
                                            onChange={(e) =>
                                              setRunOutExtraType(
                                                e.target.value as RunOutExtraType
                                              )
                                            }
                                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
                                          >
                                            <option value="NONE">
                                              None (0 runs)
                                            </option>
                                            <option value="BAT">
                                              Bat Runs (credits R &amp; B)
                                            </option>
                                            <option value="BYE">
                                              Bye (extras b)
                                            </option>
                                            <option value="LEG_BYE">
                                              Leg Bye (extras lb)
                                            </option>
                                            <option value="WIDE">
                                              Wide (extras wd)
                                            </option>
                                            <option value="NO_BALL">
                                              No Ball (extras nb)
                                            </option>
                                          </select>
                                        </div>
                                        <div className="sm:col-span-2">
                                          <label className="text-[10px] font-semibold text-rose-200">
                                            Completed Runs Before Run Out
                                          </label>
                                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                            {([0, 1, 2, 3, 4] as const).map(
                                              (r) => (
                                                <button
                                                  key={`ro-r-${r}`}
                                                  type="button"
                                                  onClick={() =>
                                                    setRunOutCompletedRuns(r)
                                                  }
                                                  className={`rounded-lg border px-2.5 py-1 text-xs font-black transition ${
                                                    runOutCompletedRuns === r
                                                      ? "border-rose-400 bg-rose-500 text-white"
                                                      : "border-slate-700 bg-slate-950 text-slate-300 hover:text-white"
                                                  }`}
                                                >
                                                  {r}
                                                </button>
                                              )
                                            )}
                                            <span className="ml-2 text-[10px] font-semibold text-amber-200">
                                              {runOutCompletedRuns > 0 &&
                                              runOutExtraType !== "NONE"
                                                ? `${runOutCompletedRuns} ${
                                                    runOutExtraType === "BYE"
                                                      ? "bye"
                                                      : runOutExtraType ===
                                                          "LEG_BYE"
                                                        ? "leg bye"
                                                        : runOutExtraType ===
                                                            "WIDE"
                                                          ? "wide +"
                                                          : runOutExtraType ===
                                                              "NO_BALL"
                                                            ? "no ball +"
                                                            : "run"
                                                  } completed, run out (${
                                                    runOutEnd === "NON_STRIKER"
                                                      ? "non-striker's end"
                                                      : "striker's end"
                                                  })`
                                                : `Run out (${
                                                    runOutEnd === "NON_STRIKER"
                                                      ? "non-striker's end"
                                                      : "striker's end"
                                                  })`}
                                            </span>
                                          </div>
                                        </div>
                                      </>
                                    )}

                                    <div>
                                      <label className="text-[10px] font-semibold text-rose-200">
                                        Incoming Batter
                                      </label>
                                      <select
                                        value={wicketIncomingBatter}
                                        onChange={(e) =>
                                          setWicketIncomingBatter(
                                            e.target.value
                                          )
                                        }
                                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
                                      >
                                        <option value="">
                                          -- Next Batter (Optional) --
                                        </option>
                                        {incomingCandidates.map((n) => (
                                          <option key={`win-${n}`} value={n}>
                                            {n}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                    <div>
                                      <label className="text-[10px] font-semibold text-rose-200">
                                        Delivery on Wicket
                                      </label>
                                      <select
                                        value={wicketDeliveryKind}
                                        onChange={(e) =>
                                          setWicketDeliveryKind(
                                            e.target.value as
                                              | "legal"
                                              | "wide"
                                              | "no_ball"
                                          )
                                        }
                                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
                                      >
                                        <option value="legal">
                                          Legal Delivery
                                        </option>
                                        <option value="wide">
                                          Wide (Stumped / Run Out)
                                        </option>
                                        <option value="no_ball">
                                          No Ball (Run Out only — Law 21)
                                        </option>
                                      </select>
                                      {wicketDeliveryKind === "no_ball" &&
                                        wicketType !== "run_out" &&
                                        wicketType !== "retired_hurt" && (
                                          <p className="mt-1 text-[10px] font-semibold text-amber-300">
                                            Law 21: Only Run Out applies on a No Ball.
                                          </p>
                                        )}
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap gap-2">
                                    <button
                                      type="button"
                                      disabled={savingLiveCenter}
                                      onClick={() => {
                                        if (wicketType === "run_out") {
                                          const deliveryKind =
                                            runOutExtraType === "BYE" &&
                                            runOutCompletedRuns > 0
                                              ? "bye"
                                              : runOutExtraType === "LEG_BYE" &&
                                                  runOutCompletedRuns > 0
                                                ? "leg_bye"
                                                : runOutExtraType === "WIDE"
                                                  ? "wide"
                                                  : runOutExtraType ===
                                                      "NO_BALL"
                                                    ? "no_ball"
                                                    : wicketDeliveryKind;
                                          const batRuns =
                                            runOutExtraType === "BAT" ||
                                            runOutExtraType === "NO_BALL"
                                              ? runOutCompletedRuns
                                              : 0;
                                          const extraRuns =
                                            runOutExtraType === "BYE" ||
                                            runOutExtraType === "LEG_BYE" ||
                                            runOutExtraType === "WIDE"
                                              ? runOutCompletedRuns
                                              : undefined;
                                          void commitLiveBallAction(
                                            "W",
                                            {
                                              dismissalType: "run_out",
                                              fielder: wicketFielder,
                                              fielderIsSubstitute:
                                                wicketFielderIsSub,
                                              bowler:
                                                wicketBowler ||
                                                liveStrip.bowlerName ||
                                                "",
                                              dismissedRole: wicketOutRole,
                                              incomingBatter:
                                                wicketIncomingBatter,
                                              runOutEnd,
                                              runOutExtraType,
                                              runOutCompletedRuns,
                                            },
                                            {
                                              deliveryKind,
                                              batRuns,
                                              extraRuns,
                                              isWicket: true,
                                            }
                                          );
                                          return;
                                        }
                                        void commitLiveBallAction(
                                          "W",
                                          {
                                            dismissalType: wicketType,
                                            fielder: wicketFielder,
                                            fielderIsSubstitute:
                                              wicketFielderIsSub,
                                            bowler:
                                              wicketBowler ||
                                              liveStrip.bowlerName ||
                                              "",
                                            dismissedRole: wicketOutRole,
                                            incomingBatter:
                                              wicketIncomingBatter,
                                          },
                                          {
                                            deliveryKind: wicketDeliveryKind,
                                            isWicket: true,
                                          }
                                        );
                                      }}
                                      className="rounded-lg bg-rose-500 px-3.5 py-1.5 text-xs font-black text-white hover:bg-rose-400 disabled:opacity-50"
                                    >
                                      Confirm Wicket &amp; Update FOW
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setShowWicketForm(false)}
                                      className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-300 hover:text-white"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              )}

                              {(liveStrip.recentBalls?.length ?? 0) > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-2">
                                  <span className="text-[10px] font-semibold text-slate-400">
                                    Recent (last 12):
                                  </span>
                                  {liveStrip.recentBalls!.slice(-12).map((b, bi) => (
                                    <span
                                      key={`ball-${bi}-${b}`}
                                      className={`inline-flex h-6 min-w-[24px] items-center justify-center rounded-md px-1.5 text-[11px] font-black ${
                                        b === "W"
                                          ? "bg-rose-500/25 text-rose-200"
                                          : b === "4" || b === "6"
                                            ? "bg-emerald-500/25 text-emerald-200"
                                            : "bg-slate-800 text-slate-200"
                                      }`}
                                    >
                                      {b}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </>
                  ) : (
                    /* OVER CHECKPOINTS MODE (10 / 15 / 20 / 30 Ov) */
                    <div className="space-y-3 rounded-xl border border-amber-500/35 bg-amber-950/15 p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-black text-amber-200">
                            Over Checkpoints Mode (10 / 15 / 20 / 30 Ov)
                          </div>
                          <p className="text-[11px] text-slate-400">
                            Log milestone score &amp; wickets after missing balls;
                            updates both checkpoints and innings totals
                            non-destructively while preserving batter/bowler rows
                            below.
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={savingCheckpoints}
                          onClick={() => void handleSaveCheckpointEntry()}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-black text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                        >
                          <Save className="h-3.5 w-3.5" />
                          {savingCheckpoints
                            ? "Saving Checkpoint..."
                            : `Save ${cpOver} Ov Checkpoint`}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-bold uppercase text-amber-300">
                          Milestones:
                        </span>
                        {[10, 15, 20, 30, 40, 50].map((presetOv) => (
                          <button
                            key={presetOv}
                            type="button"
                            onClick={() => setCpOver(presetOv)}
                            className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-extrabold transition ${
                              cpOver === presetOv
                                ? "border-amber-400 bg-amber-500/25 text-amber-200"
                                : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500"
                            }`}
                          >
                            {presetOv} Ov
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                        <div>
                          <label className="text-[10px] font-semibold text-slate-400">
                            Innings
                          </label>
                          <select
                            value={cpInningsIndex}
                            onChange={(e) =>
                              setCpInningsIndex(Number(e.target.value) || 0)
                            }
                            className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-white"
                          >
                            <option value={0}>
                              1st Inn ({scoreInnings[0]?.battingTeamCode || selectedMatch.teamACode})
                            </option>
                            <option value={1}>
                              2nd Inn ({scoreInnings[1]?.battingTeamCode || selectedMatch.teamBCode})
                            </option>
                            <option value={2}>3rd Inn</option>
                            <option value={3}>4th Inn</option>
                          </select>
                        </div>

                        <div>
                          <label className="text-[10px] font-semibold text-slate-400">
                            Custom Over *
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={200}
                            step="0.1"
                            value={cpOver}
                            onChange={(e) =>
                              setCpOver(Number(e.target.value) || 0)
                            }
                            className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-amber-300"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-semibold text-slate-400">
                            Team Score *
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. 142/2"
                            value={cpTeamScore}
                            onChange={(e) => setCpTeamScore(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-emerald-300"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-semibold text-slate-400">
                            Wickets
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={10}
                            value={cpWickets}
                            onChange={(e) =>
                              setCpWickets(
                                Math.min(
                                  10,
                                  Math.max(0, Number(e.target.value) || 0)
                                )
                              )
                            }
                            className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-white"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-semibold text-slate-400">
                            Run Rate (auto if blank)
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. 7.10"
                            value={cpRunRate}
                            onChange={(e) => setCpRunRate(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <input
                          type="text"
                          placeholder="Milestone / Partnership note (e.g. Kohli 64*, Iyer 41*)"
                          value={cpNote}
                          onChange={(e) => setCpNote(e.target.value)}
                          className="min-w-[220px] flex-1 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                        />
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-sky-200">
                          <input
                            type="checkbox"
                            checked={cpUpdateLiveNote}
                            onChange={(e) =>
                              setCpUpdateLiveNote(e.target.checked)
                            }
                            className="h-3.5 w-3.5 accent-sky-500"
                          />
                          Update Live Snapshot Note
                        </label>
                      </div>

                      {checkpoints.length > 0 && (
                        <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2 lg:grid-cols-3">
                          {checkpoints.map((cp, idx) => (
                            <div
                              key={`cp-inline-${cp.inningsIndex}-${cp.over}-${idx}`}
                              className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/80 px-2.5 py-1.5 text-xs"
                            >
                              <div className="min-w-0">
                                <span className="font-black text-amber-300">
                                  Inn {cp.inningsIndex + 1} • {cp.over} Ov:
                                </span>{" "}
                                <span className="font-mono font-bold text-white">
                                  {cp.teamScore}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleDeleteCheckpoint(idx)}
                                className="text-slate-500 hover:text-rose-300"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Expandable Drawers Bar: Wicket / DRS / Subs & Catch Dropped */}
                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3">
                    {scoringMode === "ball_by_ball" && (
                      <button
                        type="button"
                        onClick={() => {
                          setWicketBowler(liveStrip.bowlerName ?? "");
                          setShowWicketForm((v) => !v);
                        }}
                        className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-extrabold transition ${
                          showWicketForm
                            ? "border-rose-400 bg-rose-500/25 text-rose-100"
                            : "border-slate-700 bg-slate-950 text-slate-300 hover:border-rose-400"
                        }`}
                      >
                        {showWicketForm ? "Hide Wicket Drawer" : "Wicket Drawer"}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowDrsDrawer((v) => !v)}
                      className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-extrabold transition ${
                        showDrsDrawer ||
                        (selectedMatch.activeDrs?.outcome ??
                          selectedMatch.activeDrs?.status) === "IN_REVIEW"
                          ? "border-amber-400 bg-amber-500/20 text-amber-200"
                          : "border-slate-700 bg-slate-950 text-slate-300 hover:border-amber-400"
                      }`}
                    >
                      {showDrsDrawer
                        ? "Hide Live DRS Console"
                        : "Live DRS Console (15s)"}
                      {(selectedMatch.activeDrs?.outcome ??
                        selectedMatch.activeDrs?.status) === "IN_REVIEW"
                        ? " • IN REVIEW"
                        : ""}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowThirdUmpireDrawer((v) => !v)}
                      className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-extrabold transition ${
                        showThirdUmpireDrawer ||
                        (selectedMatch.thirdUmpireReview &&
                          selectedMatch.thirdUmpireReview.status !== "idle")
                          ? "border-rose-400 bg-rose-500/20 text-rose-100"
                          : "border-slate-700 bg-slate-950 text-slate-300 hover:border-rose-400"
                      }`}
                    >
                      {showThirdUmpireDrawer
                        ? "Hide Third Umpire"
                        : "Third Umpire"}
                      {selectedMatch.thirdUmpireReview?.status === "pending"
                        ? " • PENDING"
                        : selectedMatch.thirdUmpireReview?.status === "resolved"
                          ? ` • ${selectedMatch.thirdUmpireReview.verdict ?? "RESOLVED"}`
                          : ""}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowCelebrationDrawer((v) => !v)}
                      className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-extrabold transition ${
                        showCelebrationDrawer || selectedMatch.activeCelebration
                          ? "border-purple-400 bg-purple-500/20 text-purple-200"
                          : "border-slate-700 bg-slate-950 text-slate-300 hover:border-purple-400"
                      }`}
                    >
                      {showCelebrationDrawer
                        ? "Hide Trigger Celebration"
                        : "Trigger Celebration"}
                      {selectedMatch.activeCelebration ? " • ACTIVE" : ""}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowFieldingDrawer((v) => !v)}
                      className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-extrabold transition ${
                        showFieldingDrawer
                          ? "border-sky-400 bg-sky-500/20 text-sky-200"
                          : "border-slate-700 bg-slate-950 text-slate-300 hover:border-sky-400"
                      }`}
                    >
                      {showFieldingDrawer
                        ? "Hide Subs & Catch Drop"
                        : `Subs & Catch Drop (${activeSubstituteFielders.length} • ${droppedCatches.length})`}
                    </button>
                  </div>

                  {/* Drawer 1: Live DRS Broadcast Console (+ 15s Countdown Timer) */}
                  {showDrsDrawer && (() => {
                    const activeDrs = selectedMatch.activeDrs;
                    const activeState =
                      activeDrs?.outcome ?? activeDrs?.status ?? "IDLE";
                    const isReviewing = activeState === "IN_REVIEW";
                    const endMs = activeDrs
                      ? activeDrs.startedAtMs + activeDrs.durationSec * 1000
                      : 0;
                    const remainingSec =
                      activeDrs && isReviewing
                        ? Math.max(
                            0,
                            Math.ceil(
                              (endMs - (drsNowMs ?? activeDrs.startedAtMs)) /
                                1000
                            )
                          )
                        : 0;
                    const reviewingCode =
                      activeDrs?.teamSide === "A"
                        ? selectedMatch.teamACode
                        : selectedMatch.teamBCode;

                    return (
                      <div className="space-y-3 rounded-xl border border-amber-500/35 bg-amber-950/15 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-xs font-black uppercase tracking-wider text-amber-300">
                              Live DRS Console (15s Broadcast Timer)
                            </div>
                            <p className="text-[11px] text-slate-400">
                              Trigger a live TV Umpire review banner on{" "}
                              <code>/matches/[id]</code> and resolve the verdict
                              to auto-update reviews left &amp; commentary.
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {isReviewing ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/60 bg-rose-500/20 px-3 py-1 text-xs font-black text-rose-200">
                                <span className="h-2 w-2 animate-pulse rounded-full bg-rose-400" />
                                DRS IN REVIEW ({reviewingCode}) •{" "}
                                {remainingSec > 0
                                  ? `${remainingSec}s`
                                  : "Decision Pending..."}
                              </span>
                            ) : activeDrs ? (
                              <span
                                className={`rounded-full border px-3 py-1 text-xs font-black ${
                                  activeState === "OVERTURNED"
                                    ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                                    : activeState === "UMPIRES_CALL"
                                      ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                                      : "border-amber-400/60 bg-amber-500/20 text-amber-200"
                                }`}
                              >
                                Last Verdict: {activeState.replace("_", " ")} (
                                {reviewingCode})
                              </span>
                            ) : (
                              <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[11px] font-bold text-slate-400">
                                IDLE
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
                          <div>
                            <label className="text-[10px] font-semibold text-slate-400">
                              Reviewing Team
                            </label>
                            <select
                              value={drsConsoleTeamSide}
                              onChange={(e) =>
                                setDrsConsoleTeamSide(
                                  e.target.value as "A" | "B"
                                )
                              }
                              className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs font-bold text-white"
                            >
                              <option value="A">
                                {selectedMatch.teamACode} (Team A)
                              </option>
                              <option value="B">
                                {selectedMatch.teamBCode} (Team B)
                              </option>
                            </select>
                          </div>

                          <div>
                            <label className="text-[10px] font-semibold text-slate-400">
                              Review Type
                            </label>
                            <select
                              value={drsConsoleType}
                              onChange={(e) =>
                                setDrsConsoleType(
                                  e.target.value as MatchDrsReviewType
                                )
                              }
                              className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs font-bold text-white"
                            >
                              <option value="LBW">LBW</option>
                              <option value="CAUGHT">Caught</option>
                              <option value="STUMPING">Stumping</option>
                              <option value="RUN_OUT">Run Out</option>
                              <option value="WIDE">Wide</option>
                              <option value="NO_BALL">No Ball</option>
                            </select>
                          </div>

                          <div>
                            <label className="text-[10px] font-semibold text-slate-400">
                              Original Decision
                            </label>
                            <select
                              value={drsConsoleOrig}
                              onChange={(e) =>
                                setDrsConsoleOrig(
                                  e.target.value as MatchDrsDecision
                                )
                              }
                              className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs font-bold text-white"
                            >
                              <option value="NOT_OUT">NOT OUT</option>
                              <option value="OUT">OUT</option>
                              <option value="FAIR_DELIVERY">
                                FAIR DELIVERY
                              </option>
                              <option value="WIDE">WIDE</option>
                            </select>
                          </div>

                          <div>
                            <label className="text-[10px] font-semibold text-slate-400">
                              Over
                            </label>
                            <input
                              type="text"
                              placeholder={commOverInput || "14.3"}
                              value={drsConsoleOver}
                              onChange={(e) =>
                                setDrsConsoleOver(e.target.value)
                              }
                              className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 font-mono text-xs text-white"
                            />
                          </div>

                          <div>
                            <label className="text-[10px] font-semibold text-slate-400">
                              Batter
                            </label>
                            <input
                              type="text"
                              placeholder={liveStrip.strikerName || "Batter"}
                              value={drsConsoleBatter}
                              onChange={(e) =>
                                setDrsConsoleBatter(e.target.value)
                              }
                              className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs text-white"
                            />
                          </div>

                          <div>
                            <label className="text-[10px] font-semibold text-slate-400">
                              Bowler
                            </label>
                            <input
                              type="text"
                              placeholder={liveStrip.bowlerName || "Bowler"}
                              value={drsConsoleBowler}
                              onChange={(e) =>
                                setDrsConsoleBowler(e.target.value)
                              }
                              className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs text-white"
                            />
                          </div>

                          <div>
                            <label className="text-[10px] font-semibold text-slate-400">
                              Timer (sec)
                            </label>
                            <input
                              type="number"
                              min={5}
                              max={60}
                              value={drsConsoleDurationSec}
                              onChange={(e) =>
                                setDrsConsoleDurationSec(
                                  Number(e.target.value) || 15
                                )
                              }
                              className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-center font-bold text-amber-300 text-xs"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            placeholder="Optional DRS note (e.g. Ball tracking: pitching in line, wickets hitting)..."
                            value={drsConsoleNote}
                            onChange={(e) => setDrsConsoleNote(e.target.value)}
                            className="min-w-[220px] flex-1 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                          />

                          <button
                            type="button"
                            disabled={drsActionBusy}
                            onClick={() => void handleStartLiveDrs()}
                            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-black text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                          >
                            <Clock className="h-3.5 w-3.5" />
                            Start Live DRS ({drsConsoleDurationSec}s Timer)
                          </button>

                          {activeDrs && (
                            <>
                              <button
                                type="button"
                                disabled={drsActionBusy}
                                onClick={() =>
                                  void handleResolveLiveDrs("RETAINED")
                                }
                                className="inline-flex min-h-[36px] cursor-pointer items-center rounded-xl border border-amber-500/50 bg-amber-500/20 px-3 py-1.5 text-xs font-extrabold text-amber-200 hover:bg-amber-500/30 disabled:opacity-50"
                              >
                                Holds / Retained
                              </button>
                              <button
                                type="button"
                                disabled={drsActionBusy}
                                onClick={() =>
                                  void handleResolveLiveDrs("OVERTURNED")
                                }
                                className="inline-flex min-h-[36px] cursor-pointer items-center rounded-xl border border-emerald-500/50 bg-emerald-500/20 px-3 py-1.5 text-xs font-extrabold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
                              >
                                Changes / Overturned
                              </button>
                              <button
                                type="button"
                                disabled={drsActionBusy}
                                onClick={() =>
                                  void handleResolveLiveDrs("UMPIRES_CALL")
                                }
                                className="inline-flex min-h-[36px] cursor-pointer items-center rounded-xl border border-sky-500/50 bg-sky-500/20 px-3 py-1.5 text-xs font-extrabold text-sky-200 hover:bg-sky-500/30 disabled:opacity-50"
                              >
                                Umpire&apos;s Call
                              </button>
                              <button
                                type="button"
                                disabled={drsActionBusy}
                                onClick={() => void handleDismissLiveDrs()}
                                className="inline-flex min-h-[36px] cursor-pointer items-center rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-300 hover:text-white disabled:opacity-50"
                              >
                                Dismiss Banner
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Drawer 1.25: Third Umpire Review Console */}
                  {showThirdUmpireDrawer && (() => {
                    const safeIdx = Math.min(
                      Math.max(0, liveInningsIndex),
                      Math.max(0, scoreInnings.length - 1)
                    );
                    const activeInn = scoreInnings[safeIdx];
                    const activeInnCode =
                      activeInn?.battingTeamCode || selectedMatch.teamACode;
                    const { battingOptions, fieldingOptions } =
                      getRosterOptionsForInnings(activeInnCode);
                    const tu = selectedMatch.thirdUmpireReview;
                    const reasons: Array<{
                      value: ThirdUmpireReviewReason;
                      label: string;
                    }> = [
                      { value: "run_out", label: "Run Out" },
                      { value: "stumped", label: "Stumped" },
                      { value: "caught_fair_catch", label: "Fair Catch" },
                      { value: "lbw", label: "LBW" },
                      { value: "boundary_check", label: "Boundary Check" },
                      { value: "other", label: "Other" },
                    ];

                    return (
                      <div className="space-y-3 rounded-xl border border-rose-500/40 bg-rose-950/15 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="text-[11px] font-black uppercase tracking-wider text-rose-200">
                              Third Umpire Decision Lifecycle
                            </span>
                            <p className="text-[10px] text-slate-400">
                              Broadcast DECISION PENDING live, then commit OUT or
                              NOT OUT directly to scorecard + commentary.
                            </p>
                          </div>
                          {tu && tu.status !== "idle" && (
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase ${
                                tu.status === "pending"
                                  ? "border-rose-400 bg-rose-500/25 text-rose-100"
                                  : tu.verdict === "OUT"
                                    ? "border-rose-400 bg-rose-600 text-white"
                                    : "border-emerald-400 bg-emerald-500 text-slate-950"
                              }`}
                            >
                              {tu.status === "pending"
                                ? "PENDING"
                                : tu.verdict || "RESOLVED"}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {reasons.map((r) => (
                            <button
                              key={r.value}
                              type="button"
                              onClick={() => {
                                setTuReason(r.value);
                                if (r.value === "stumped") {
                                  setTuDismissalType("stumped");
                                } else if (r.value === "caught_fair_catch") {
                                  setTuDismissalType("caught");
                                } else if (r.value === "lbw") {
                                  setTuDismissalType("lbw");
                                } else if (r.value === "run_out") {
                                  setTuDismissalType("run_out");
                                }
                              }}
                              className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-black transition ${
                                tuReason === r.value
                                  ? "border-rose-400 bg-rose-500 text-white"
                                  : "border-slate-700 bg-slate-950 text-slate-300 hover:border-rose-400"
                              }`}
                            >
                              {r.label}
                            </button>
                          ))}
                          <button
                            type="button"
                            disabled={savingThirdUmpire}
                            onClick={() => void handleStartThirdUmpire()}
                            className="ml-auto cursor-pointer rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-black text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                          >
                            {savingThirdUmpire
                              ? "Updating..."
                              : "Send to Third Umpire (Pending)"}
                          </button>
                          {tu && tu.status !== "idle" && (
                            <button
                              type="button"
                              disabled={savingThirdUmpire}
                              onClick={() => void handleClearThirdUmpire()}
                              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-bold text-slate-300 hover:text-white disabled:opacity-50"
                            >
                              Reset
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                          {/* Resolve OUT */}
                          <div className="space-y-2 rounded-xl border border-rose-500/30 bg-slate-950/80 p-3">
                            <div className="text-[11px] font-black uppercase tracking-wider text-rose-300">
                              Resolve Verdict: OUT
                            </div>
                            <div className="grid grid-cols-2 gap-2 text-xs">
                              <select
                                aria-label="Third umpire dismissal type"
                                value={tuDismissalType}
                                onChange={(e) =>
                                  setTuDismissalType(
                                    e.target.value as DismissalType
                                  )
                                }
                                className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-xs text-white"
                              >
                                {DISMISSAL_OPTIONS.filter(
                                  (o) =>
                                    o.value !== "not_out" &&
                                    o.value !== "retired_hurt"
                                ).map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                              <select
                                aria-label="Third umpire dismissed role"
                                value={tuDismissedRole}
                                onChange={(e) =>
                                  setTuDismissedRole(
                                    e.target.value as "striker" | "nonStriker"
                                  )
                                }
                                className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-xs text-white"
                              >
                                <option value="striker">
                                  Striker ({liveStrip.strikerName || "Striker"})
                                </option>
                                <option value="nonStriker">
                                  Non-Striker (
                                  {liveStrip.nonStrikerName || "Non-Striker"})
                                </option>
                              </select>
                              <select
                                aria-label="Third umpire fielder"
                                value={tuFielder}
                                onChange={(e) => setTuFielder(e.target.value)}
                                className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-xs text-white"
                              >
                                <option value="">-- Fielder / Keeper --</option>
                                {fieldingOptions.map((fp) => (
                                  <option key={fp.id} value={fp.name}>
                                    {fp.name}
                                  </option>
                                ))}
                              </select>
                              <select
                                aria-label="Third umpire bowler"
                                value={tuBowler || liveStrip.bowlerName || ""}
                                onChange={(e) => setTuBowler(e.target.value)}
                                className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-xs text-white"
                              >
                                <option value="">-- Bowler --</option>
                                {fieldingOptions.map((fp) => (
                                  <option key={fp.id} value={fp.name}>
                                    {fp.name}
                                  </option>
                                ))}
                              </select>
                              <select
                                aria-label="Third umpire incoming batter"
                                value={tuIncomingBatter}
                                onChange={(e) =>
                                  setTuIncomingBatter(e.target.value)
                                }
                                className="col-span-2 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-xs text-white"
                              >
                                <option value="">
                                  -- Incoming Batter (optional) --
                                </option>
                                {battingOptions.map((bp) => (
                                  <option key={bp.id} value={bp.name}>
                                    {bp.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <button
                              type="button"
                              disabled={savingThirdUmpire}
                              onClick={() =>
                                void handleResolveThirdUmpire("OUT")
                              }
                              className="w-full cursor-pointer rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-black text-white hover:bg-rose-500 disabled:opacity-50"
                            >
                              Verdict: OUT (Commit Wicket)
                            </button>
                          </div>

                          {/* Resolve NOT OUT */}
                          <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-slate-950/80 p-3">
                            <div className="text-[11px] font-black uppercase tracking-wider text-emerald-300">
                              Resolve Verdict: NOT OUT
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {[0, 1, 2, 3, 4, 6].map((rVal) => (
                                <button
                                  key={`tu-r-${rVal}`}
                                  type="button"
                                  onClick={() => setTuRunsAwarded(rVal)}
                                  className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-black ${
                                    tuRunsAwarded === rVal
                                      ? "border-emerald-400 bg-emerald-500 text-slate-950"
                                      : "border-slate-700 bg-slate-900 text-slate-300"
                                  }`}
                                >
                                  {rVal}
                                </button>
                              ))}
                              <input
                                type="number"
                                min={0}
                                max={20}
                                value={tuRunsAwarded}
                                onChange={(e) =>
                                  setTuRunsAwarded(
                                    Math.max(0, Number(e.target.value) || 0)
                                  )
                                }
                                className="w-14 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-center text-xs font-bold text-white"
                              />
                              <select
                                aria-label="Not out delivery kind"
                                value={tuDeliveryKind}
                                onChange={(e) =>
                                  setTuDeliveryKind(
                                    e.target.value as
                                      | "legal"
                                      | "bye"
                                      | "leg_bye"
                                      | "wide"
                                      | "no_ball"
                                  )
                                }
                                className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs text-white"
                              >
                                <option value="legal">Bat / Legal</option>
                                <option value="bye">Byes</option>
                                <option value="leg_bye">Leg Byes</option>
                                <option value="wide">Wide</option>
                                <option value="no_ball">No Ball</option>
                              </select>
                            </div>
                            <button
                              type="button"
                              disabled={savingThirdUmpire}
                              onClick={() =>
                                void handleResolveThirdUmpire("NOT_OUT")
                              }
                              className="w-full cursor-pointer rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                            >
                              Verdict: NOT OUT (Award {tuRunsAwarded} Run
                              {tuRunsAwarded === 1 ? "" : "s"})
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Drawer 1.5: Trigger Celebration (Milestone & Wicket Banner) */}
                  {showCelebrationDrawer && (() => {
                    const activeInn =
                      scoreInnings[Math.max(0, liveInningsIndex)] ??
                      scoreInnings[scoreInnings.length - 1];
                    const squadForSide =
                      celTeamSide === "A" ? teamASquad : teamBSquad;
                    const activeCel = selectedMatch.activeCelebration;
                    const kindChips: Array<{
                      value: MatchCelebrationKind;
                      label: string;
                    }> = [
                      { value: "FIFTY", label: "50" },
                      { value: "CENTURY", label: "100" },
                      { value: "ONE_FIFTY", label: "150" },
                      { value: "DOUBLE_CENTURY", label: "200" },
                      { value: "WICKET", label: "W" },
                      { value: "THREE_FOR", label: "3W" },
                      { value: "FIVE_FOR", label: "5W" },
                      { value: "MILESTONE_NOTE", label: "Custom" },
                    ];
                    return (
                      <div className="space-y-3 rounded-xl border border-purple-500/40 bg-purple-950/15 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="text-[11px] font-black uppercase tracking-wider text-purple-200">
                              Trigger Celebration Banner (Auto-Expires in 1–2 Balls)
                            </span>
                            <p className="text-[10px] text-slate-400">
                              Distinct from DRS. Expires cleanly after{" "}
                              {celDismissAfterBalls} legal ball
                              {celDismissAfterBalls === 1 ? "" : "s"} (or timeout in
                              checkpoints mode).
                            </p>
                          </div>
                          {activeCel && (
                            <span className="rounded-full border border-purple-400/50 bg-purple-500/20 px-2.5 py-0.5 text-[10px] font-bold text-purple-100">
                              Live: {activeCel.kind} • {activeCel.playerName} (
                              {activeCel.dismissAfterBalls ?? 2}b TTL)
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {kindChips.map((chip) => (
                            <button
                              key={chip.value}
                              type="button"
                              onClick={() => setCelKind(chip.value)}
                              className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-black transition ${
                                celKind === chip.value
                                  ? "border-purple-400 bg-purple-500 text-white"
                                  : "border-slate-700 bg-slate-950 text-slate-300 hover:border-purple-400"
                              }`}
                            >
                              {chip.label}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
                          <div>
                            <label className="text-[10px] font-semibold text-slate-400">
                              Team
                            </label>
                            <div className="mt-1 grid grid-cols-2 gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1 text-xs">
                              <button
                                type="button"
                                onClick={() => setCelTeamSide("A")}
                                className={`cursor-pointer rounded py-1 font-bold ${
                                  celTeamSide === "A"
                                    ? "bg-emerald-500 text-slate-950"
                                    : "text-slate-300"
                                }`}
                              >
                                {selectedMatch.teamACode}
                              </button>
                              <button
                                type="button"
                                onClick={() => setCelTeamSide("B")}
                                className={`cursor-pointer rounded py-1 font-bold ${
                                  celTeamSide === "B"
                                    ? "bg-sky-500 text-slate-950"
                                    : "text-slate-300"
                                }`}
                              >
                                {selectedMatch.teamBCode}
                              </button>
                            </div>
                          </div>

                          <div className="lg:col-span-2">
                            <label className="text-[10px] font-semibold text-slate-400">
                              Player
                            </label>
                            <div className="mt-1 flex gap-1.5">
                              <select
                                aria-label="Pick celebration player"
                                value={
                                  squadForSide.some(
                                    (p) => p.name === celPlayerName
                                  )
                                    ? celPlayerName
                                    : ""
                                }
                                onChange={(e) => {
                                  if (e.target.value) {
                                    setCelPlayerName(e.target.value);
                                  }
                                }}
                                className="w-1/2 rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs text-white"
                              >
                                <option value="">-- Squad --</option>
                                {squadForSide.map((p) => (
                                  <option key={p.id} value={p.name}>
                                    {p.name}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                placeholder="Or type player name"
                                value={celPlayerName}
                                onChange={(e) => setCelPlayerName(e.target.value)}
                                className="w-1/2 rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs text-white"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="text-[10px] font-semibold text-slate-400">
                              Stat Line
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. 52* (31) or 3-24"
                              value={celStatLine}
                              onChange={(e) => setCelStatLine(e.target.value)}
                              className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                            />
                          </div>

                          <div>
                            <label className="text-[10px] font-semibold text-slate-400">
                              Over
                            </label>
                            <input
                              type="text"
                              placeholder={activeInn?.overs || "12.4"}
                              value={celOver}
                              onChange={(e) => setCelOver(e.target.value)}
                              className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                            />
                          </div>

                          <div>
                            <label className="text-[10px] font-semibold text-slate-400">
                              Auto-Expire TTL
                            </label>
                            <div className="mt-1 grid grid-cols-2 gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1 text-xs">
                              <button
                                type="button"
                                onClick={() => setCelDismissAfterBalls(1)}
                                className={`cursor-pointer rounded py-1 font-bold ${
                                  celDismissAfterBalls === 1
                                    ? "bg-purple-500 text-white"
                                    : "text-slate-300"
                                }`}
                              >
                                1 ball
                              </button>
                              <button
                                type="button"
                                onClick={() => setCelDismissAfterBalls(2)}
                                className={`cursor-pointer rounded py-1 font-bold ${
                                  celDismissAfterBalls === 2
                                    ? "bg-purple-500 text-white"
                                    : "text-slate-300"
                                }`}
                              >
                                2 balls
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <input
                            type="text"
                            placeholder="Optional subtext (e.g. 6x4, 2x6 • Strike Rate 167.7)"
                            value={celSubtext}
                            onChange={(e) => setCelSubtext(e.target.value)}
                            className="min-w-[220px] flex-1 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                          />
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={savingCelebration}
                              onClick={() => void handleFireCelebration()}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-purple-500 px-3.5 py-1.5 text-xs font-black text-white hover:bg-purple-400 disabled:opacity-50"
                            >
                              {savingCelebration ? "Firing..." : "Fire Banner"}
                            </button>
                            <button
                              type="button"
                              disabled={
                                savingCelebration ||
                                !selectedMatch.activeCelebration
                              }
                              onClick={() => void handleClearCelebration()}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-bold text-slate-300 hover:border-slate-500 disabled:opacity-40"
                            >
                              Clear Banner
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Drawer 2: Active Substitutes & Log Catch Dropped Card */}
                  {showFieldingDrawer && (() => {
                    const safeIdx = Math.min(
                      Math.max(0, liveInningsIndex),
                      Math.max(0, scoreInnings.length - 1)
                    );
                    const activeInn = scoreInnings[safeIdx];
                    const activeInnCode =
                      activeInn?.battingTeamCode || selectedMatch.teamACode;
                    const {
                      battingOptions,
                      fieldingOptions,
                      substituteOptions,
                    } = getRosterOptionsForInnings(activeInnCode);
                    const subPoolNames = substituteOptions.map((p) => p.name);
                    const dropSubPool = new Set([
                      ...subPoolNames.map((s) => s.toLowerCase()),
                      ...activeSubstituteFielders.map((s) => s.toLowerCase()),
                    ]);
                    return (
                      <div className="space-y-3 rounded-xl border border-rose-500/30 bg-rose-950/10 p-3.5">
                        {/* Active Substitutes on Field Strip */}
                        <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/75 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                              Active Substitutes on Field (
                              {activeSubstituteFielders.length})
                            </span>
                            <span className="text-[10px] text-slate-400">
                              Tap bench players or add a sub so they stay 1-click away
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {subPoolNames.map((name) => {
                              const isOn = activeSubstituteFielders.some(
                                (n) => n.toLowerCase() === name.toLowerCase()
                              );
                              return (
                                <button
                                  key={`sub-pill-${name}`}
                                  type="button"
                                  onClick={() =>
                                    toggleActiveSubstituteFielder(name)
                                  }
                                  className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition ${
                                    isOn
                                      ? "border-amber-400 bg-amber-500/25 text-amber-200"
                                      : "border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500 hover:text-white"
                                  }`}
                                >
                                  {name} {isOn ? "✓ (sub)" : "+ sub"}
                                </button>
                              );
                            })}
                            {activeSubstituteFielders
                              .filter(
                                (n) =>
                                  !subPoolNames.some(
                                    (sp) => sp.toLowerCase() === n.toLowerCase()
                                  )
                              )
                              .map((customName) => (
                                <button
                                  key={`sub-custom-${customName}`}
                                  type="button"
                                  onClick={() =>
                                    toggleActiveSubstituteFielder(customName)
                                  }
                                  className="cursor-pointer rounded-full border border-amber-400 bg-amber-500/25 px-2.5 py-0.5 text-[11px] font-bold text-amber-200"
                                >
                                  {customName} ✓ (sub)
                                </button>
                              ))}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <input
                              type="text"
                              placeholder="Add unlisted substitute fielder..."
                              value={subCustomInput}
                              onChange={(e) => setSubCustomInput(e.target.value)}
                              className="min-w-[180px] flex-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs text-white"
                            />
                            <button
                              type="button"
                              onClick={addCustomSubstituteFielder}
                              className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25"
                            >
                              + Add Sub On Field
                            </button>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-xs font-black uppercase tracking-wider text-rose-300">
                              Log Catch Dropped ({droppedCatches.length})
                            </div>
                            <p className="text-[11px] text-slate-400">
                              Record dropped chances (including substitute
                              fielders) and push live commentary automatically.
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={savingDropCatch}
                            onClick={() => void handleLogDroppedCatch()}
                            className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-1.5 text-xs font-black text-white hover:bg-rose-400 disabled:opacity-50"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            {savingDropCatch
                              ? "Logging Drop..."
                              : "Log Catch Dropped"}
                          </button>
                        </div>

                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between">
                              <label className="text-[10px] font-semibold text-slate-400">
                                Fielder *
                              </label>
                              <label className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-bold text-amber-300">
                                <input
                                  type="checkbox"
                                  checked={dropFielderIsSub}
                                  onChange={(e) =>
                                    setDropFielderIsSub(e.target.checked)
                                  }
                                  className="h-3 w-3 accent-amber-400"
                                />
                                Sub (sub)
                              </label>
                            </div>
                            <select
                              value={dropFielderName}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDropFielderName(val);
                                setDropFielderIsSub(
                                  dropSubPool.has(val.toLowerCase())
                                );
                              }}
                              className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs text-white"
                            >
                              <option value="">-- Select Fielder --</option>
                              <optgroup label="Playing XI">
                                {fieldingOptions.map((fp) => (
                                  <option key={`dc-xi-${fp.id}`} value={fp.name}>
                                    {fp.name}
                                  </option>
                                ))}
                              </optgroup>
                              {activeSubstituteFielders.length > 0 && (
                                <optgroup label="Active Substitutes on Field">
                                  {activeSubstituteFielders.map((n) => (
                                    <option key={`dc-act-${n}`} value={n}>
                                      {n} (sub)
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              {substituteOptions.length > 0 && (
                                <optgroup label="Substitute / Squad Pool">
                                  {substituteOptions.map((sp) => (
                                    <option
                                      key={`dc-sub-${sp.id}`}
                                      value={sp.name}
                                    >
                                      {sp.name} (sub)
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                            </select>
                            <input
                              type="text"
                              placeholder="Or type fielder name..."
                              value={dropFielderName}
                              onChange={(e) =>
                                setDropFielderName(e.target.value)
                              }
                              className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-1 text-[11px] text-white"
                            />
                          </div>

                          <div>
                            <label className="text-[10px] font-semibold text-slate-400">
                              Batter
                            </label>
                            <select
                              value={
                                dropBatterName || liveStrip.strikerName || ""
                              }
                              onChange={(e) =>
                                setDropBatterName(e.target.value)
                              }
                              className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs text-white"
                            >
                              <option value="">-- Striker --</option>
                              {battingOptions.map((bp) => (
                                <option key={`dc-b-${bp.id}`} value={bp.name}>
                                  {bp.name}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="text-[10px] font-semibold text-slate-400">
                              Bowler
                            </label>
                            <select
                              value={
                                dropBowlerName || liveStrip.bowlerName || ""
                              }
                              onChange={(e) =>
                                setDropBowlerName(e.target.value)
                              }
                              className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs text-white"
                            >
                              <option value="">-- Bowler --</option>
                              {fieldingOptions.map((fp) => (
                                <option key={`dc-bw-${fp.id}`} value={fp.name}>
                                  {fp.name}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="text-[10px] font-semibold text-slate-400">
                              Over
                            </label>
                            <input
                              type="text"
                              placeholder={
                                activeInn?.overs || commOverInput || "14.3"
                              }
                              value={dropOver}
                              onChange={(e) => setDropOver(e.target.value)}
                              className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 font-mono text-xs text-white"
                            />
                          </div>

                          <div>
                            <label className="text-[10px] font-semibold text-slate-400">
                              Runs on Chance
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={6}
                              value={dropRunsOnChance}
                              onChange={(e) =>
                                setDropRunsOnChance(Number(e.target.value) || 0)
                              }
                              className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-center text-xs font-bold text-white"
                            />
                          </div>
                        </div>

                        {droppedCatches.length > 0 && (
                          <div className="space-y-1.5 pt-1">
                            {droppedCatches.map((dc) => (
                              <div
                                key={dc.id}
                                className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/80 px-2.5 py-1.5 text-xs"
                              >
                                <div className="min-w-0">
                                  <span className="mr-2 font-mono font-black text-rose-300">
                                    {dc.over} ov
                                  </span>
                                  <span className="font-bold text-white">
                                    {dc.fielderName}
                                    {dc.isSubstitute ? " (sub)" : ""}
                                  </span>{" "}
                                  <span className="text-slate-400">
                                    dropped {dc.batterName || "batter"}
                                    {dc.bowlerName ? ` off ${dc.bowlerName}` : ""}
                                    {dc.runsOnChance
                                      ? ` (${dc.runsOnChance} run${dc.runsOnChance === 1 ? "" : "s"})`
                                      : ""}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  aria-label="Remove dropped catch"
                                  onClick={() =>
                                    void handleDeleteDroppedCatch(dc.id)
                                  }
                                  className="shrink-0 text-slate-500 hover:text-rose-300"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* STEP 3: MORE (SCORECARD & META) */}
              {deskSubTab === "more" && (
                <div className="space-y-5">
                  {selectedMatch && (
                    <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/75 p-4 sm:p-5">
                      {/* Awards (MoM / MoS) & Next Series Prompt — right at top of Tab 3 */}
                      {(() => {
                        const liveAvatarLookup =
                          buildMatchPlayerAvatarLookup(selectedMatch);
                        const sameSeriesMatches = matches.filter(
                          (m) =>
                            getMatchSeriesSlug(m) ===
                              getMatchSeriesSlug(selectedMatch) &&
                            (m.format ?? "").toUpperCase() ===
                              (selectedMatch.format ?? "").toUpperCase()
                        );
                        const effectiveMatchNum =
                          Number.parseInt(scoreMatchNumber, 10) ||
                          selectedMatch.matchNumber ||
                          undefined;
                        const effectiveSeriesLen =
                          Number.parseInt(scoreSeriesLength, 10) ||
                          selectedMatch.seriesLength ||
                          undefined;
                        const evalMatch: CricketMatchDoc = {
                          ...selectedMatch,
                          status: scoreStatus,
                          innings: scoreInnings,
                          ...(effectiveMatchNum
                            ? { matchNumber: effectiveMatchNum }
                            : {}),
                          ...(effectiveSeriesLen
                            ? { seriesLength: effectiveSeriesLen }
                            : {}),
                          ...(scoreForceFinale ? { isSeriesFinale: true } : {}),
                        };
                        const seriesState = computeNextSeriesState(
                          evalMatch,
                          matches
                        );
                        const showPots =
                          seriesState.isFinale || scoreForceFinale;
                        const showNextSeriesBanner =
                          seriesState.promptNextSeries &&
                          seriesState.nextSeriesDefaults &&
                          !dismissedNextSeriesIds[selectedMatch.id];
                        const motmResolvedAvatar =
                          scoreMotmAvatar.trim() ||
                          liveAvatarLookup.resolve(scorePotm);
                        const potsResolvedAvatar =
                          scorePotsAvatar.trim() ||
                          liveAvatarLookup.resolve(scorePotsName);

                        const handleCreateNextSeries = async () => {
                          if (!db || !seriesState.nextSeriesDefaults) return;
                          const d = seriesState.nextSeriesDefaults;
                          setCreatingNextSeries(true);
                          setNotice(null);
                          try {
                            const startDate = new Date(
                              Date.now() + 7 * 24 * 60 * 60 * 1000
                            );
                            const isoStart = `${startDate.getFullYear()}-${String(startDate.getMonth() + 1).padStart(2, "0")}-${String(startDate.getDate()).padStart(2, "0")}T19:00`;
                            const res = await createBatchSeriesFixtures(db, {
                              seriesName: d.seriesName,
                              format: d.format,
                              gender: d.gender,
                              teamACode: d.teamACode,
                              teamAName: d.teamAName,
                              teamBCode: d.teamBCode,
                              teamBName: d.teamBName,
                              startTimeInput: isoStart,
                              matchCount: d.seriesLength,
                              intervalDays: 2,
                              venues: [selectedMatch.venue || "TBA"],
                              isIndiaMatch: d.isIndiaMatch,
                              replaceExistingInSeries: false,
                            });
                            setDismissedNextSeriesIds((prev) => ({
                              ...prev,
                              [selectedMatch.id]: true,
                            }));
                            setNotice({
                              kind: "success",
                              text: `Created next series "${d.seriesName}" (${res.createdCount} ${d.format} fixture${res.createdCount === 1 ? "" : "s"}, Match 1 of ${d.seriesLength}).`,
                            });
                          } catch (err) {
                            setNotice({
                              kind: "error",
                              text:
                                err instanceof Error
                                  ? err.message
                                  : "Failed to create next series.",
                            });
                          } finally {
                            setCreatingNextSeries(false);
                          }
                        };

                        return (
                          <div className="space-y-3 border-b border-slate-800 pb-4">
                            {showNextSeriesBanner &&
                              seriesState.nextSeriesDefaults && (
                                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/55 bg-gradient-to-r from-emerald-950/65 via-slate-900 to-amber-950/35 p-4 text-xs">
                                  <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="rounded bg-emerald-400 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-950">
                                        Series Complete
                                      </span>
                                      <span className="text-sm font-black text-white">
                                        Start Next Series?
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-emerald-100/90">
                                      Prefilled:{" "}
                                      <strong>
                                        {seriesState.nextSeriesDefaults.seriesName}
                                      </strong>{" "}
                                      • {seriesState.nextSeriesDefaults.teamACode}{" "}
                                      vs{" "}
                                      {seriesState.nextSeriesDefaults.teamBCode} •{" "}
                                      {seriesState.nextSeriesDefaults.format} •
                                      Match 1 of{" "}
                                      {seriesState.nextSeriesDefaults.seriesLength}
                                    </p>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      disabled={creatingNextSeries}
                                      onClick={() => void handleCreateNextSeries()}
                                      className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-400 px-3.5 py-1.5 text-xs font-black text-slate-950 hover:bg-emerald-300 disabled:opacity-50"
                                    >
                                      <Plus className="h-3.5 w-3.5" />
                                      {creatingNextSeries
                                        ? "Creating..."
                                        : "Create Next Series"}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDismissedNextSeriesIds((prev) => ({
                                          ...prev,
                                          [selectedMatch.id]: true,
                                        }))
                                      }
                                      className="inline-flex min-h-[36px] cursor-pointer items-center rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-300 hover:border-slate-500 hover:text-white"
                                    >
                                      Dismiss
                                    </button>
                                  </div>
                                </div>
                              )}

                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 text-[11px]">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-black uppercase tracking-wider text-amber-300">
                                  Awards (MoM / MoS)
                                </span>
                                <input
                                  type="number"
                                  min={1}
                                  max={15}
                                  value={scoreMatchNumber}
                                  onChange={(e) =>
                                    setScoreMatchNumber(e.target.value)
                                  }
                                  placeholder={`Match # (${seriesState.matchNumber})`}
                                  className="w-24 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs text-white"
                                />
                                <span className="text-slate-500">of</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={15}
                                  value={scoreSeriesLength}
                                  onChange={(e) =>
                                    setScoreSeriesLength(e.target.value)
                                  }
                                  placeholder={`Len (${seriesState.seriesLength})`}
                                  className="w-24 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs text-white"
                                />
                                {seriesState.isFinale && (
                                  <span className="rounded-full border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 text-[10px] font-black uppercase text-amber-200">
                                    Series Finale
                                  </span>
                                )}
                              </div>
                              <label className="inline-flex cursor-pointer items-center gap-1.5 font-bold text-amber-200">
                                <input
                                  type="checkbox"
                                  checked={scoreForceFinale}
                                  onChange={(e) =>
                                    setScoreForceFinale(e.target.checked)
                                  }
                                  className="h-3.5 w-3.5 accent-amber-400"
                                />
                                Enable Man of the Series (Override)
                              </label>
                            </div>

                            <div
                              className={`grid grid-cols-1 gap-3 ${
                                showPots ? "lg:grid-cols-2" : ""
                              }`}
                            >
                              {(() => {
                                const teamAOptions = Array.from(
                                  new Map(
                                    [
                                      ...(selectedMatch.teamASquadPool ?? []),
                                      ...(selectedMatch.teamASquad ?? []),
                                      ...teamASquad,
                                    ]
                                      .filter((p) => p.name?.trim())
                                      .map((p) => [
                                        p.name.trim().toLowerCase(),
                                        p.name.trim(),
                                      ])
                                  ).values()
                                ).sort((a, b) => a.localeCompare(b));
                                const teamBOptions = Array.from(
                                  new Map(
                                    [
                                      ...(selectedMatch.teamBSquadPool ?? []),
                                      ...(selectedMatch.teamBSquad ?? []),
                                      ...teamBSquad,
                                    ]
                                      .filter((p) => p.name?.trim())
                                      .map((p) => [
                                        p.name.trim().toLowerCase(),
                                        p.name.trim(),
                                      ])
                                  ).values()
                                ).sort((a, b) => a.localeCompare(b));
                                const findTeamForPlayer = (name: string) => {
                                  const lower = name.trim().toLowerCase();
                                  if (!lower) return "";
                                  if (
                                    teamAOptions.some(
                                      (n) => n.toLowerCase() === lower
                                    )
                                  ) {
                                    return selectedMatch.teamACode;
                                  }
                                  if (
                                    teamBOptions.some(
                                      (n) => n.toLowerCase() === lower
                                    )
                                  ) {
                                    return selectedMatch.teamBCode;
                                  }
                                  return "";
                                };
                                const motmInList =
                                  !scorePotm.trim() ||
                                  teamAOptions.some(
                                    (n) =>
                                      n.toLowerCase() ===
                                      scorePotm.trim().toLowerCase()
                                  ) ||
                                  teamBOptions.some(
                                    (n) =>
                                      n.toLowerCase() ===
                                      scorePotm.trim().toLowerCase()
                                  );
                                const potsInList =
                                  !scorePotsName.trim() ||
                                  teamAOptions.some(
                                    (n) =>
                                      n.toLowerCase() ===
                                      scorePotsName.trim().toLowerCase()
                                  ) ||
                                  teamBOptions.some(
                                    (n) =>
                                      n.toLowerCase() ===
                                      scorePotsName.trim().toLowerCase()
                                  );

                                return (
                                  <>
                                    {/* Man of the Match */}
                                    <div className="space-y-2.5 rounded-xl border border-amber-500/35 bg-amber-950/15 p-3.5">
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2.5">
                                          {motmResolvedAvatar ? (
                                            // eslint-disable-next-line @next/next/no-img-element
                                            <img
                                              src={motmResolvedAvatar}
                                              alt={scorePotm || "MoM"}
                                              className="h-10 w-10 shrink-0 rounded-full border border-amber-400/60 bg-slate-900 object-cover object-top"
                                            />
                                          ) : (
                                            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-amber-400/50 bg-amber-500/20 text-[11px] font-black text-amber-100">
                                              {getPlayerInitials(scorePotm)}
                                            </span>
                                          )}
                                          <div>
                                            <label className="inline-flex items-center gap-1 text-[11px] font-black uppercase tracking-wider text-amber-300">
                                              <Award className="h-3.5 w-3.5" />
                                              Man of the Match (MoM)
                                            </label>
                                            <p className="text-[10px] text-slate-400">
                                              Squad picker • auto photo &amp; team
                                            </p>
                                          </div>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (!scorePotm.trim()) return;
                                            const mc =
                                              prefillMatchContributionFromScorecard(
                                                evalMatch,
                                                scorePotm
                                              );
                                            if (mc) setScoreMotmMatchContrib(mc);
                                          }}
                                          className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 py-1 text-[10px] font-bold text-amber-200 hover:bg-amber-500/25"
                                        >
                                          Prefill Match Stats
                                        </button>
                                      </div>

                                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                                        <select
                                          aria-label="Select Man of the Match player"
                                          value={scorePotm}
                                          onChange={(e) => {
                                            const picked = e.target.value;
                                            setScorePotm(picked);
                                            const team =
                                              findTeamForPlayer(picked);
                                            if (team) setScoreMotmTeam(team);
                                            setScoreMotmAvatar("");
                                          }}
                                          className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white sm:col-span-2"
                                        >
                                          <option value="">
                                            -- Select Player --
                                          </option>
                                          {!motmInList && (
                                            <option value={scorePotm}>
                                              {scorePotm} (Custom)
                                            </option>
                                          )}
                                          {teamAOptions.length > 0 && (
                                            <optgroup
                                              label={`${selectedMatch.teamACode} (${teamAOptions.length})`}
                                            >
                                              {teamAOptions.map((n) => (
                                                <option
                                                  key={`mom-a-${n}`}
                                                  value={n}
                                                >
                                                  {n}
                                                </option>
                                              ))}
                                            </optgroup>
                                          )}
                                          {teamBOptions.length > 0 && (
                                            <optgroup
                                              label={`${selectedMatch.teamBCode} (${teamBOptions.length})`}
                                            >
                                              {teamBOptions.map((n) => (
                                                <option
                                                  key={`mom-b-${n}`}
                                                  value={n}
                                                >
                                                  {n}
                                                </option>
                                              ))}
                                            </optgroup>
                                          )}
                                        </select>
                                        <select
                                          aria-label="Man of the Match team"
                                          value={scoreMotmTeam}
                                          onChange={(e) =>
                                            setScoreMotmTeam(e.target.value)
                                          }
                                          className="rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs text-white"
                                        >
                                          <option value="">Team</option>
                                          <option value={selectedMatch.teamACode}>
                                            {selectedMatch.teamACode}
                                          </option>
                                          <option value={selectedMatch.teamBCode}>
                                            {selectedMatch.teamBCode}
                                          </option>
                                        </select>
                                      </div>

                                      <input
                                        type="text"
                                        value={scoreMotmMatchContrib}
                                        onChange={(e) =>
                                          setScoreMotmMatchContrib(
                                            e.target.value
                                          )
                                        }
                                        placeholder="Match Contribution (e.g. 172* (157) • 22x4, 3x6)"
                                        className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                                      />

                                      <details className="text-[11px] text-slate-400">
                                        <summary className="cursor-pointer select-none font-semibold hover:text-amber-200">
                                          Override Photo URL (optional)
                                        </summary>
                                        <input
                                          type="text"
                                          value={scoreMotmAvatar}
                                          onChange={(e) =>
                                            setScoreMotmAvatar(e.target.value)
                                          }
                                          placeholder="Leave blank to use squad photo automatically"
                                          className="mt-1.5 w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-[11px] text-slate-200"
                                        />
                                      </details>
                                    </div>

                                    {/* Man of the Series (Series Finale / Override only) */}
                                    {showPots && (
                                      <div className="space-y-2.5 rounded-xl border border-indigo-400/40 bg-indigo-950/20 p-3.5">
                                        <div className="flex items-center justify-between gap-2">
                                          <div className="flex items-center gap-2.5">
                                            {potsResolvedAvatar ? (
                                              // eslint-disable-next-line @next/next/no-img-element
                                              <img
                                                src={potsResolvedAvatar}
                                                alt={scorePotsName || "MoS"}
                                                className="h-10 w-10 shrink-0 rounded-full border border-indigo-400/60 bg-slate-900 object-cover object-top"
                                              />
                                            ) : (
                                              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-indigo-400/50 bg-indigo-500/20 text-[11px] font-black text-indigo-100">
                                                {getPlayerInitials(
                                                  scorePotsName
                                                )}
                                              </span>
                                            )}
                                            <div>
                                              <label className="inline-flex items-center gap-1 text-[11px] font-black uppercase tracking-wider text-indigo-200">
                                                <Trophy className="h-3.5 w-3.5 text-amber-300" />
                                                Man of the Series (MoS)
                                              </label>
                                              <p className="text-[10px] text-slate-400">
                                                Squad picker • auto photo &amp; team
                                              </p>
                                            </div>
                                          </div>
                                          <div className="flex items-center gap-1.5">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                if (!scorePotsName.trim())
                                                  return;
                                                const sc =
                                                  prefillSeriesContributionFromMatches(
                                                    sameSeriesMatches,
                                                    scorePotsName
                                                  );
                                                if (sc)
                                                  setScorePotsSeriesContrib(sc);
                                              }}
                                              className="rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-2 py-1 text-[10px] font-bold text-indigo-100 hover:bg-indigo-500/25"
                                            >
                                              Prefill Series Stats
                                            </button>
                                            {scorePotsName && (
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setScorePotsName("");
                                                  setScorePotsTeam("");
                                                  setScorePotsAvatar("");
                                                  setScorePotsMatchContrib("");
                                                  setScorePotsSeriesContrib("");
                                                }}
                                                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-bold text-slate-300 hover:text-rose-300"
                                              >
                                                Clear
                                              </button>
                                            )}
                                          </div>
                                        </div>

                                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                                          <select
                                            aria-label="Select Man of the Series player"
                                            value={scorePotsName}
                                            onChange={(e) => {
                                              const picked = e.target.value;
                                              setScorePotsName(picked);
                                              const team =
                                                findTeamForPlayer(picked);
                                              if (team) setScorePotsTeam(team);
                                              setScorePotsAvatar("");
                                            }}
                                            className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white sm:col-span-2"
                                          >
                                            <option value="">
                                              -- Select Player --
                                            </option>
                                            {!potsInList && (
                                              <option value={scorePotsName}>
                                                {scorePotsName} (Custom)
                                              </option>
                                            )}
                                            {teamAOptions.length > 0 && (
                                              <optgroup
                                                label={`${selectedMatch.teamACode} (${teamAOptions.length})`}
                                              >
                                                {teamAOptions.map((n) => (
                                                  <option
                                                    key={`mos-a-${n}`}
                                                    value={n}
                                                  >
                                                    {n}
                                                  </option>
                                                ))}
                                              </optgroup>
                                            )}
                                            {teamBOptions.length > 0 && (
                                              <optgroup
                                                label={`${selectedMatch.teamBCode} (${teamBOptions.length})`}
                                              >
                                                {teamBOptions.map((n) => (
                                                  <option
                                                    key={`mos-b-${n}`}
                                                    value={n}
                                                  >
                                                    {n}
                                                  </option>
                                                ))}
                                              </optgroup>
                                            )}
                                          </select>
                                          <select
                                            aria-label="Man of the Series team"
                                            value={scorePotsTeam}
                                            onChange={(e) =>
                                              setScorePotsTeam(e.target.value)
                                            }
                                            className="rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs text-white"
                                          >
                                            <option value="">Team</option>
                                            <option
                                              value={selectedMatch.teamACode}
                                            >
                                              {selectedMatch.teamACode}
                                            </option>
                                            <option
                                              value={selectedMatch.teamBCode}
                                            >
                                              {selectedMatch.teamBCode}
                                            </option>
                                          </select>
                                        </div>

                                        <input
                                          type="text"
                                          value={scorePotsSeriesContrib}
                                          onChange={(e) =>
                                            setScorePotsSeriesContrib(
                                              e.target.value
                                            )
                                          }
                                          placeholder="Full-Series Contribution (e.g. 320 runs in 3 matches • HS 179)"
                                          className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                                        />

                                        <details className="text-[11px] text-slate-400">
                                          <summary className="cursor-pointer select-none font-semibold hover:text-indigo-200">
                                            Override Photo URL (optional)
                                          </summary>
                                          <input
                                            type="text"
                                            value={scorePotsAvatar}
                                            onChange={(e) =>
                                              setScorePotsAvatar(e.target.value)
                                            }
                                            placeholder="Leave blank to use squad photo automatically"
                                            className="mt-1.5 w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-[11px] text-slate-200"
                                          />
                                        </details>
                                      </div>
                                    )}
                                  </>
                                );
                              })()}
                            </div>

                            <div>
                              <label className="text-[11px] font-semibold text-slate-400">
                                Key Overs / Highlights
                              </label>
                              <input
                                type="text"
                                value={scoreBallByBall}
                                onChange={(e) =>
                                  setScoreBallByBall(e.target.value)
                                }
                                placeholder="e.g. PP1: 58/1 • Kohli 50 off 44 • Bumrah 3/31"
                                className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                              />
                            </div>
                          </div>
                        );
                      })()}

                      {/* Auto-Sync Scorecard Tables Bar (FOW / Powerplays / Partnerships) */}
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 text-[11px]">
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="font-black uppercase tracking-wider text-slate-400">
                            Auto-Sync Derived Tables:
                          </span>
                          <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-amber-200">
                            <input
                              type="checkbox"
                              checked={autoSyncFow}
                              onChange={(e) => setAutoSyncFow(e.target.checked)}
                              className="h-3.5 w-3.5 accent-emerald-500"
                            />
                            FOW ({autoSyncFow ? "Auto" : "Manual"})
                          </label>
                          <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-emerald-200">
                            <input
                              type="checkbox"
                              checked={autoSyncPowerplays}
                              onChange={(e) =>
                                setAutoSyncPowerplays(e.target.checked)
                              }
                              className="h-3.5 w-3.5 accent-emerald-500"
                            />
                            Powerplays ({autoSyncPowerplays ? "Auto" : "Manual"})
                          </label>
                          <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-purple-200">
                            <input
                              type="checkbox"
                              checked={autoSyncPartnerships}
                              onChange={(e) =>
                                setAutoSyncPartnerships(e.target.checked)
                              }
                              className="h-3.5 w-3.5 accent-emerald-500"
                            />
                            Partnerships (
                            {autoSyncPartnerships ? "Auto" : "Manual"})
                          </label>
                        </div>
                        {scoreInnings.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setAutoSyncFow(true);
                              setAutoSyncPowerplays(true);
                              setAutoSyncPartnerships(true);
                              setScoreInnings((prev) =>
                                prev.map((inn) =>
                                  applyDerivedSectionsLocal(inn, {
                                    fow: true,
                                    powerplays: true,
                                    partnerships: true,
                                  })
                                )
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Sync All Now
                          </button>
                        )}
                      </div>

                      {/* DRS Reviews + Match Officials */}
                      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                        <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/75 p-3 lg:col-span-4">
                          <div className="text-[11px] font-black uppercase tracking-wider text-amber-300">
                            DRS Reviews Left
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-xs">
                            <div>
                              <label className="text-[10px] text-slate-400">
                                {selectedMatch.teamACode} Left
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={5}
                                value={drsReviews.teamA}
                                onChange={(e) =>
                                  setDrsReviews((d) => ({
                                    ...d,
                                    teamA: Number(e.target.value) || 0,
                                  }))
                                }
                                className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-center font-bold text-white"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] text-slate-400">
                                {selectedMatch.teamBCode} Left
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={5}
                                value={drsReviews.teamB}
                                onChange={(e) =>
                                  setDrsReviews((d) => ({
                                    ...d,
                                    teamB: Number(e.target.value) || 0,
                                  }))
                                }
                                className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-center font-bold text-white"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] text-slate-400">
                                Per Team
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={5}
                                value={drsReviews.totalPerTeam ?? 2}
                                onChange={(e) =>
                                  setDrsReviews((d) => ({
                                    ...d,
                                    totalPerTeam: Number(e.target.value) || 2,
                                  }))
                                }
                                className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-center text-slate-300"
                              />
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-800 bg-slate-950/75 p-3 sm:grid-cols-3 lg:col-span-8">
                          <input
                            type="text"
                            placeholder="On-field Umpires..."
                            value={matchOfficials.umpires ?? ""}
                            onChange={(e) =>
                              setMatchOfficials((o) => ({
                                ...o,
                                umpires: e.target.value,
                              }))
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                          />
                          <input
                            type="text"
                            placeholder="TV Umpire..."
                            value={matchOfficials.tvUmpire ?? ""}
                            onChange={(e) =>
                              setMatchOfficials((o) => ({
                                ...o,
                                tvUmpire: e.target.value,
                              }))
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                          />
                          <input
                            type="text"
                            placeholder="Match Referee..."
                            value={matchOfficials.referee ?? ""}
                            onChange={(e) =>
                              setMatchOfficials((o) => ({
                                ...o,
                                referee: e.target.value,
                              }))
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                          />
                          <input
                            type="text"
                            placeholder="Pitch Report..."
                            value={matchOfficials.pitchReport ?? ""}
                            onChange={(e) =>
                              setMatchOfficials((o) => ({
                                ...o,
                                pitchReport: e.target.value,
                              }))
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-white sm:col-span-2"
                          />
                          <input
                            type="text"
                            placeholder="Weather..."
                            value={matchOfficials.weather ?? ""}
                            onChange={(e) =>
                              setMatchOfficials((o) => ({
                                ...o,
                                weather: e.target.value,
                              }))
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                          />
                        </div>
                      </div>

                      {/* Commentary Composer + Feed + External Feed Sync */}
                      <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/75 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-[11px] font-black uppercase tracking-wider text-emerald-300">
                            Live Commentary Feed ({commentaryFeed.length} Desk •{" "}
                            {selectedMatch.externalCommentary?.length ?? 0} Synced)
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={syncingFeed}
                              onClick={() =>
                                void handleSyncExternalCommentary("provider")
                              }
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-indigo-400/50 bg-indigo-500/20 px-2.5 py-1 text-[10px] font-black text-indigo-100 hover:bg-indigo-500/30 disabled:opacity-50"
                            >
                              <RefreshCw
                                className={`h-3 w-3 ${syncingFeed ? "animate-spin" : ""}`}
                              />
                              Sync Feed
                            </button>
                            {(selectedMatch.externalCommentary?.length ?? 0) >
                              0 && (
                              <button
                                type="button"
                                disabled={syncingFeed}
                                onClick={() =>
                                  void handleClearExternalCommentary()
                                }
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-bold text-slate-300 hover:border-rose-400 hover:text-rose-200 disabled:opacity-50"
                              >
                                Clear Synced
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="rounded-lg border border-indigo-500/25 bg-indigo-950/15 p-2.5 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              placeholder="Source label (e.g. Live Match Wire)"
                              value={extSourceLabel}
                              onChange={(e) =>
                                setExtSourceLabel(e.target.value)
                              }
                              className="min-w-[160px] flex-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs text-white"
                            />
                            <select
                              aria-label="Synced feed innings"
                              value={extFeedInnIdx}
                              onChange={(e) =>
                                setExtFeedInnIdx(Number(e.target.value) || 0)
                              }
                              className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs text-slate-200"
                            >
                              <option value={0}>Inn 1</option>
                              <option value={1}>Inn 2</option>
                              <option value={2}>Inn 3</option>
                              <option value={3}>Inn 4</option>
                            </select>
                            <button
                              type="button"
                              disabled={syncingFeed || !extRawFeedLines.trim()}
                              onClick={() =>
                                void handleSyncExternalCommentary("payload")
                              }
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-indigo-500 px-3 py-1 text-[11px] font-black text-white hover:bg-indigo-400 disabled:opacity-40"
                            >
                              Push Feed Lines
                            </button>
                          </div>
                          <textarea
                            rows={2}
                            placeholder="Paste external feed lines (one per line, e.g. `14.2 | Bumrah to Kohli, FOUR!`) and click Push Feed Lines..."
                            value={extRawFeedLines}
                            onChange={(e) =>
                              setExtRawFeedLines(e.target.value)
                            }
                            className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                          />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="text"
                            placeholder="Over (14.3)"
                            value={commOverInput}
                            onChange={(e) => setCommOverInput(e.target.value)}
                            className="w-20 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-white"
                          />
                          <select
                            value={commKindInput}
                            onChange={(e) =>
                              setCommKindInput(
                                e.target.value as MatchCommentaryKind
                              )
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-xs text-amber-200"
                          >
                            <option value="ball">Ball</option>
                            <option value="over">Over Summary</option>
                            <option value="wicket">Wicket</option>
                            <option value="milestone">Milestone</option>
                            <option value="drs">DRS</option>
                            <option value="note">Note</option>
                          </select>
                          <input
                            type="text"
                            placeholder="Write commentary line..."
                            value={commTextInput}
                            onChange={(e) => setCommTextInput(e.target.value)}
                            className="min-w-[200px] flex-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={handleAddCommentaryEntry}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Add Line
                          </button>
                        </div>

                        {commentaryFeed.length > 0 && (
                          <div className="max-h-44 space-y-1.5 overflow-y-auto pt-1">
                            {commentaryFeed.map((c, ci) => (
                              <div
                                key={c.id}
                                className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/75 px-2.5 py-1.5 text-xs"
                              >
                                <div className="min-w-0">
                                  <span className="mr-2 font-mono font-black text-amber-300">
                                    {c.over}
                                  </span>
                                  <span className="mr-2 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-300">
                                    {c.kind}
                                  </span>
                                  <span className="text-slate-200">{c.text}</span>
                                </div>
                                <button
                                  type="button"
                                  aria-label="Remove commentary entry"
                                  onClick={() =>
                                    setCommentaryFeed((prev) =>
                                      prev.filter((_, idx) => idx !== ci)
                                    )
                                  }
                                  className="shrink-0 text-slate-500 hover:text-rose-300"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Add Innings + Save Snapshot */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={
                              selectedMatch.format !== "Test" &&
                              scoreInnings.length >= 2
                            }
                            onClick={() => handleAddInnings("A")}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Add {selectedMatch.teamACode} Innings
                          </button>
                          <button
                            type="button"
                            disabled={
                              selectedMatch.format !== "Test" &&
                              scoreInnings.length >= 2
                            }
                            onClick={() => handleAddInnings("B")}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Add {selectedMatch.teamBCode} Innings
                          </button>
                          {selectedMatch.format !== "Test" &&
                            scoreInnings.length >= 2 && (
                              <span className="text-[11px] font-semibold text-slate-400">
                                Limited-overs format caps at 2 innings.
                              </span>
                            )}
                        </div>

                        <button
                          type="submit"
                          disabled={savingScorecard}
                          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 shadow-lg hover:bg-emerald-400 disabled:opacity-50"
                        >
                          <Save className="h-4 w-4" />
                          {savingScorecard
                            ? "Saving Snapshot..."
                            : "Save Scorecard Snapshot"}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Innings Editors */}
              {scoreInnings.map((inn, innIdx) => {
                const {
                  battingOptions,
                  fieldingOptions,
                  substituteOptions,
                } = getRosterOptionsForInnings(inn.battingTeamCode);
                const keepersFirst = [...fieldingOptions].sort(
                  (a, b) =>
                    (b.isWicketkeeper ? 1 : 0) - (a.isWicketkeeper ? 1 : 0)
                );
                const battedNameSet = new Set(
                  inn.batting.map((b) => b.name.trim().toLowerCase())
                );
                const unbattedSuggestions = battingOptions.filter(
                  (p) => !battedNameSet.has(p.name.trim().toLowerCase())
                );

                return (
                <div
                  key={inn.id}
                  className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/75 p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <h3 className="text-sm font-black text-white">
                      Innings #{inn.inningsNumber} — {inn.battingTeamName} (
                      {inn.battingTeamCode})
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        const nextLen = Math.max(0, scoreInnings.length - 1);
                        setScoreInnings((prev) =>
                          prev.filter((_, i) => i !== innIdx)
                        );
                        setLiveInningsIndex((idx) =>
                          Math.min(idx, Math.max(0, nextLen - 1))
                        );
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3 w-3" />
                      Remove Innings
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                    <div>
                      <label className="text-[10px] font-semibold text-slate-400">
                        Batting Team Code
                      </label>
                      <input
                        type="text"
                        value={inn.battingTeamCode}
                        onChange={(e) =>
                          updateInningsField(innIdx, {
                            battingTeamCode: e.target.value.toUpperCase(),
                          })
                        }
                        className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-slate-400">
                        Runs
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={inn.runs}
                        onChange={(e) =>
                          updateInningsField(innIdx, {
                            runs: Number(e.target.value) || 0,
                          })
                        }
                        className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-emerald-300"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-slate-400">
                        Wickets
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        value={inn.wickets}
                        onChange={(e) =>
                          updateInningsField(innIdx, {
                            wickets: Number(e.target.value) || 0,
                          })
                        }
                        className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-slate-400">
                        Overs (e.g. 18.4)
                      </label>
                      <input
                        type="text"
                        value={inn.overs}
                        onChange={(e) =>
                          updateInningsField(innIdx, { overs: e.target.value })
                        }
                        className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-white"
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <label className="text-[10px] font-semibold text-slate-400">
                        Innings Note
                      </label>
                      <input
                        type="text"
                        value={inn.note ?? ""}
                        onChange={(e) =>
                          updateInningsField(innIdx, { note: e.target.value })
                        }
                        placeholder="e.g. Target 185"
                        className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                  </div>

                  {/* Live Run Rate & Projected Score Ladder Preview */}
                  {selectedMatch && innIdx !== 1 && (() => {
                    const cfg = getFormatProjectionConfig(selectedMatch.format);
                    if (cfg.maxOvers <= 0) return null;
                    const ladder = buildProjectedScoreLadder({
                      runs: inn.runs,
                      oversStr: inn.overs,
                      maxOvers: cfg.maxOvers,
                      stretchRates: cfg.stretchRates,
                    });
                    if (
                      ladder.isComplete ||
                      ladder.completedBalls <= 0 ||
                      inn.wickets >= 10 ||
                      scoreStatus === "COMPLETED"
                    ) {
                      return null;
                    }
                    const allRows = [...ladder.primaryRows, ...ladder.stretchRows];
                    return (
                      <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/15 p-3">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                            Projected Score Ladder ({selectedMatch.format} • CRR{" "}
                            {ladder.crrFormatted} • {ladder.remainingOvers.toFixed(1)}{" "}
                            ov left)
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setLiveStrip((ls) => ({
                                ...ls,
                                projectedScore: `${ladder.primaryRows[0].projectedScore} (at ${ladder.crrFormatted})`,
                              }))
                            }
                            className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                          >
                            Sync CRR to Live Strip
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-6">
                          {allRows.map((row) => (
                            <div
                              key={row.key}
                              className={`rounded-lg border px-2.5 py-1.5 text-center ${
                                row.isCrr
                                  ? "border-emerald-400/60 bg-emerald-500/20"
                                  : "border-slate-800 bg-slate-950/80"
                              }`}
                            >
                              <div className="text-[10px] font-bold uppercase text-slate-400">
                                {row.isCrr
                                  ? `CRR (${row.rateLabel})`
                                  : `At ${row.label}.00 RPO`}
                              </div>
                              <div className="font-mono text-sm font-black text-white">
                                {row.projectedScore}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Batting Rows */}
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-bold text-amber-300">
                        Batting Snapshot ({inn.batting.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => addBatterRow(innIdx)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-amber-400"
                      >
                        <Plus className="h-3 w-3" />
                        Add Batter
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {inn.batting.map((b, batIdx) => {
                        const dType: DismissalType =
                          b.dismissalType ??
                          (b.status &&
                          b.status.trim().toLowerCase() !== "not out"
                            ? "caught"
                            : "not_out");
                        const previewText = formatDismissalDisplay({
                          dismissalType: b.dismissalType,
                          dismissedByFielder: b.dismissedByFielder,
                          fielderIsSubstitute: b.fielderIsSubstitute,
                          dismissedByBowler: b.dismissedByBowler,
                          dismissalText: b.dismissalText,
                          status: b.status,
                        });
                        const hasBatterInOptions = battingOptions.some(
                          (p) => p.name === b.name
                        );
                        const hasFielderInOptions = fieldingOptions.some(
                          (p) => p.name === (b.dismissedByFielder ?? "")
                        );
                        const hasBowlerInOptions = fieldingOptions.some(
                          (p) => p.name === (b.dismissedByBowler ?? "")
                        );

                        return (
                          <div
                            key={b.id}
                            className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/75 p-3"
                          >
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-12 sm:items-center">
                              {/* Batter Select (from Playing XI / Pool) */}
                              <select
                                aria-label="Select Batter"
                                value={b.name}
                                onChange={(e) => {
                                  const picked = battingOptions.find(
                                    (p) => p.name === e.target.value
                                  );
                                  updateBatterRow(innIdx, batIdx, {
                                    name: e.target.value,
                                    playerId: picked?.id ?? "",
                                  });
                                }}
                                className="col-span-2 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-xs font-semibold text-white sm:col-span-3"
                              >
                                <option value="">-- Select Batter --</option>
                                {battingOptions.map((p) => (
                                  <option key={p.id} value={p.name}>
                                    {p.name}
                                    {p.isCaptain ? " (C)" : ""}
                                    {p.isWicketkeeper ? " (WK)" : ""}
                                  </option>
                                ))}
                                {b.name && !hasBatterInOptions && (
                                  <option value={b.name}>
                                    {b.name} (Custom)
                                  </option>
                                )}
                              </select>

                              {/* Dismissal Type Dropdown */}
                              <select
                                aria-label="Dismissal Type"
                                value={dType}
                                onChange={(e) =>
                                  updateBatterRow(innIdx, batIdx, {
                                    dismissalType: e.target.value as DismissalType,
                                  })
                                }
                                className="col-span-2 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-xs font-semibold text-amber-200 sm:col-span-3"
                              >
                                {DISMISSAL_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>

                              <input
                                type="number"
                                min={0}
                                aria-label="Runs"
                                placeholder="R"
                                value={b.runs}
                                onChange={(e) =>
                                  updateBatterRow(innIdx, batIdx, {
                                    runs: Number(e.target.value) || 0,
                                  })
                                }
                                className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-center text-xs font-bold text-emerald-300 sm:col-span-1"
                              />
                              <input
                                type="number"
                                min={0}
                                aria-label="Balls"
                                placeholder="B"
                                value={b.balls}
                                onChange={(e) =>
                                  updateBatterRow(innIdx, batIdx, {
                                    balls: Number(e.target.value) || 0,
                                  })
                                }
                                className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-center text-xs text-white sm:col-span-1"
                              />
                              <input
                                type="number"
                                min={0}
                                aria-label="Fours"
                                placeholder="4s"
                                value={b.fours}
                                onChange={(e) =>
                                  updateBatterRow(innIdx, batIdx, {
                                    fours: Number(e.target.value) || 0,
                                  })
                                }
                                className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-center text-xs text-white sm:col-span-1"
                              />
                              <input
                                type="number"
                                min={0}
                                aria-label="Sixes"
                                placeholder="6s"
                                value={b.sixes}
                                onChange={(e) =>
                                  updateBatterRow(innIdx, batIdx, {
                                    sixes: Number(e.target.value) || 0,
                                  })
                                }
                                className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-center text-xs text-white sm:col-span-1"
                              />
                              <span className="text-center font-mono text-[11px] text-slate-400 sm:col-span-1">
                                {computeBatterStrikeRate(b.runs, b.balls)}
                              </span>
                              <button
                                type="button"
                                aria-label="Remove batter"
                                onClick={() => removeBatterRow(innIdx, batIdx)}
                                className="flex items-center justify-center rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:text-rose-300 sm:col-span-1"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            {/* Conditional Dismissal Fields + Live Preview */}
                            <div className="grid grid-cols-1 gap-2 border-t border-slate-800/70 pt-2 sm:grid-cols-12 sm:items-center">
                              {(dType === "caught" || dType === "stumped") && (
                                <div className="flex flex-wrap items-center gap-2 sm:col-span-5">
                                  <select
                                    aria-label={
                                      dType === "stumped"
                                        ? "Stumped By"
                                        : "Caught By"
                                    }
                                    value={b.dismissedByFielder ?? ""}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      const isSub = substituteOptions.some(
                                        (sp) =>
                                          sp.name.toLowerCase() ===
                                          val.toLowerCase()
                                      ) ||
                                        activeSubstituteFielders.some(
                                          (n) =>
                                            n.toLowerCase() ===
                                            val.toLowerCase()
                                        );
                                      updateBatterRow(innIdx, batIdx, {
                                        dismissedByFielder: val,
                                        fielderIsSubstitute: isSub,
                                      });
                                    }}
                                    className="min-w-[160px] flex-1 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-sky-200"
                                  >
                                    <option value="">
                                      {dType === "stumped"
                                        ? "-- Stumped By (Keeper) --"
                                        : "-- Caught By (Fielder) --"}
                                    </option>
                                    <optgroup label="Playing XI">
                                      {(dType === "stumped"
                                        ? keepersFirst
                                        : fieldingOptions
                                      ).map((fp) => (
                                        <option key={fp.id} value={fp.name}>
                                          {fp.name}
                                          {fp.isWicketkeeper ? " (WK)" : ""}
                                        </option>
                                      ))}
                                    </optgroup>
                                    {substituteOptions.length > 0 && (
                                      <optgroup label="Substitute / Squad Pool">
                                        {substituteOptions.map((sp) => (
                                          <option key={`sub-${sp.id}`} value={sp.name}>
                                            {sp.name} (sub)
                                          </option>
                                        ))}
                                      </optgroup>
                                    )}
                                    {b.dismissedByFielder &&
                                      !hasFielderInOptions &&
                                      !substituteOptions.some(
                                        (sp) => sp.name === b.dismissedByFielder
                                      ) && (
                                        <option value={b.dismissedByFielder}>
                                          {b.dismissedByFielder} (Custom)
                                        </option>
                                      )}
                                  </select>
                                  <label className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-bold text-amber-300">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(b.fielderIsSubstitute)}
                                      onChange={(e) =>
                                        updateBatterRow(innIdx, batIdx, {
                                          fielderIsSubstitute: e.target.checked,
                                        })
                                      }
                                      className="h-3 w-3 accent-amber-400"
                                    />
                                    (sub)
                                  </label>
                                </div>
                              )}

                              {dType === "run_out" && (
                                <div className="flex gap-1.5 sm:col-span-6">
                                  <select
                                    aria-label="Run Out Fielder Picker"
                                    value=""
                                    onChange={(e) => {
                                      if (!e.target.value) return;
                                      const prevF = (
                                        b.dismissedByFielder ?? ""
                                      ).trim();
                                      updateBatterRow(innIdx, batIdx, {
                                        dismissedByFielder: prevF
                                          ? `${prevF}/${e.target.value}`
                                          : e.target.value,
                                      });
                                    }}
                                    className="w-1/2 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-sky-200"
                                  >
                                    <option value="">
                                      + Add Fielder...
                                    </option>
                                    {fieldingOptions.map((fp) => (
                                      <option key={fp.id} value={fp.name}>
                                        {fp.name}
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    type="text"
                                    placeholder="Fielder(s) e.g. Jadeja/Rahul"
                                    value={b.dismissedByFielder ?? ""}
                                    onChange={(e) =>
                                      updateBatterRow(innIdx, batIdx, {
                                        dismissedByFielder: e.target.value,
                                      })
                                    }
                                    className="w-1/2 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-white"
                                  />
                                </div>
                              )}

                              {(dType === "caught" ||
                                dType === "caught_and_bowled" ||
                                dType === "stumped" ||
                                dType === "bowled" ||
                                dType === "lbw" ||
                                dType === "hit_wicket") && (
                                <div className="sm:col-span-4">
                                  <select
                                    aria-label="Bowler"
                                    value={b.dismissedByBowler ?? ""}
                                    onChange={(e) =>
                                      updateBatterRow(innIdx, batIdx, {
                                        dismissedByBowler: e.target.value,
                                      })
                                    }
                                    className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-emerald-200"
                                  >
                                    <option value="">
                                      -- Bowler (Fielding XI) --
                                    </option>
                                    {fieldingOptions.map((fp) => (
                                      <option key={fp.id} value={fp.name}>
                                        {fp.name}
                                      </option>
                                    ))}
                                    {b.dismissedByBowler &&
                                      !hasBowlerInOptions && (
                                        <option value={b.dismissedByBowler}>
                                          {b.dismissedByBowler} (Custom)
                                        </option>
                                      )}
                                  </select>
                                </div>
                              )}

                              <div
                                className={
                                  dType === "not_out" ||
                                  dType === "retired_hurt"
                                    ? "sm:col-span-12"
                                    : dType === "caught" || dType === "stumped"
                                      ? "sm:col-span-4"
                                      : dType === "run_out"
                                        ? "sm:col-span-6"
                                        : "sm:col-span-8"
                                }
                              >
                                <input
                                  type="text"
                                  aria-label="Dismissal Text Preview"
                                  value={b.dismissalText ?? previewText}
                                  onChange={(e) =>
                                    updateBatterRow(innIdx, batIdx, {
                                      dismissalText: e.target.value,
                                    })
                                  }
                                  placeholder="Auto-formatted dismissal string..."
                                  className="w-full rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1 text-[11px] font-medium text-slate-300"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Fall of Wickets */}
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400">
                      Fall of Wickets (separate entries with ; or new line)
                    </label>
                    <input
                      type="text"
                      value={(inn.fallOfWickets ?? []).join("; ")}
                      onChange={(e) =>
                        updateInningsField(innIdx, {
                          fallOfWickets: e.target.value
                            .split(/[;\n]+/)
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      placeholder="e.g. 1-53 (Rohit, 6.2); 2-112 (Gill, 14.4)"
                      className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  {/* Extras & Did Not Bat */}
                  <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-950/65 p-3 lg:grid-cols-2">
                    <div>
                      <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold text-emerald-300">
                        <span>Extras Breakdown</span>
                        <span className="font-mono text-white">
                          Total:{" "}
                          {(inn.extras?.byes ?? 0) +
                            (inn.extras?.legByes ?? 0) +
                            (inn.extras?.wides ?? 0) +
                            (inn.extras?.noBalls ?? 0) +
                            (inn.extras?.penalty ?? 0)}
                        </span>
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {(
                          [
                            { key: "byes", label: "B" },
                            { key: "legByes", label: "LB" },
                            { key: "wides", label: "WD" },
                            { key: "noBalls", label: "NB" },
                            { key: "penalty", label: "P" },
                          ] as const
                        ).map((field) => (
                          <div key={field.key}>
                            <label className="text-[9px] font-bold text-slate-400">
                              {field.label}
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={inn.extras?.[field.key] ?? 0}
                              onChange={(e) =>
                                updateInningsExtras(innIdx, {
                                  [field.key]: Number(e.target.value) || 0,
                                })
                              }
                              className="mt-0.5 w-full rounded-lg border border-slate-800 bg-slate-900 px-1.5 py-1 text-center text-xs text-white"
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-slate-300">
                        Did not Bat (comma-separated or tap below)
                      </label>
                      <input
                        type="text"
                        value={(inn.didNotBat ?? []).join(", ")}
                        onChange={(e) =>
                          updateInningsField(innIdx, {
                            didNotBat: e.target.value
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        placeholder="e.g. Jasprit Bumrah, Mohammed Siraj"
                        className="mt-1.5 w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-white"
                      />
                      {unbattedSuggestions.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {unbattedSuggestions.map((sp) => {
                            const alreadyDnb = (inn.didNotBat ?? []).includes(
                              sp.name
                            );
                            return (
                              <button
                                key={sp.id}
                                type="button"
                                onClick={() =>
                                  updateInningsField(innIdx, {
                                    didNotBat: alreadyDnb
                                      ? (inn.didNotBat ?? []).filter(
                                          (n) => n !== sp.name
                                        )
                                      : [...(inn.didNotBat ?? []), sp.name],
                                  })
                                }
                                className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                                  alreadyDnb
                                    ? "border-amber-400 bg-amber-500/20 text-amber-200"
                                    : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
                                }`}
                              >
                                {alreadyDnb ? "✓ " : "+ "}
                                {sp.name}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Bowling Rows */}
                  <div>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-sky-300">
                          Bowling Snapshot ({inn.bowling.length})
                        </span>
                        <span className="text-[10px] text-slate-400">
                          Cols: O • M • WM • R • W • NB • WD • ECO
                        </span>
                        {inn.ballLog && inn.ballLog.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setScoreInnings((prev) =>
                                prev.map((item, i) =>
                                  i === innIdx
                                    ? {
                                        ...item,
                                        bowling: recomputeInningsBowlingMaidens(
                                          item.bowling,
                                          item.ballLog
                                        ),
                                      }
                                    : item
                                )
                              )
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                            title="Recompute maidens and wicket maidens from logged balls"
                          >
                            <RefreshCw className="h-2.5 w-2.5" />
                            Sync Maidens from Ball Log ({inn.ballLog.length}b)
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => addBowlerRow(innIdx)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-sky-400"
                      >
                        <Plus className="h-3 w-3" />
                        Add Bowler
                      </button>
                    </div>

                    <div className="space-y-2">
                      {inn.bowling.map((bw, bowlIdx) => {
                        const hasBowlerOpt = fieldingOptions.some(
                          (p) => p.name === bw.name
                        );
                        return (
                          <div
                            key={bw.id}
                            className="grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950/75 p-2.5 sm:grid-cols-12 sm:items-center"
                          >
                            <select
                              aria-label="Select Bowler"
                              value={bw.name}
                              onChange={(e) =>
                                updateBowlerRow(innIdx, bowlIdx, {
                                  name: e.target.value,
                                })
                              }
                              className="col-span-2 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs font-semibold text-white sm:col-span-3"
                            >
                              <option value="">-- Select Bowler --</option>
                              {fieldingOptions.map((fp) => (
                                <option key={fp.id} value={fp.name}>
                                  {fp.name}
                                </option>
                              ))}
                              {bw.name && !hasBowlerOpt && (
                                <option value={bw.name}>
                                  {bw.name} (Custom)
                                </option>
                              )}
                            </select>
                          <input
                            type="text"
                            placeholder="O"
                            value={bw.overs}
                            onChange={(e) =>
                              updateBowlerRow(innIdx, bowlIdx, {
                                overs: e.target.value,
                              })
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-center text-xs text-white sm:col-span-1"
                          />
                          <input
                            type="number"
                            min={0}
                            aria-label="Maidens"
                            placeholder="M"
                            title="Maidens (M)"
                            value={bw.maidens}
                            onChange={(e) =>
                              updateBowlerRow(innIdx, bowlIdx, {
                                maidens: Math.max(
                                  0,
                                  Number(e.target.value) || 0
                                ),
                              })
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-center text-xs text-white sm:col-span-1"
                          />
                          <input
                            type="number"
                            min={0}
                            max={bw.maidens}
                            aria-label="Wicket Maidens"
                            placeholder="WM"
                            title="Wicket Maidens (WM)"
                            value={bw.wicketMaidens ?? 0}
                            onChange={(e) =>
                              updateBowlerRow(innIdx, bowlIdx, {
                                wicketMaidens: Math.min(
                                  bw.maidens,
                                  Math.max(0, Number(e.target.value) || 0)
                                ),
                              })
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-center text-xs text-amber-200 sm:col-span-1"
                          />
                          <input
                            type="number"
                            min={0}
                            aria-label="Runs conceded"
                            placeholder="R"
                            value={bw.runs}
                            onChange={(e) =>
                              updateBowlerRow(innIdx, bowlIdx, {
                                runs: Number(e.target.value) || 0,
                              })
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-center text-xs text-white sm:col-span-1"
                          />
                          <input
                            type="number"
                            min={0}
                            aria-label="Wickets"
                            placeholder="W"
                            value={bw.wickets}
                            onChange={(e) =>
                              updateBowlerRow(innIdx, bowlIdx, {
                                wickets: Number(e.target.value) || 0,
                              })
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-center text-xs font-bold text-amber-300 sm:col-span-1"
                          />
                          <input
                            type="number"
                            min={0}
                            aria-label="No Balls"
                            placeholder="NB"
                            value={bw.noBalls ?? 0}
                            onChange={(e) =>
                              updateBowlerRow(innIdx, bowlIdx, {
                                noBalls: Number(e.target.value) || 0,
                              })
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-center text-xs text-white sm:col-span-1"
                          />
                          <input
                            type="number"
                            min={0}
                            aria-label="Wides"
                            placeholder="WD"
                            value={bw.wides ?? 0}
                            onChange={(e) =>
                              updateBowlerRow(innIdx, bowlIdx, {
                                wides: Number(e.target.value) || 0,
                              })
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-center text-xs text-white sm:col-span-1"
                          />
                          <span className="text-center font-mono text-[11px] text-slate-400 sm:col-span-1">
                            {computeBowlerEconomy(bw.runs, bw.overs)}
                          </span>
                          <button
                            type="button"
                            aria-label="Remove bowler"
                            onClick={() => removeBowlerRow(innIdx, bowlIdx)}
                            className="flex items-center justify-center rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:text-rose-300 sm:col-span-1"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Structured Fall of Wickets Rows */}
                  <div>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-amber-300">
                          Fall of Wickets Rows ({(inn.fallOfWicketsList ?? []).length})
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${
                            autoSyncFow
                              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                              : "border-amber-500/40 bg-amber-500/15 text-amber-200"
                          }`}
                        >
                          {autoSyncFow ? "Auto-Synced" : "Manual Override"}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                          <input
                            type="checkbox"
                            checked={autoSyncFow}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setAutoSyncFow(checked);
                              if (checked) syncInningsSectionNow(innIdx, "fow");
                            }}
                            className="h-3.5 w-3.5 accent-emerald-500"
                          />
                          Auto-Sync from Scorecard
                        </label>
                        <button
                          type="button"
                          onClick={() => syncInningsSectionNow(innIdx, "fow")}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Sync Now
                        </button>
                        <button
                          type="button"
                          onClick={() => addFowRow(innIdx)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-amber-400"
                        >
                          <Plus className="h-3 w-3" />
                          Add FOW
                        </button>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      {(inn.fallOfWicketsList ?? []).map((fow, fi) => (
                        <div
                          key={`fow-${fi}`}
                          className="grid grid-cols-1 gap-2 rounded-xl border border-slate-800 bg-slate-950/75 p-2 sm:grid-cols-12 sm:items-center"
                        >
                          <select
                            aria-label="FOW Batter"
                            value={fow.player}
                            onChange={(e) =>
                              updateFowRow(innIdx, fi, { player: e.target.value })
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs text-white sm:col-span-5"
                          >
                            <option value="">-- Select Batter --</option>
                            {battingOptions.map((bp) => (
                              <option key={bp.id} value={bp.name}>
                                {bp.name}
                              </option>
                            ))}
                            {fow.player &&
                              !battingOptions.some(
                                (bp) => bp.name === fow.player
                              ) && (
                                <option value={fow.player}>
                                  {fow.player} (Custom)
                                </option>
                              )}
                          </select>
                          <input
                            type="text"
                            placeholder="Score (e.g. 143-1)"
                            value={fow.score}
                            onChange={(e) =>
                              updateFowRow(innIdx, fi, { score: e.target.value })
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs text-white sm:col-span-3"
                          />
                          <input
                            type="text"
                            placeholder="Over (e.g. 19.1)"
                            value={fow.over}
                            onChange={(e) =>
                              updateFowRow(innIdx, fi, { over: e.target.value })
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs text-white sm:col-span-3"
                          />
                          <button
                            type="button"
                            aria-label="Remove FOW row"
                            onClick={() => removeFowRow(innIdx, fi)}
                            className="flex items-center justify-center rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:text-rose-300 sm:col-span-1"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Powerplays Rows */}
                  <div>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-emerald-300">
                          Powerplays ({(inn.powerplays ?? []).length})
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${
                            autoSyncPowerplays
                              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                              : "border-amber-500/40 bg-amber-500/15 text-amber-200"
                          }`}
                        >
                          {autoSyncPowerplays ? "Auto-Synced" : "Manual Override"}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                          <input
                            type="checkbox"
                            checked={autoSyncPowerplays}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setAutoSyncPowerplays(checked);
                              if (checked)
                                syncInningsSectionNow(innIdx, "powerplays");
                            }}
                            className="h-3.5 w-3.5 accent-emerald-500"
                          />
                          Auto-Sync from Scorecard
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            syncInningsSectionNow(innIdx, "powerplays")
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Sync Now
                        </button>
                        <button
                          type="button"
                          onClick={() => addPowerplayRow(innIdx)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-emerald-400"
                        >
                          <Plus className="h-3 w-3" />
                          Add Powerplay
                        </button>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      {(inn.powerplays ?? []).map((pp, pi) => (
                        <div
                          key={`pp-${pi}`}
                          className="grid grid-cols-1 gap-2 rounded-xl border border-slate-800 bg-slate-950/75 p-2 sm:grid-cols-12 sm:items-center"
                        >
                          <input
                            type="text"
                            placeholder="Label (Mandatory)"
                            value={pp.label}
                            onChange={(e) =>
                              updatePowerplayRow(innIdx, pi, {
                                label: e.target.value,
                              })
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs text-white sm:col-span-5"
                          />
                          <input
                            type="text"
                            placeholder="Overs (0.1 - 10)"
                            value={pp.overs}
                            onChange={(e) =>
                              updatePowerplayRow(innIdx, pi, {
                                overs: e.target.value,
                              })
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs text-white sm:col-span-4"
                          />
                          <input
                            type="number"
                            min={0}
                            placeholder="Runs"
                            value={pp.runs}
                            onChange={(e) =>
                              updatePowerplayRow(innIdx, pi, {
                                runs: Number(e.target.value) || 0,
                              })
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-center text-xs text-white sm:col-span-2"
                          />
                          <button
                            type="button"
                            aria-label="Remove powerplay row"
                            onClick={() => removePowerplayRow(innIdx, pi)}
                            className="flex items-center justify-center rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:text-rose-300 sm:col-span-1"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Partnerships Rows */}
                  <div>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-purple-300">
                          Partnerships ({(inn.partnerships ?? []).length})
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${
                            autoSyncPartnerships
                              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                              : "border-amber-500/40 bg-amber-500/15 text-amber-200"
                          }`}
                        >
                          {autoSyncPartnerships ? "Auto-Synced" : "Manual Override"}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                          <input
                            type="checkbox"
                            checked={autoSyncPartnerships}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setAutoSyncPartnerships(checked);
                              if (checked)
                                syncInningsSectionNow(innIdx, "partnerships");
                            }}
                            className="h-3.5 w-3.5 accent-emerald-500"
                          />
                          Auto-Sync from Scorecard
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            syncInningsSectionNow(innIdx, "partnerships")
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Sync Now
                        </button>
                        <button
                          type="button"
                          onClick={() => addPartnershipRow(innIdx)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-purple-400"
                        >
                          <Plus className="h-3 w-3" />
                          Add Partnership
                        </button>
                      </div>
                    </div>
                    {(() => {
                      const pCheck = validatePartnershipsIntegrity(
                        inn.partnerships,
                        inn
                      );
                      if (!pCheck.hasAnomaly) return null;
                      return (
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-950/35 px-3 py-2 text-[11px] text-amber-200">
                          <div>
                            <span className="font-bold">
                              Partnership Integrity Warning:
                            </span>{" "}
                            {pCheck.warnings[0] ??
                              "Detected a mismatch between a dismissal and partnership runs."}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              syncInningsSectionNow(innIdx, "partnerships")
                            }
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-400/60 bg-amber-500/20 px-2.5 py-1 text-[11px] font-bold text-amber-100 hover:bg-amber-500/30"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Re-derive Partnerships
                          </button>
                        </div>
                      );
                    })()}
                    <div className="space-y-2">
                      {(inn.partnerships ?? []).map((pt, pi) => (
                        <div
                          key={`pt-${pi}`}
                          className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-slate-950/75 p-2 sm:grid-cols-12 sm:items-center"
                        >
                          <select
                            aria-label="Partnership Batter 1"
                            value={pt.batter1Name}
                            onChange={(e) =>
                              updatePartnershipRow(innIdx, pi, {
                                batter1Name: e.target.value,
                              })
                            }
                            className="col-span-2 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs text-white sm:col-span-2"
                          >
                            <option value="">-- Batter 1 --</option>
                            {battingOptions.map((bp) => (
                              <option key={bp.id} value={bp.name}>
                                {bp.name}
                              </option>
                            ))}
                            {pt.batter1Name &&
                              !battingOptions.some(
                                (bp) => bp.name === pt.batter1Name
                              ) && (
                                <option value={pt.batter1Name}>
                                  {pt.batter1Name} (Custom)
                                </option>
                              )}
                          </select>
                          <input
                            type="number"
                            min={0}
                            placeholder="B1 R"
                            value={pt.batter1Runs}
                            onChange={(e) =>
                              updatePartnershipRow(innIdx, pi, {
                                batter1Runs: Number(e.target.value) || 0,
                              })
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-1.5 py-1 text-center text-xs text-white sm:col-span-1"
                          />
                          <input
                            type="number"
                            min={0}
                            placeholder="B1 B"
                            value={pt.batter1Balls}
                            onChange={(e) =>
                              updatePartnershipRow(innIdx, pi, {
                                batter1Balls: Number(e.target.value) || 0,
                              })
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-1.5 py-1 text-center text-xs text-white sm:col-span-1"
                          />
                          <input
                            type="number"
                            min={0}
                            placeholder="Tot R"
                            value={pt.totalRuns}
                            onChange={(e) =>
                              updatePartnershipRow(innIdx, pi, {
                                totalRuns: Number(e.target.value) || 0,
                              })
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-1.5 py-1 text-center text-xs font-bold text-emerald-300 sm:col-span-1"
                          />
                          <input
                            type="number"
                            min={0}
                            placeholder="Tot B"
                            value={pt.totalBalls}
                            onChange={(e) =>
                              updatePartnershipRow(innIdx, pi, {
                                totalBalls: Number(e.target.value) || 0,
                              })
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-1.5 py-1 text-center text-xs text-white sm:col-span-1"
                          />
                          <select
                            aria-label="Partnership Batter 2"
                            value={pt.batter2Name}
                            onChange={(e) =>
                              updatePartnershipRow(innIdx, pi, {
                                batter2Name: e.target.value,
                              })
                            }
                            className="col-span-2 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs text-white sm:col-span-3"
                          >
                            <option value="">-- Batter 2 --</option>
                            {battingOptions.map((bp) => (
                              <option key={bp.id} value={bp.name}>
                                {bp.name}
                              </option>
                            ))}
                            {pt.batter2Name &&
                              !battingOptions.some(
                                (bp) => bp.name === pt.batter2Name
                              ) && (
                                <option value={pt.batter2Name}>
                                  {pt.batter2Name} (Custom)
                                </option>
                              )}
                          </select>
                          <input
                            type="number"
                            min={0}
                            placeholder="B2 R"
                            value={pt.batter2Runs}
                            onChange={(e) =>
                              updatePartnershipRow(innIdx, pi, {
                                batter2Runs: Number(e.target.value) || 0,
                              })
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-1.5 py-1 text-center text-xs text-white sm:col-span-1"
                          />
                          <input
                            type="number"
                            min={0}
                            placeholder="B2 B"
                            value={pt.batter2Balls}
                            onChange={(e) =>
                              updatePartnershipRow(innIdx, pi, {
                                batter2Balls: Number(e.target.value) || 0,
                              })
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-1.5 py-1 text-center text-xs text-white sm:col-span-1"
                          />
                          <button
                            type="button"
                            aria-label="Remove partnership row"
                            onClick={() => removePartnershipRow(innIdx, pi)}
                            className="flex items-center justify-center rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:text-rose-300 sm:col-span-1"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>

                          {/* Per-Stand Extras Breakdown (wd, nb, b, lb, pen) */}
                          <div className="col-span-2 flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-2 text-[10px] sm:col-span-12">
                            <span className="font-bold uppercase text-slate-400">
                              Stand Extras:
                            </span>
                            <label className="inline-flex items-center gap-1 text-slate-400">
                              wd
                              <input
                                type="number"
                                min={0}
                                value={pt.wides ?? 0}
                                onChange={(e) =>
                                  updatePartnershipRow(innIdx, pi, {
                                    wides: Number(e.target.value) || 0,
                                  })
                                }
                                className="w-11 rounded border border-slate-800 bg-slate-900 px-1 py-0.5 text-center text-xs text-white"
                              />
                            </label>
                            <label className="inline-flex items-center gap-1 text-slate-400">
                              nb
                              <input
                                type="number"
                                min={0}
                                value={pt.noBalls ?? 0}
                                onChange={(e) =>
                                  updatePartnershipRow(innIdx, pi, {
                                    noBalls: Number(e.target.value) || 0,
                                  })
                                }
                                className="w-11 rounded border border-slate-800 bg-slate-900 px-1 py-0.5 text-center text-xs text-white"
                              />
                            </label>
                            <label className="inline-flex items-center gap-1 text-slate-400">
                              b
                              <input
                                type="number"
                                min={0}
                                value={pt.byes ?? 0}
                                onChange={(e) =>
                                  updatePartnershipRow(innIdx, pi, {
                                    byes: Number(e.target.value) || 0,
                                  })
                                }
                                className="w-11 rounded border border-slate-800 bg-slate-900 px-1 py-0.5 text-center text-xs text-white"
                              />
                            </label>
                            <label className="inline-flex items-center gap-1 text-slate-400">
                              lb
                              <input
                                type="number"
                                min={0}
                                value={pt.legByes ?? 0}
                                onChange={(e) =>
                                  updatePartnershipRow(innIdx, pi, {
                                    legByes: Number(e.target.value) || 0,
                                  })
                                }
                                className="w-11 rounded border border-slate-800 bg-slate-900 px-1 py-0.5 text-center text-xs text-white"
                              />
                            </label>
                            <label className="inline-flex items-center gap-1 text-slate-400">
                              pen
                              <input
                                type="number"
                                min={0}
                                value={pt.penalty ?? 0}
                                onChange={(e) =>
                                  updatePartnershipRow(innIdx, pi, {
                                    penalty: Number(e.target.value) || 0,
                                  })
                                }
                                className="w-11 rounded border border-slate-800 bg-slate-900 px-1 py-0.5 text-center text-xs text-white"
                              />
                            </label>
                            <span className="ml-auto font-mono text-[10px] text-emerald-300">
                              bat {pt.batter1Runs + pt.batter2Runs} + ext{" "}
                              {pt.extrasIncluded ??
                                (pt.wides ?? 0) +
                                  (pt.noBalls ?? 0) +
                                  (pt.byes ?? 0) +
                                  (pt.legByes ?? 0) +
                                  (pt.penalty ?? 0)}{" "}
                              = {pt.totalRuns}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                );
              })}
                </div>
              )}
            </form>
          )}
        </div>
      )}

      {/* TAB 3: SQUADS / PLAYING XI EDITOR */}
      {tab === "squads" && (
        <div className="space-y-4">
          {matches.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/60 p-8 text-center text-xs text-slate-400">
              Add a fixture first in <strong>1. Fixtures</strong> before
              configuring squads.
            </div>
          ) : (
            <form onSubmit={handleSaveSquads} className="space-y-4">
              <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex-1">
                  <label className="text-[11px] font-semibold text-slate-400">
                    Select Match
                  </label>
                  <select
                    value={selectedMatch?.id ?? ""}
                    onChange={(e) => {
                      const found = matches.find(
                        (m) => m.id === e.target.value
                      );
                      if (found) loadMatchIntoEditors(found);
                    }}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold text-white focus:border-emerald-400 focus:outline-none"
                  >
                    {matches.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.teamACode} vs {m.teamBCode} — {m.seriesName} (
                        {m.matchTitle})
                      </option>
                    ))}
                  </select>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-bold text-emerald-200">
                  <input
                    type="checkbox"
                    checked={squadDeclared}
                    onChange={(e) => setSquadDeclared(e.target.checked)}
                    className="h-4 w-4 rounded accent-emerald-500"
                  />
                  Squad Declared (Visible Publicly)
                </label>

                <button
                  type="submit"
                  disabled={savingSquads}
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  {savingSquads ? "Saving..." : "Save Squads"}
                </button>
              </div>

              {selectedMatch && (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {(
                    [
                      {
                        sideKey: "A" as const,
                        teamCode: selectedMatch.teamACode,
                        teamName: selectedMatch.teamAName,
                        label: `${selectedMatch.teamAName} (${selectedMatch.teamACode})`,
                        prefix: "sq-a",
                        list: teamASquad,
                        setList: setTeamASquad,
                        xiIds: playingXIA,
                        captainId: playingXICaptainA,
                        setCaptainId: setPlayingXICaptainA,
                        keeperId: playingXIKeeperA,
                        setKeeperId: setPlayingXIKeeperA,
                        bulk: bulkTextA,
                        setBulk: setBulkTextA,
                        draft: createDraftA,
                        setDraft: setCreateDraftA,
                      },
                      {
                        sideKey: "B" as const,
                        teamCode: selectedMatch.teamBCode,
                        teamName: selectedMatch.teamBName,
                        label: `${selectedMatch.teamBName} (${selectedMatch.teamBCode})`,
                        prefix: "sq-b",
                        list: teamBSquad,
                        setList: setTeamBSquad,
                        xiIds: playingXIB,
                        captainId: playingXICaptainB,
                        setCaptainId: setPlayingXICaptainB,
                        keeperId: playingXIKeeperB,
                        setKeeperId: setPlayingXIKeeperB,
                        bulk: bulkTextB,
                        setBulk: setBulkTextB,
                        draft: createDraftB,
                        setDraft: setCreateDraftB,
                      },
                    ] as const
                  ).map((side) => {
                    const matchCodes = `${selectedMatch.teamACode} ${selectedMatch.teamBCode}`.toUpperCase();
                    const matchNames = `${selectedMatch.teamAName} ${selectedMatch.teamBName}`.toUpperCase();
                    const isWomenFixture =
                      selectedMatch.gender === "WOMEN" ||
                      selectedMatch.seriesSlug === "ind-w-in-sa-2026" ||
                      /\b(IND-W|SA-W|INDIA-W|SOUTH AFRICA-W)\b/.test(matchCodes) ||
                      /INDIA WOMEN|SOUTH AFRICA WOMEN/.test(matchNames);

                    const isSLSide =
                      !isWomenFixture &&
                      (side.teamCode.trim().toUpperCase() === "SL" ||
                        side.teamName.toLowerCase().includes("sri lanka"));
                    const isINDSide =
                      !isWomenFixture &&
                      (side.teamCode.trim().toUpperCase() === "IND" ||
                        side.teamName.toLowerCase().includes("india"));
                    const isINDWSide =
                      isWomenFixture &&
                      (["IND-W", "INDIA-W", "IND"].includes(
                        side.teamCode.trim().toUpperCase()
                      ) ||
                        side.teamName.toLowerCase().includes("india"));
                    const isSAWSide =
                      isWomenFixture &&
                      (["SA-W", "SOUTH AFRICA-W", "SA"].includes(
                        side.teamCode.trim().toUpperCase()
                      ) ||
                        side.teamName.toLowerCase().includes("south africa"));
                    const canonicalTourKey =
                      resolveCanonicalTour(selectedMatch).tourKey;
                    const isZim2027Tour =
                      canonicalTourKey === "zim-in-ind-2027";
                    const isZimOdi3 =
                      isZim2027Tour &&
                      (selectedMatch.id === "zim-ind-2027-odi-3" ||
                        /3rd/i.test(selectedMatch.matchTitle ?? "") ||
                        (selectedMatch.startTimeIso ?? "").startsWith(
                          "2027-01-09"
                        ));
                    const isZIMSide =
                      isZim2027Tour &&
                      (side.teamCode.trim().toUpperCase() === "ZIM" ||
                        side.teamName.toLowerCase().includes("zimbabwe"));
                    const autoPreset = isZim2027Tour
                      ? isZIMSide
                        ? {
                            template: ZIM_IN_IND_2027_ODI_SQUADS.zimbabweOdi,
                            label: "Zimbabwe ODI 2027",
                          }
                        : isZimOdi3
                          ? {
                              template: ZIM_IN_IND_2027_ODI_SQUADS.indiaOdi3,
                              label: "India 3rd ODI 2027",
                            }
                          : {
                              template:
                                ZIM_IN_IND_2027_ODI_SQUADS.indiaOdi1And2,
                              label: "India ODI 2027",
                            }
                      : isINDWSide
                      ? selectedMatch.format === "T20I" ||
                        selectedMatch.format === "T20"
                        ? {
                            template: IND_W_T20I_SQUAD,
                            label: "IND-W T20I",
                          }
                        : {
                            template: IND_W_ODI_SQUAD,
                            label: "IND-W ODI",
                          }
                      : isSAWSide
                        ? {
                            template: SA_W_ODI_SQUAD,
                            label:
                              selectedMatch.format === "T20I" ||
                              selectedMatch.format === "T20"
                                ? "SA-W T20I"
                                : "SA-W ODI",
                          }
                        : isSLSide
                          ? selectedMatch.format === "T20I" ||
                            selectedMatch.format === "T20"
                            ? {
                                template: SL_T20I_SQUAD_2026,
                                label: "SL T20I 2026",
                              }
                            : {
                                template: SL_ODI_SQUAD_2026,
                                label: "SL ODI 2026",
                              }
                          : isINDSide
                            ? selectedMatch.format === "T20I" ||
                              selectedMatch.format === "T20"
                              ? {
                                  template: INDIA_T20I_SQUAD_TEMPLATE,
                                  label: "IND T20I",
                                }
                              : {
                                  template: INDIA_ODI_SQUAD_TEMPLATE,
                                  label: "IND ODI",
                                }
                            : null;

                    return (
                    <div
                      key={side.prefix}
                      className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                        <div>
                          <h3 className="text-sm font-black text-white">
                            {side.label} ({side.list.length} pool)
                          </h3>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2">
                            <p
                              className={`text-[11px] font-bold ${
                                side.xiIds.length === 11
                                  ? "text-emerald-300"
                                  : "text-amber-300"
                              }`}
                            >
                              Playing XI Selected: {side.xiIds.length} / 11
                            </p>
                            {side.xiIds.length !== 11 && (
                              <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-black uppercase text-amber-200">
                                {side.xiIds.length < 11
                                  ? `Need ${11 - side.xiIds.length} more`
                                  : `${side.xiIds.length - 11} over 11`}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isZim2027Tour ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  const tpl = isZimOdi3
                                    ? ZIM_IN_IND_2027_ODI_SQUADS.indiaOdi3
                                    : ZIM_IN_IND_2027_ODI_SQUADS.indiaOdi1And2;
                                  const lbl = isZimOdi3
                                    ? "India 3rd ODI Squad (2027)"
                                    : "India ODI Squad (2027)";
                                  applySquadPreservingXI(
                                    side.sideKey,
                                    tpl,
                                    lbl
                                  );
                                  if (isZimOdi3) {
                                    setNotice({
                                      kind: "success",
                                      text: `Loaded India 3rd ODI Squad — ${ZIM_IN_IND_2027_ODI_SQUADS.odi3ReplacementNote}`,
                                    });
                                  }
                                }}
                                className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                                  !isZIMSide
                                    ? "border-sky-400/60 bg-sky-500/25 text-sky-100 hover:bg-sky-500/35"
                                    : "border-sky-500/35 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20"
                                }`}
                              >
                                Load India ODI
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  applySquadPreservingXI(
                                    side.sideKey,
                                    ZIM_IN_IND_2027_ODI_SQUADS.zimbabweOdi,
                                    "Zimbabwe ODI Squad (2027)"
                                  )
                                }
                                className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                                  isZIMSide
                                    ? "border-emerald-400/60 bg-emerald-500/25 text-emerald-100 hover:bg-emerald-500/35"
                                    : "border-emerald-500/35 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"
                                }`}
                              >
                                Load Zimbabwe ODI
                              </button>
                              {isZimOdi3 && !isZIMSide && (
                                <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-black uppercase text-amber-200">
                                  3rd ODI Replacements
                                </span>
                              )}
                            </>
                          ) : isWomenFixture ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  applySquadPreservingXI(
                                    side.sideKey,
                                    IND_W_ODI_SQUAD,
                                    "IND-W ODI Squad"
                                  )
                                }
                                className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                                  isINDWSide
                                    ? "border-sky-400/60 bg-sky-500/25 text-sky-100 hover:bg-sky-500/35"
                                    : "border-sky-500/35 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20"
                                }`}
                              >
                                Load IND-W ODI
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  applySquadPreservingXI(
                                    side.sideKey,
                                    IND_W_T20I_SQUAD,
                                    "IND-W T20I Squad"
                                  )
                                }
                                className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                                  isINDWSide
                                    ? "border-sky-400/60 bg-sky-500/25 text-sky-100 hover:bg-sky-500/35"
                                    : "border-sky-500/35 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20"
                                }`}
                              >
                                Load IND-W T20I
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  applySquadPreservingXI(
                                    side.sideKey,
                                    SA_W_ODI_SQUAD,
                                    "SA-W ODI Squad"
                                  )
                                }
                                className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                                  isSAWSide
                                    ? "border-emerald-400/60 bg-emerald-500/25 text-emerald-100 hover:bg-emerald-500/35"
                                    : "border-emerald-500/35 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"
                                }`}
                              >
                                Load SA-W ODI
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  applySquadPreservingXI(
                                    side.sideKey,
                                    SA_W_ODI_SQUAD,
                                    "SA-W T20I Squad"
                                  )
                                }
                                className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                                  isSAWSide
                                    ? "border-emerald-400/60 bg-emerald-500/25 text-emerald-100 hover:bg-emerald-500/35"
                                    : "border-emerald-500/35 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"
                                }`}
                              >
                                Load SA-W T20I
                              </button>
                              <button
                                type="button"
                                disabled={savingSquads}
                                onClick={() =>
                                  void handleForceApplyPresetToFirestore(
                                    side.sideKey,
                                    IND_W_ODI_SQUAD,
                                    "IND-W ODI"
                                  )
                                }
                                title="Force-refresh Firestore squad pool with IND-W ODI without wiping scorecards"
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-2 py-1 text-[10px] font-extrabold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                              >
                                Force-Apply IND-W ODI
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  applySquadTemplate(
                                    side.sideKey,
                                    INDIA_ODI_SQUAD_TEMPLATE,
                                    "ODI"
                                  )
                                }
                                className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                                  isINDSide
                                    ? "border-sky-400/50 bg-sky-500/20 text-sky-100 hover:bg-sky-500/30"
                                    : "border-sky-500/35 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20"
                                }`}
                              >
                                Load IND ODI
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  applySquadTemplate(
                                    side.sideKey,
                                    INDIA_T20I_SQUAD_TEMPLATE,
                                    "T20I"
                                  )
                                }
                                className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                                  isINDSide
                                    ? "border-sky-400/50 bg-sky-500/20 text-sky-100 hover:bg-sky-500/30"
                                    : "border-sky-500/35 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20"
                                }`}
                              >
                                Load IND T20I
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  applySquadTemplate(
                                    side.sideKey,
                                    SL_ODI_SQUAD_2026,
                                    "ODI"
                                  )
                                }
                                className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                                  isSLSide
                                    ? "border-amber-400/60 bg-amber-500/25 text-amber-100 hover:bg-amber-500/35"
                                    : "border-amber-500/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                                }`}
                              >
                                Load SL ODI
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  applySquadTemplate(
                                    side.sideKey,
                                    SL_T20I_SQUAD_2026,
                                    "T20I"
                                  )
                                }
                                className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                                  isSLSide
                                    ? "border-amber-400/60 bg-amber-500/25 text-amber-100 hover:bg-amber-500/35"
                                    : "border-amber-500/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                                }`}
                              >
                                Load SL T20I
                              </button>
                            </>
                          )}
                          {!isWomenFixture && autoPreset && (
                            <button
                              type="button"
                              disabled={savingSquads}
                              onClick={() =>
                                void handleForceApplyPresetToFirestore(
                                  side.sideKey,
                                  autoPreset.template,
                                  autoPreset.label
                                )
                              }
                              title="Force-refresh Firestore squad pool without wiping scorecards"
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-2 py-1 text-[10px] font-extrabold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                            >
                              <RefreshCw className="h-2.5 w-2.5" />
                              Force-Apply {autoPreset.label}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              side.setList((prev) => [
                                ...prev,
                                {
                                  id: `${side.prefix}-${Date.now()}`,
                                  name: "",
                                  role: "Batter",
                                  isCaptain: false,
                                  isViceCaptain: false,
                                  isWicketkeeper: false,
                                  isPlayingXI: false,
                                },
                              ])
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-amber-400"
                          >
                            <Plus className="h-3 w-3" />
                            Add Player
                          </button>
                        </div>
                      </div>

                      {/* Playing XI Captain & Keeper Selectors */}
                      {side.list.length > 0 && (
                        <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-2.5 sm:grid-cols-2">
                          <div>
                            <label className="text-[10px] font-bold text-amber-300">
                              Playing XI Captain (C)
                            </label>
                            <select
                              value={side.captainId}
                              onChange={(e) => side.setCaptainId(e.target.value)}
                              className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-white"
                            >
                              <option value="">-- Select Captain --</option>
                              {side.list.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name || "Unnamed"}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="text-[10px] font-bold text-purple-300">
                              Playing XI Wicketkeeper (WK)
                            </label>
                            <select
                              value={side.keeperId}
                              onChange={(e) => side.setKeeperId(e.target.value)}
                              className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-white"
                            >
                              <option value="">-- Select Keeper --</option>
                              {side.list.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name || "Unnamed"}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )}

                      {/* Create Squad Player Form */}
                      <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-black uppercase tracking-wider text-emerald-300">
                            Create Squad Player
                          </span>
                          <span className="text-[10px] text-slate-400">
                            Appends to pool &amp; saves
                          </span>
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                          <input
                            type="text"
                            placeholder="Player Name *"
                            value={side.draft.name}
                            onChange={(e) =>
                              side.setDraft((d) => ({
                                ...d,
                                name: e.target.value,
                              }))
                            }
                            className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white sm:col-span-5"
                          />
                          <select
                            value={side.draft.role}
                            onChange={(e) =>
                              side.setDraft((d) => ({
                                ...d,
                                role: e.target.value,
                              }))
                            }
                            className="rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs text-slate-200 sm:col-span-4"
                          >
                            <option value="Batter">Batter</option>
                            <option value="All-Rounder">All-Rounder</option>
                            <option value="Wicketkeeper">Wicketkeeper</option>
                            <option value="Bowler">Bowler</option>
                          </select>
                          <input
                            type="text"
                            placeholder="Jersey #"
                            value={side.draft.jerseyNumber}
                            onChange={(e) =>
                              side.setDraft((d) => ({
                                ...d,
                                jerseyNumber: e.target.value,
                              }))
                            }
                            className="rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs text-white sm:col-span-3"
                          />
                        </div>

                        <DropzoneImageInput
                          value={side.draft.avatarUrl}
                          onChange={(val) =>
                            side.setDraft((d) => ({ ...d, avatarUrl: val }))
                          }
                          fit="cover"
                          placeholder="Player photo URL or drag & drop..."
                        />

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-3">
                            <label className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300">
                              <input
                                type="checkbox"
                                checked={side.draft.isCaptain}
                                onChange={(e) =>
                                  side.setDraft((d) => ({
                                    ...d,
                                    isCaptain: e.target.checked,
                                  }))
                                }
                              />
                              C
                            </label>
                            <label className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-300">
                              <input
                                type="checkbox"
                                checked={side.draft.isViceCaptain}
                                onChange={(e) =>
                                  side.setDraft((d) => ({
                                    ...d,
                                    isViceCaptain: e.target.checked,
                                  }))
                                }
                              />
                              VC
                            </label>
                            <label className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-300">
                              <input
                                type="checkbox"
                                checked={side.draft.isWicketkeeper}
                                onChange={(e) =>
                                  side.setDraft((d) => ({
                                    ...d,
                                    isWicketkeeper: e.target.checked,
                                  }))
                                }
                              />
                              WK
                            </label>
                          </div>

                          <button
                            type="button"
                            disabled={creatingPlayerSide === side.sideKey}
                            onClick={() => handleCreateSquadPlayer(side.sideKey)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-[11px] font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            {creatingPlayerSide === side.sideKey
                              ? "Saving..."
                              : "Add & Save Player"}
                          </button>
                        </div>
                      </div>

                      {/* Quick Bulk Paste */}
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={side.bulk}
                          onChange={(e) => side.setBulk(e.target.value)}
                          placeholder="Quick paste comma-separated names..."
                          className="flex-1 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-600"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const parsed = parseBulkNames(
                              side.bulk,
                              side.prefix
                            );
                            if (parsed.length > 0) {
                              side.setList((prev) => [...prev, ...parsed]);
                              side.setBulk("");
                            }
                          }}
                          className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-[11px] font-bold text-sky-200 hover:bg-sky-500/25"
                        >
                          Import
                        </button>
                      </div>

                      <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                        {side.list.map((player, idx) => (
                          <div
                            key={player.id}
                            className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/75 p-2.5"
                          >
                            <input
                              type="text"
                              value={player.name}
                              placeholder={`Player ${idx + 1}`}
                              onChange={(e) =>
                                side.setList((prev) =>
                                  prev.map((p, i) =>
                                    i === idx
                                      ? { ...p, name: e.target.value }
                                      : p
                                  )
                                )
                              }
                              className="min-w-[140px] flex-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white"
                            />
                            <select
                              value={player.role}
                              onChange={(e) =>
                                side.setList((prev) =>
                                  prev.map((p, i) =>
                                    i === idx
                                      ? { ...p, role: e.target.value }
                                      : p
                                  )
                                )
                              }
                              className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-slate-200"
                            >
                              <option value="Batter">Batter</option>
                              <option value="All-Rounder">All-Rounder</option>
                              <option value="Wicketkeeper">Wicketkeeper</option>
                              <option value="Bowler">Bowler</option>
                            </select>

                            <label className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300">
                              <input
                                type="checkbox"
                                checked={Boolean(player.isCaptain)}
                                onChange={(e) =>
                                  side.setList((prev) =>
                                    prev.map((p, i) =>
                                      i === idx
                                        ? { ...p, isCaptain: e.target.checked }
                                        : p
                                    )
                                  )
                                }
                              />
                              C
                            </label>
                            <label className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-300">
                              <input
                                type="checkbox"
                                checked={Boolean(player.isViceCaptain)}
                                onChange={(e) =>
                                  side.setList((prev) =>
                                    prev.map((p, i) =>
                                      i === idx
                                        ? {
                                            ...p,
                                            isViceCaptain: e.target.checked,
                                          }
                                        : p
                                    )
                                  )
                                }
                              />
                              VC
                            </label>
                            <label className="inline-flex items-center gap-1 text-[10px] font-bold text-purple-300">
                              <input
                                type="checkbox"
                                checked={Boolean(player.isWicketkeeper)}
                                onChange={(e) =>
                                  side.setList((prev) =>
                                    prev.map((p, i) =>
                                      i === idx
                                        ? {
                                            ...p,
                                            isWicketkeeper: e.target.checked,
                                          }
                                        : p
                                    )
                                  )
                                }
                              />
                              WK
                            </label>
                            <label className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300">
                              <input
                                type="checkbox"
                                checked={side.xiIds.includes(player.id)}
                                onChange={() =>
                                  togglePlayingXIMember(
                                    side.sideKey,
                                    player.id
                                  )
                                }
                              />
                              XI
                            </label>

                            <button
                              type="button"
                              aria-label="Remove squad player"
                              onClick={() =>
                                side.setList((prev) =>
                                  prev.filter((_, i) => i !== idx)
                                )
                              }
                              className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>

                            <div className="flex w-full flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={player.jerseyNumber ?? ""}
                                placeholder="#"
                                title="Jersey Number"
                                onChange={(e) =>
                                  side.setList((prev) =>
                                    prev.map((p, i) =>
                                      i === idx
                                        ? {
                                            ...p,
                                            jerseyNumber: e.target.value,
                                          }
                                        : p
                                    )
                                  )
                                }
                                className="w-12 rounded-lg border border-slate-800/80 bg-slate-900 px-2 py-1 text-center text-[11px] text-slate-200 placeholder:text-slate-600"
                              />
                              <div className="min-w-[180px] flex-1">
                                <DropzoneImageInput
                                  value={player.avatarUrl ?? ""}
                                  onChange={(val) =>
                                    side.setList((prev) =>
                                      prev.map((p, i) =>
                                        i === idx
                                          ? { ...p, avatarUrl: val }
                                          : p
                                      )
                                    )
                                  }
                                  fit="cover"
                                  compact
                                  placeholder="Drop player photo or paste URL..."
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}

              {/* Support Staff Editor (Team A & Team B) */}
              {selectedMatch && (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {(
                    [
                      {
                        label: `${selectedMatch.teamAName} (${selectedMatch.teamACode}) Support Staff`,
                        staffList: supportStaffA,
                        setStaffList: setSupportStaffA,
                      },
                      {
                        label: `${selectedMatch.teamBName} (${selectedMatch.teamBCode}) Support Staff`,
                        staffList: supportStaffB,
                        setStaffList: setSupportStaffB,
                      },
                    ] as const
                  ).map((stSide) => (
                    <div
                      key={stSide.label}
                      className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-4"
                    >
                      <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                        <h3 className="text-sm font-black text-amber-300">
                          {stSide.label} ({stSide.staffList.length})
                        </h3>
                        <button
                          type="button"
                          onClick={() =>
                            stSide.setStaffList((prev) => [
                              ...prev,
                              { name: "", role: "Head Coach", avatarUrl: "" },
                            ])
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-amber-400"
                        >
                          <Plus className="h-3 w-3" />
                          Add Staff
                        </button>
                      </div>

                      {stSide.staffList.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          No support staff added yet.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {stSide.staffList.map((member, si) => (
                            <div
                              key={`staff-${si}`}
                              className="grid grid-cols-1 gap-2 rounded-xl border border-slate-800 bg-slate-950/75 p-2.5 sm:grid-cols-12 sm:items-center"
                            >
                              <input
                                type="text"
                                placeholder="Coach / Staff Name"
                                value={member.name}
                                onChange={(e) =>
                                  stSide.setStaffList((prev) =>
                                    prev.map((m, idx) =>
                                      idx === si
                                        ? { ...m, name: e.target.value }
                                        : m
                                    )
                                  )
                                }
                                className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white sm:col-span-4"
                              />
                              <input
                                type="text"
                                placeholder="Role (e.g. Head Coach)"
                                value={member.role}
                                onChange={(e) =>
                                  stSide.setStaffList((prev) =>
                                    prev.map((m, idx) =>
                                      idx === si
                                        ? { ...m, role: e.target.value }
                                        : m
                                    )
                                  )
                                }
                                className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 sm:col-span-4"
                              />
                              <div className="sm:col-span-3">
                                <DropzoneImageInput
                                  value={member.avatarUrl ?? ""}
                                  onChange={(val) =>
                                    stSide.setStaffList((prev) =>
                                      prev.map((m, idx) =>
                                        idx === si
                                          ? { ...m, avatarUrl: val }
                                          : m
                                      )
                                    )
                                  }
                                  fit="cover"
                                  compact
                                  placeholder="Photo URL or drop..."
                                />
                              </div>
                              <button
                                type="button"
                                aria-label="Remove support staff"
                                onClick={() =>
                                  stSide.setStaffList((prev) =>
                                    prev.filter((_, idx) => idx !== si)
                                  )
                                }
                                className="flex items-center justify-center rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:text-rose-300 sm:col-span-1"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </form>
          )}
        </div>
      )}

      {/* TAB 2: PLAYING XI MULTI-SELECT PICKER */}
      {tab === "playing_xi" && (
        <div className="space-y-4">
          {matches.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/60 p-8 text-center text-xs text-slate-400">
              Add a fixture first in <strong>0. Fixtures &amp; Series</strong>{" "}
              before picking Playing XI.
            </div>
          ) : (
            <form onSubmit={handleSaveSquads} className="space-y-4">
              <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex-1">
                  <label className="text-[11px] font-semibold text-slate-400">
                    Select Match for Playing XI
                  </label>
                  <select
                    value={selectedMatch?.id ?? ""}
                    onChange={(e) => {
                      const found = matches.find(
                        (m) => m.id === e.target.value
                      );
                      if (found) loadMatchIntoEditors(found);
                    }}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold text-white focus:border-emerald-400 focus:outline-none"
                  >
                    {matches.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.teamACode} vs {m.teamBCode} — {m.seriesName} (
                        {m.matchTitle})
                      </option>
                    ))}
                  </select>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-bold text-emerald-200">
                  <input
                    type="checkbox"
                    checked={squadDeclared}
                    onChange={(e) => setSquadDeclared(e.target.checked)}
                    className="h-4 w-4 rounded accent-emerald-500"
                  />
                  Squad &amp; XI Declared (Visible Publicly)
                </label>

                <button
                  type="submit"
                  disabled={savingSquads}
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  {savingSquads ? "Saving XI..." : "Save Playing XI"}
                </button>
              </div>

              {selectedMatch && (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {(
                    [
                      {
                        sideKey: "A" as const,
                        label: `${selectedMatch.teamAName} (${selectedMatch.teamACode})`,
                        pool: teamASquad,
                        setPool: setTeamASquad,
                        xiIds: playingXIA,
                        captainId: playingXICaptainA,
                        setCaptainId: setPlayingXICaptainA,
                        keeperId: playingXIKeeperA,
                        setKeeperId: setPlayingXIKeeperA,
                      },
                      {
                        sideKey: "B" as const,
                        label: `${selectedMatch.teamBName} (${selectedMatch.teamBCode})`,
                        pool: teamBSquad,
                        setPool: setTeamBSquad,
                        xiIds: playingXIB,
                        captainId: playingXICaptainB,
                        setCaptainId: setPlayingXICaptainB,
                        keeperId: playingXIKeeperB,
                        setKeeperId: setPlayingXIKeeperB,
                      },
                    ] as const
                  ).map((side) => (
                    <div
                      key={side.sideKey}
                      className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                        <div>
                          <h3 className="text-sm font-black text-white">
                            {side.label}
                          </h3>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2">
                            <span
                              className={`text-xs font-extrabold ${
                                side.xiIds.length === 11
                                  ? "text-emerald-300"
                                  : "text-amber-300"
                              }`}
                            >
                              Playing XI: {side.xiIds.length} / 11
                            </span>
                            {side.xiIds.length !== 11 && (
                              <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-black uppercase text-amber-200">
                                {side.xiIds.length < 11
                                  ? `Select ${11 - side.xiIds.length} more`
                                  : `Remove ${side.xiIds.length - 11}`}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {previousMatchInSeries && (
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyXIFromPreviousMatch(side.sideKey)
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                            >
                              <Copy className="h-3 w-3" />
                              Copy XI from {previousMatchInSeries.matchTitle}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setTab("squads")}
                            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-bold text-sky-300 hover:border-sky-400"
                          >
                            Edit Squad Pool →
                          </button>
                        </div>
                      </div>

                      {side.pool.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
                          No players in {side.label} pool yet. Add players or
                          load a preset in <strong>1. Squads</strong>.
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-2.5 sm:grid-cols-2">
                            <div>
                              <label className="text-[10px] font-bold text-amber-300">
                                Captain (C)
                              </label>
                              <select
                                value={side.captainId}
                                onChange={(e) =>
                                  side.setCaptainId(e.target.value)
                                }
                                className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-white"
                              >
                                <option value="">-- Select Captain --</option>
                                {side.pool.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="text-[10px] font-bold text-purple-300">
                                Wicketkeeper (WK)
                              </label>
                              <select
                                value={side.keeperId}
                                onChange={(e) =>
                                  side.setKeeperId(e.target.value)
                                }
                                className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-white"
                              >
                                <option value="">-- Select Keeper --</option>
                                {side.pool.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
                            {side.pool.map((player, pIdx) => {
                              const checked = side.xiIds.includes(player.id);
                              return (
                                <div
                                  key={player.id}
                                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                                    checked
                                      ? "border-emerald-500/45 bg-emerald-500/10"
                                      : "border-slate-800 bg-slate-950/70"
                                  }`}
                                >
                                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() =>
                                        togglePlayingXIMember(
                                          side.sideKey,
                                          player.id
                                        )
                                      }
                                      className="h-4 w-4 shrink-0 accent-emerald-500"
                                    />
                                    {player.avatarUrl ? (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img
                                        src={player.avatarUrl}
                                        alt={player.name}
                                        className="h-7 w-7 shrink-0 rounded-full border border-slate-700 object-cover"
                                      />
                                    ) : (
                                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-[10px] font-black text-slate-300">
                                        {player.jerseyNumber ||
                                          player.name.slice(0, 2).toUpperCase()}
                                      </span>
                                    )}
                                    <div className="min-w-0">
                                      <div className="truncate font-bold text-white">
                                        {player.name}
                                        {side.captainId === player.id && (
                                          <span className="ml-1 text-amber-300">
                                            (C)
                                          </span>
                                        )}
                                        {side.keeperId === player.id && (
                                          <span className="ml-1 text-purple-300">
                                            (WK)
                                          </span>
                                        )}
                                        {player.isViceCaptain && (
                                          <span className="ml-1 text-sky-300">
                                            (VC)
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[10px] text-slate-400">
                                        {player.role}
                                      </div>
                                    </div>
                                  </label>

                                  <label className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(player.isViceCaptain)}
                                      onChange={(e) =>
                                        side.setPool((prev) =>
                                          prev.map((p, i) =>
                                            i === pIdx
                                              ? {
                                                  ...p,
                                                  isViceCaptain:
                                                    e.target.checked,
                                                }
                                              : p
                                          )
                                        )
                                      }
                                    />
                                    VC
                                  </label>
                                </div>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </form>
          )}
        </div>
      )}

      {/* TAB 4: OVER CHECKPOINTS (15 / 20 / 30 OV) */}
      {tab === "checkpoints" && (
        <div className="space-y-4">
          {matches.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/60 p-8 text-center text-xs text-slate-400">
              Add a fixture first in <strong>0. Fixtures &amp; Series</strong>{" "}
              before logging over checkpoints.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <form
                onSubmit={handleSaveCheckpointEntry}
                className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 lg:col-span-5"
              >
                <div>
                  <h2 className="text-base font-black text-white">
                    Log Over Checkpoint
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Record quick milestone snapshots after 15, 20, 30, 40, or 50
                    overs while following ball-by-ball action.
                  </p>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-400">
                    Select Match
                  </label>
                  <select
                    value={selectedMatch?.id ?? ""}
                    onChange={(e) => {
                      const found = matches.find(
                        (m) => m.id === e.target.value
                      );
                      if (found) loadMatchIntoEditors(found);
                    }}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold text-white focus:border-emerald-400 focus:outline-none"
                  >
                    {matches.map((m) => (
                      <option key={m.id} value={m.id}>
                        [{m.status}] {m.teamACode} vs {m.teamBCode} —{" "}
                        {m.matchTitle}
                      </option>
                    ))}
                  </select>
                </div>

                {/* One-click Over Preset Buttons */}
                <div>
                  <label className="text-[11px] font-semibold text-slate-400">
                    Quick Over Presets
                  </label>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {[10, 15, 20, 30, 40, 50].map((presetOv) => (
                      <button
                        key={presetOv}
                        type="button"
                        onClick={() => setCpOver(presetOv)}
                        className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-extrabold transition ${
                          cpOver === presetOv
                            ? "border-amber-400 bg-amber-500/20 text-amber-200"
                            : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500"
                        }`}
                      >
                        {presetOv} Ov
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400">
                      Innings
                    </label>
                    <select
                      value={cpInningsIndex}
                      onChange={(e) =>
                        setCpInningsIndex(Number(e.target.value) || 0)
                      }
                      className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold text-white"
                    >
                      <option value={0}>
                        1st Innings ({selectedMatch?.teamACode ?? "Team A"})
                      </option>
                      <option value={1}>
                        2nd Innings ({selectedMatch?.teamBCode ?? "Team B"})
                      </option>
                      <option value={2}>3rd Innings (Test)</option>
                      <option value={3}>4th Innings (Test)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-400">
                      Over Number *
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      required
                      value={cpOver}
                      onChange={(e) => setCpOver(Number(e.target.value) || 0)}
                      className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold text-amber-300"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-400">
                      Team Score *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. 112/2"
                      value={cpTeamScore}
                      onChange={(e) => setCpTeamScore(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold text-emerald-300"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-400">
                      Wickets Lost
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={cpWickets}
                      onChange={(e) =>
                        setCpWickets(
                          Math.min(10, Math.max(0, Number(e.target.value) || 0))
                        )
                      }
                      className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold text-white"
                    />
                  </div>

                  <div className="col-span-2">
                    <label className="text-[11px] font-semibold text-slate-400">
                      Run Rate (optional)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 7.47"
                      value={cpRunRate}
                      onChange={(e) => setCpRunRate(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>

                  <div className="col-span-2">
                    <label className="text-[11px] font-semibold text-slate-400">
                      Milestone / Partnership Note
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Rohit 62*(44), Gill 38*(36) — strong powerplay start"
                      value={cpNote}
                      onChange={(e) => setCpNote(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-sky-200">
                  <input
                    type="checkbox"
                    checked={cpUpdateLiveNote}
                    onChange={(e) => setCpUpdateLiveNote(e.target.checked)}
                    className="h-4 w-4 accent-sky-500"
                  />
                  Also update match Live Snapshot Note
                </label>

                <button
                  type="submit"
                  disabled={savingCheckpoints}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  {savingCheckpoints
                    ? "Saving Checkpoint..."
                    : `Save ${cpOver} Ov Checkpoint`}
                </button>
              </form>

              <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 lg:col-span-7">
                <h2 className="text-base font-bold text-white">
                  Saved Over Checkpoints ({checkpoints.length})
                </h2>

                {checkpoints.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-800 py-10 text-center text-xs text-slate-500">
                    No over checkpoints logged for this match yet. Select a
                    preset like 15 Ov or 20 Ov on the left to post a quick
                    update.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {checkpoints.map((cp, idx) => (
                      <div
                        key={`${cp.inningsIndex}-${cp.over}-${idx}`}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/75 p-3.5"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-black text-amber-200">
                              Inn {cp.inningsIndex + 1} • {cp.over} Ov
                            </span>
                            <span className="font-mono text-sm font-black text-emerald-300">
                              {cp.teamScore}
                            </span>
                            {cp.runRate && (
                              <span className="text-[11px] font-semibold text-slate-400">
                                RR {cp.runRate}
                              </span>
                            )}
                          </div>
                          {cp.note && (
                            <p className="mt-1 text-xs text-slate-300">
                              {cp.note}
                            </p>
                          )}
                          <p className="mt-0.5 text-[10px] text-slate-500">
                            Updated {new Date(cp.updatedAt).toLocaleString()}
                          </p>
                        </div>

                        <button
                          type="button"
                          aria-label="Delete checkpoint"
                          disabled={savingCheckpoints}
                          onClick={() => handleDeleteCheckpoint(idx)}
                          className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-400 hover:border-rose-500/50 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Mobile-First Sticky Compact Action Bar (<768px, 44px+ tap targets) */}
      {selectedMatch && (
        <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-2 overflow-x-hidden border-t border-slate-800/90 bg-slate-950/95 px-3 py-2.5 shadow-[0_-8px_24px_rgba(0,0,0,0.55)] backdrop-blur-xl md:hidden">
          <button
            type="button"
            disabled={savingLiveCenter}
            onClick={() => void handleSaveLiveCenter()}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 text-xs font-black text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
          >
            <Save className="h-4 w-4 shrink-0" />
            <span className="truncate">
              {savingLiveCenter ? "Saving..." : "Save Live"}
            </span>
          </button>
          <button
            type="button"
            disabled={savingSquads}
            onClick={(e) => void handleSaveSquads(e)}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-sky-400/50 bg-sky-500/20 px-3 text-xs font-black text-sky-100 transition hover:bg-sky-500/30 disabled:opacity-50"
          >
            <Users className="h-4 w-4 shrink-0" />
            <span className="truncate">
              {savingSquads ? "Saving..." : "Save Squads"}
            </span>
          </button>
          <button
            type="button"
            disabled={ballUndoStack.length === 0 || savingLiveCenter}
            onClick={() => void handleUndoLastBall()}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs font-bold text-slate-200 transition hover:border-slate-500 hover:text-white disabled:opacity-40"
          >
            <RotateCcw className="h-4 w-4 shrink-0" />
            <span>Undo</span>
          </button>
        </div>
      )}

      {/* Concussion Substitute (ICC 1.2.7) & Team News Quick Tools */}
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {selectedMatch && (
          <div className="space-y-3 rounded-2xl border border-amber-500/35 bg-slate-900/75 p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
                Concussion Substitute (ICC Clause 1.2.7)
              </h3>
              <span className="text-[10px] font-bold text-slate-400">
                {concussionSubs.length} logged
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                value={concTeamSide}
                onChange={(e) => setConcTeamSide(e.target.value as "A" | "B")}
                className="min-h-[40px] rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-white"
              >
                <option value="A">Team A ({selectedMatch.teamACode})</option>
                <option value="B">Team B ({selectedMatch.teamBCode})</option>
              </select>
              <select
                value={concRole}
                onChange={(e) =>
                  setConcRole(e.target.value as ConcussionRoleCategory)
                }
                className="min-h-[40px] rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-white"
              >
                <option value="BATTER">Batter</option>
                <option value="BOWLER">Bowler</option>
                <option value="ALL_ROUNDER">All-Rounder</option>
                <option value="WICKET_KEEPER">Wicket-Keeper</option>
              </select>
              <input
                type="text"
                value={concReplacedName}
                onChange={(e) => setConcReplacedName(e.target.value)}
                placeholder="Replaced player (ineligible)"
                className="min-h-[40px] rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-white"
              />
              <input
                type="text"
                value={concReplacementName}
                onChange={(e) => setConcReplacementName(e.target.value)}
                placeholder="Replacement player (active)"
                className="min-h-[40px] rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-white"
              />
              <input
                type="text"
                value={concPenaltyNote}
                onChange={(e) => setConcPenaltyNote(e.target.value)}
                placeholder="Inherited warnings / penalty time (optional)"
                className="min-h-[40px] rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-white"
              />
              <input
                type="text"
                value={concIncidentNote}
                onChange={(e) => setConcIncidentNote(e.target.value)}
                placeholder="Incident note (optional)"
                className="min-h-[40px] rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-white"
              />
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={concRefereeApproved}
                  onChange={(e) => setConcRefereeApproved(e.target.checked)}
                />
                Referee Approved
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={concAllowBowling}
                  onChange={(e) => setConcAllowBowling(e.target.checked)}
                />
                Allow Bowling
              </label>
            </div>
            <button
              type="button"
              onClick={() => {
                const repOut = concReplacedName.trim();
                const repIn = concReplacementName.trim();
                if (!repOut || !repIn) {
                  setNotice({
                    kind: "error",
                    text: "Enter both replaced and replacement player names.",
                  });
                  return;
                }
                const nowMs = Date.now();
                const nextEntry: MatchConcussionSubstitute = {
                  id: `conc-${nowMs}`,
                  teamSide: concTeamSide,
                  replacedPlayerId: repOut.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
                  replacedPlayerName: repOut,
                  replacementPlayerId: repIn.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
                  replacementPlayerName: repIn,
                  roleCategory: concRole,
                  refereeApproved: concRefereeApproved,
                  allowBowling: concAllowBowling,
                  ...(concPenaltyNote.trim()
                    ? { inheritedWarningsOrPenaltyTime: concPenaltyNote.trim() }
                    : {}),
                  ...(concIncidentNote.trim()
                    ? { incidentNote: concIncidentNote.trim() }
                    : {}),
                  timestamp: nowMs,
                };
                setConcussionSubs((prev) => [...prev, nextEntry]);
                setCommentaryFeed((prev) => [
                  {
                    id: buildCommentaryId(new Date(nowMs).toISOString()),
                    over: scoreInnings[liveInningsIndex]?.overs || "0.0",
                    kind: "note",
                    text: `CONCUSSION SUB (ICC 1.2.7): ${repIn} replaces ${repOut} (${concRole}, ${concAllowBowling ? "bowling allowed" : "batting & fielding only"}).`,
                    createdAt: new Date(nowMs).toISOString(),
                    inningsIndex: liveInningsIndex,
                  },
                  ...prev,
                ]);
                setConcReplacedName("");
                setConcReplacementName("");
                setConcPenaltyNote("");
                setConcIncidentNote("");
                setNotice({
                  kind: "success",
                  text: `Logged concussion substitute ${repIn} for ${repOut}. Click "Save Live" to persist.`,
                });
              }}
              className="min-h-[42px] rounded-xl bg-amber-500 px-3.5 text-xs font-black text-slate-950 hover:bg-amber-400"
            >
              Log Concussion Substitute
            </button>
          </div>
        )}

        <div className="space-y-3 rounded-2xl border border-sky-500/35 bg-slate-900/75 p-4">
          <h3 className="text-xs font-black uppercase tracking-wider text-sky-300">
            Team News Desk (/teams/india-men &amp; /teams/india-women)
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <select
              value={tnewsTeam}
              onChange={(e) =>
                setTnewsTeam(e.target.value as "india-men" | "india-women")
              }
              className="min-h-[40px] rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-white"
            >
              <option value="india-men">India Men</option>
              <option value="india-women">India Women</option>
            </select>
            <select
              value={tnewsCategory}
              onChange={(e) =>
                setTnewsCategory(
                  e.target.value as
                    | "SQUAD"
                    | "MATCH"
                    | "INJURY"
                    | "MILESTONE"
                    | "GENERAL"
                )
              }
              className="min-h-[40px] rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-white"
            >
              <option value="GENERAL">General</option>
              <option value="SQUAD">Squad</option>
              <option value="MATCH">Match</option>
              <option value="INJURY">Injury</option>
              <option value="MILESTONE">Milestone</option>
            </select>
          </div>
          <input
            type="text"
            value={tnewsHeadline}
            onChange={(e) => setTnewsHeadline(e.target.value)}
            placeholder="Headline"
            className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white"
          />
          <textarea
            value={tnewsSummary}
            onChange={(e) => setTnewsSummary(e.target.value)}
            rows={2}
            placeholder="Brief update summary..."
            className="w-full rounded-xl border border-slate-700 bg-slate-950 p-2.5 text-xs text-white"
          />
          <button
            type="button"
            disabled={savingTnews}
            onClick={() => {
              if (!db || !tnewsHeadline.trim() || !tnewsSummary.trim()) {
                setNotice({
                  kind: "error",
                  text: "Enter both a headline and summary for Team News.",
                });
                return;
              }
              setSavingTnews(true);
              void saveTeamNewsItem(db, {
                teamSlug: tnewsTeam,
                headline: tnewsHeadline,
                summary: tnewsSummary,
                category: tnewsCategory,
              })
                .then(() => {
                  setTnewsHeadline("");
                  setTnewsSummary("");
                  setNotice({
                    kind: "success",
                    text: `Published team news to /teams/${tnewsTeam}.`,
                  });
                })
                .catch((err) => {
                  setNotice({
                    kind: "error",
                    text:
                      err instanceof Error
                        ? err.message
                        : "Failed to publish team news.",
                  });
                })
                .finally(() => setSavingTnews(false));
            }}
            className="min-h-[42px] rounded-xl bg-sky-500 px-3.5 text-xs font-black text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            {savingTnews ? "Publishing..." : "Publish Team News"}
          </button>
        </div>
      </div>
    </div>
  );
}
