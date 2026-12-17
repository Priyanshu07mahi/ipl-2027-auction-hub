"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Ban,
  CheckCircle2,
  Coffee,
  Crown,
  Flag,
  Flame,
  Gavel,
  Globe,
  Link2,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  Timer,
  Trash2,
  Undo2,
  Upload,
  Volume2,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { db } from "@/lib/firebase";
import { formatRupeesFromLakh, getSetDisplayLabel } from "@/lib/formatters";
import { playIplTrumpetCue } from "@/lib/soundEffects";
import {
  compressImageFileToDataUrl,
  compressImageUrlToDataUrl,
  extractImageFromDataTransfer,
  ImageCorsBlockedError,
} from "@/lib/imageCompressor";
import {
  addCustomOrAcceleratedPlayer,
  cancelLiveLot,
  canTeamBid,
  deleteActivityFeedItem,
  endAuctionLifecycle,
  getNextBidLakh,
  markRemainingUpcomingAsUnsold,
  placeTeamBid,
  putPlayerUnderHammer,
  reAuctionUnsoldPlayer,
  resetAllTestAuctionData,
  resolveHammerSold,
  resolveHammerUnsold,
  restartAuctionForNextYear,
  resumeAuctionFromBreak,
  sanitizeTeamLeadership,
  startAcceleratedAuction,
  startAuctionBreak,
  startOfficialLiveAuction,
  triggerIplTrumpet,
  undoLastBid,
  updateTeamLeadership,
} from "@/lib/auctionEngine";
import { deleteTradeBanner, isTradeBannerActive } from "@/lib/rosterEngine";
import { formatCountdownMmSs } from "@/components/BreakCountdownOverlay";
import {
  ActivityItem,
  AuctionPlayer,
  LiveAuctionDoc,
  PlayerRole,
  TeamDoc,
  TradeBannerDoc,
} from "@/types/ipl";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { TeamLogoBadge } from "@/components/TeamLogoBadge";
import { AdminSupportStaffPanel } from "@/components/AdminSupportStaffPanel";

function formatSafeActivityTime(val: unknown): string {
  if (typeof val === "number" && Number.isFinite(val) && val > 0) {
    return new Date(val).toLocaleString();
  }
  if (
    val &&
    typeof val === "object" &&
    "toMillis" in val &&
    typeof (val as { toMillis: unknown }).toMillis === "function"
  ) {
    try {
      return new Date(
        (val as { toMillis: () => number }).toMillis()
      ).toLocaleString();
    } catch {
      return "Unknown time";
    }
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toLocaleString();
  }
  if (typeof val === "string" && val.trim()) {
    const parsed = Date.parse(val);
    if (!Number.isNaN(parsed)) return new Date(parsed).toLocaleString();
  }
  return "Unknown time";
}

interface AdminAuctionConsoleProps {
  teams: TeamDoc[];
  players: AuctionPlayer[];
  liveState: LiveAuctionDoc | null;
  tradeBanner?: TradeBannerDoc | null;
  activityItems?: ActivityItem[];
  onNotice?: (notice: { kind: "success" | "error"; text: string }) => void;
  onLocalTrumpetTriggered?: (cueId: string) => void;
}

const ROLE_FILTERS: Array<"ALL" | PlayerRole> = [
  "ALL",
  "Batter",
  "All-Rounder",
  "Wicketkeeper",
  "Fast Bowler",
  "Spinner",
];

const OVERRIDE_INCREMENTS = [5, 10, 20, 25, 50];

const QUICK_SET_PILLS = [
  { key: "ALL", label: "All Sets" },
  { key: "1", label: "Set 1: Batters" },
  { key: "2", label: "Set 2: All-Rounders" },
  { key: "3", label: "Set 3: Keepers" },
  { key: "4", label: "Set 4: Fast Bowlers" },
  { key: "5", label: "Set 5: Spinners" },
];

const BREAK_PRESETS = [
  "Tea Break",
  "Lunch Break",
  "Dinner Break",
  "Strategy Break",
];

const BREAK_DURATIONS = [5, 10, 15, 30, 45, 60];
const ACC_PRICE_CHIPS = [30, 50, 75, 100, 150, 200];

const ACC_ROLE_OPTIONS: Array<{ value: PlayerRole; label: string }> = [
  { value: "Batter", label: "Batter (BATSMAN)" },
  { value: "Fast Bowler", label: "Fast Bowler (BOWLER)" },
  { value: "Spinner", label: "Spinner (BOWLER)" },
  { value: "All-Rounder", label: "All-Rounder (ALL_ROUNDER)" },
  { value: "Wicketkeeper", label: "Wicketkeeper (WK_BATTER)" },
];

export function AdminAuctionConsole({
  teams,
  players,
  liveState,
  tradeBanner,
  activityItems = [],
  onNotice,
  onLocalTrumpetTriggered,
}: AdminAuctionConsoleProps) {
  const [queueSearch, setQueueSearch] = useState("");
  const [setFilter, setSetFilter] = useState<string>("ALL");
  const [roleFilter, setRoleFilter] = useState<"ALL" | PlayerRole>("ALL");
  const [overrideIncrement, setOverrideIncrement] = useState<number | null>(
    null
  );
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [lifecycleModal, setLifecycleModal] = useState<
    | null
    | "END_AUCTION"
    | "RESTART_NEXT_YEAR"
    | "RESET_TEST_BIDS"
    | "MARK_UPCOMING_UNSOLD"
  >(null);
  const [markRemainingUnsoldOnEnd, setMarkRemainingUnsoldOnEnd] =
    useState(true);
  const [confirmDeleteTradeBanner, setConfirmDeleteTradeBanner] =
    useState(false);
  const [confirmDeleteActivityId, setConfirmDeleteActivityId] = useState<
    string | null
  >(null);
  const [confirmGoLive, setConfirmGoLive] = useState(false);
  const [confirmAccelerated, setConfirmAccelerated] = useState(false);
  const [highlightedPlayerId, setHighlightedPlayerId] = useState<string | null>(
    null
  );
  const [breakLabel, setBreakLabel] = useState("Tea Break");
  const [breakDuration, setBreakDuration] = useState(15);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [allowTestReset, setAllowTestReset] = useState(false);
  const [leadershipTeamCode, setLeadershipTeamCode] = useState<string>("CSK");

  // Add Accelerated / Custom Player Creator state
  const [showAccCreator, setShowAccCreator] = useState(false);
  const [accName, setAccName] = useState("");
  const [accRole, setAccRole] = useState<PlayerRole>("Batter");
  const [accOverseas, setAccOverseas] = useState(false);
  const [accCountry, setAccCountry] = useState("India");
  const [accBasePriceLakh, setAccBasePriceLakh] = useState(30);
  const [accImageUrl, setAccImageUrl] = useState("");
  const [accCompressing, setAccCompressing] = useState(false);
  const [accDragOver, setAccDragOver] = useState(false);
  const [accPhotoNotice, setAccPhotoNotice] = useState<string | null>(null);

  useEffect(() => {
    const checkDateCutoff = () => {
      const now = new Date();
      const cutoff = new Date(2026, 11, 17, 0, 0, 0); // Dec 17, 2026 00:00:00 local
      const canShow = now < cutoff;
      setAllowTestReset((prev) => (prev === canShow ? prev : canShow));
    };
    const initTimer = window.setTimeout(checkDateCutoff, 0);
    const interval = window.setInterval(checkDateCutoff, 60_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, []);

  const activeBreak =
    liveState?.status === "BREAK" && liveState.breakInfo?.active
      ? liveState.breakInfo
      : null;

  useEffect(() => {
    if (!activeBreak) return;
    const immediate = window.setTimeout(() => setNowMs(Date.now()), 0);
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(timer);
    };
  }, [activeBreak]);

  const isAuctionEnded = liveState?.status === "ENDED";
  const isLive = liveState?.status === "LIVE" && Boolean(liveState.playerId);
  const totalUpcomingCount = useMemo(
    () => players.filter((p) => p.status === "UPCOMING").length,
    [players]
  );
  const hasActiveTradeBanner = isTradeBannerActive(tradeBanner);
  const bidHistory = Array.isArray(liveState?.bidHistory)
    ? liveState.bidHistory
    : [];
  const hasAnyBid = Boolean(liveState?.leadingTeam) || bidHistory.length > 0;

  const nextBidLakh = useMemo(() => {
    if (!liveState || !isLive) return 0;
    const safeCurrentBid = Math.round(Number(liveState.currentBidLakh) || 0);
    if (overrideIncrement !== null) {
      return safeCurrentBid + overrideIncrement;
    }
    return getNextBidLakh(
      safeCurrentBid,
      liveState.basePriceLakh,
      hasAnyBid
    );
  }, [liveState, isLive, overrideIncrement, hasAnyBid]);

  const setOptions = useMemo(() => {
    const map = new Map<number, string>();
    for (const p of players) {
      if (!map.has(p.setNo)) {
        map.set(p.setNo, p.setCode);
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([setNo, setCode]) => ({
        setNo,
        setCode,
        label: getSetDisplayLabel(setNo, setCode),
      }));
  }, [players]);

  const upcomingPool = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    const list = players.filter((p) => {
      if (!p.optedIn || p.status !== "UPCOMING") return false;
      if (setFilter !== "ALL" && String(p.setNo) !== setFilter) return false;
      if (roleFilter !== "ALL" && p.role !== roleFilter) return false;
      if (q) {
        const hay = `${p.name} ${p.country} ${p.setCode} ${p.role}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort(
      (a, b) =>
        a.setNo - b.setNo || a.srNo - b.srNo || a.name.localeCompare(b.name)
    );
    return list;
  }, [players, queueSearch, setFilter, roleFilter]);

  const groupedUpcoming = useMemo(() => {
    const groups: Array<{
      setNo: number;
      setCode: string;
      label: string;
      items: AuctionPlayer[];
    }> = [];

    for (const p of upcomingPool) {
      const last = groups[groups.length - 1];
      if (last && last.setNo === p.setNo) {
        last.items.push(p);
      } else {
        groups.push({
          setNo: p.setNo,
          setCode: p.setCode,
          label: getSetDisplayLabel(p.setNo, p.setCode),
          items: [p],
        });
      }
    }
    return groups;
  }, [upcomingPool]);

  const nextInSetPlayer = upcomingPool[0] ?? null;

  const unsoldPool = useMemo(() => {
    const list = players.filter((p) => p.status === "UNSOLD" && p.optedIn);
    list.sort(
      (a, b) =>
        a.setNo - b.setNo || a.srNo - b.srNo || a.name.localeCompare(b.name)
    );
    return list;
  }, [players]);

  const leadingTeamObj = liveState?.leadingTeam
    ? teams.find((t) => t.code === liveState.leadingTeam) ?? null
    : null;

  async function runEngineAction(
    key: string,
    fn: () => Promise<void>,
    okMsg?: string
  ) {
    setBusyAction(key);
    try {
      await fn();
      if (okMsg) {
        onNotice?.({ kind: "success", text: okMsg });
      }
    } catch (err) {
      onNotice?.({
        kind: "error",
        text: err instanceof Error ? err.message : "Auction action failed.",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleTeamBid(teamCode: string) {
    if (!db) return;
    const usedOverride = overrideIncrement ?? undefined;
    await runEngineAction(`bid-${teamCode}`, async () => {
      await placeTeamBid(db!, teamCode, usedOverride);
      if (usedOverride) {
        setOverrideIncrement(null);
      }
    });
  }

  function handleHighlightNextInSet() {
    if (!nextInSetPlayer) return;
    setHighlightedPlayerId(nextInSetPlayer.id);
    const el = document.getElementById(`queue-player-${nextInSetPlayer.id}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  async function handleAccImageFile(file: File) {
    setAccCompressing(true);
    setAccPhotoNotice(null);
    try {
      const compressed = await compressImageFileToDataUrl(file, 220, 0.82);
      setAccImageUrl(compressed);
      setAccPhotoNotice("Photo compressed to 220×220.");
    } catch (err) {
      onNotice?.({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to compress photo.",
      });
    } finally {
      setAccCompressing(false);
    }
  }

  async function handleAccImageDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setAccDragOver(false);
    const extracted = extractImageFromDataTransfer(e.dataTransfer);
    if (!extracted) {
      onNotice?.({
        kind: "error",
        text: "No image file or URL found in drop.",
      });
      return;
    }
    if (extracted.kind === "file") {
      await handleAccImageFile(extracted.file);
      return;
    }
    setAccCompressing(true);
    try {
      const compressed = await compressImageUrlToDataUrl(
        extracted.url,
        220,
        0.82
      );
      setAccImageUrl(compressed);
      setAccPhotoNotice("Chrome image captured & compressed!");
    } catch (err) {
      if (err instanceof ImageCorsBlockedError) {
        setAccImageUrl(extracted.url);
        setAccPhotoNotice("Linked image URL directly (CORS host).");
      } else {
        onNotice?.({
          kind: "error",
          text:
            err instanceof Error
              ? err.message
              : "Could not process dropped image.",
        });
      }
    } finally {
      setAccCompressing(false);
    }
  }

  async function handleCreateAcceleratedPlayer(putOnBlockNow: boolean) {
    if (!db) return;
    const nextSrNo =
      players.length > 0
        ? Math.max(...players.map((p) => p.srNo || 0)) + 1
        : 1;
    await runEngineAction(
      putOnBlockNow ? "acc-call-now" : "acc-add-pool",
      async () => {
        const created = await addCustomOrAcceleratedPlayer(db!, {
          name: accName,
          role: accRole,
          country: accOverseas ? accCountry : "India",
          overseas: accOverseas,
          basePriceLakh: accBasePriceLakh,
          imageUrl: accImageUrl,
          srNo: nextSrNo,
          setNo: 40,
          setCode: "ACC",
          setName: "Accelerated Auction",
          isAccelerated: true,
          putOnBlockNow,
        });
        setAccName("");
        setAccImageUrl("");
        setAccPhotoNotice(null);
        if (putOnBlockNow) {
          setShowAccCreator(false);
        }
        onNotice?.({
          kind: "success",
          text: putOnBlockNow
            ? `${created.name} added and called LIVE onto the Accelerated Auction block!`
            : `${created.name} added to Set 40 (ACC — Accelerated Auction).`,
        });
      }
    );
  }

  const hammerButtons = (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <button
        type="button"
        disabled={!isLive || bidHistory.length === 0 || Boolean(busyAction)}
        onClick={() =>
          db &&
          runEngineAction("undo", () => undoLastBid(db!), "Last bid undone.")
        }
        className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-extrabold text-amber-200 transition hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Undo2 className="h-4 w-4" />
        <span>UNDO</span>
      </button>

      <button
        type="button"
        disabled={!isLive || Boolean(busyAction)}
        onClick={() =>
          db &&
          runEngineAction(
            "cancel-lot",
            () => cancelLiveLot(db!),
            `Cancelled live lot for ${liveState?.playerName ?? "player"}; returned to upcoming.`
          )
        }
        className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-slate-600 bg-slate-800/80 px-3 py-2 text-xs font-extrabold text-slate-200 transition hover:border-slate-500 hover:bg-slate-700/80 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Ban className="h-4 w-4" />
        <span>Cancel Lot</span>
      </button>

      <button
        type="button"
        disabled={!isLive || Boolean(busyAction)}
        onClick={() =>
          db &&
          runEngineAction(
            "unsold",
            () => resolveHammerUnsold(db!),
            `${liveState?.playerName ?? "Player"} marked UNSOLD.`
          )
        }
        className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-500/20 px-3 py-2 text-xs font-extrabold text-rose-200 transition hover:bg-rose-500/30 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <XCircle className="h-4 w-4" />
        <span>UNSOLD</span>
      </button>

      <button
        type="button"
        disabled={!isLive || !liveState?.leadingTeam || Boolean(busyAction)}
        onClick={() =>
          db &&
          runEngineAction(
            "sold",
            () => resolveHammerSold(db!),
            `${liveState?.playerName ?? "Player"} SOLD to ${liveState?.leadingTeam ?? ""}!`
          )
        }
        className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-black text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <CheckCircle2 className="h-4 w-4" />
        <span>SOLD</span>
      </button>
    </div>
  );

  return (
    <div className="mt-5 space-y-4 overflow-x-hidden">
      {isAuctionEnded && (
        <div className="flex flex-col gap-3 rounded-2xl border border-indigo-400/50 bg-gradient-to-r from-indigo-500/20 via-slate-900/85 to-slate-950/90 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.45)] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300">
              <Flag className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-black uppercase tracking-wider text-indigo-200">
                AUCTION ENDED — RESULTS SAVED &amp; BIDDING CLOSED
              </div>
              <p className="mt-0.5 text-xs text-slate-300">
                Live bidding on <code>/</code> is closed. Sold players, Top
                Buys, squads, News, Feed, and Schedule remain intact, and test
                resets are locked.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => setLifecycleModal("RESTART_NEXT_YEAR")}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 shadow-lg transition hover:bg-emerald-400 disabled:opacity-40 sm:min-h-0"
          >
            <RefreshCw className="h-4 w-4" />
            Restart Auction for Next Year
          </button>
        </div>
      )}

      {/* Console Top Action Bar with Lifecycle & Broadcast Controls */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/65 p-3.5 backdrop-blur-md lg:flex-row lg:items-center lg:justify-between lg:px-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
          <span className="font-bold text-white">Live Auction Sequence:</span>{" "}
          <span>
            Official IPL Sets 1–39+ (<code>setNo</code> &amp; <code>srNo</code>{" "}
            ascending).
          </span>
          {liveState?.auctionStartedAt && !isAuctionEnded && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold uppercase text-emerald-300">
              ON AIR
            </span>
          )}
          {liveState?.auctionPhase === "ACCELERATED" && !isAuctionEnded && (
            <span className="inline-flex items-center gap-1 rounded-full border border-orange-400/60 bg-orange-500/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-orange-200">
              <Flame className="h-3 w-3 text-orange-400" />
              ACCELERATED ROUND LIVE
            </span>
          )}
          {isAuctionEnded && (
            <span className="inline-flex items-center gap-1 rounded-full border border-indigo-400/60 bg-indigo-500/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-indigo-200">
              ENDED
            </span>
          )}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => {
              if (!db) return;
              const cueId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
              onLocalTrumpetTriggered?.(cueId);
              playIplTrumpetCue();
              void runEngineAction(
                "play-trumpet",
                () => triggerIplTrumpet(db!, cueId).then(() => undefined),
                "IPL Trumpet broadcasted to all live viewers!"
              );
            }}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-amber-400/60 bg-amber-500/15 px-3 py-2 text-xs font-extrabold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-40 sm:min-h-0 sm:w-auto"
          >
            <Volume2 className="h-3.5 w-3.5 text-amber-300" />
            Play IPL Trumpet
          </button>

          {!isAuctionEnded &&
            (!confirmGoLive ? (
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => {
                  setConfirmAccelerated(false);
                  setConfirmGoLive(true);
                }}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 px-3.5 py-2 text-xs font-black text-slate-950 shadow-[0_0_24px_rgba(245,158,11,0.35)] transition hover:brightness-110 disabled:opacity-40 sm:min-h-0 sm:w-auto"
              >
                <Play className="h-3.5 w-3.5" />
                Start Live Auction (Go Live)
              </button>
            ) : (
              <div className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-amber-400/60 bg-amber-500/15 p-2 sm:w-auto sm:px-3 sm:py-1.5">
                <span className="text-[11px] font-bold text-amber-200">
                  Wipe test feed &amp; broadcast opening banner?
                </span>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => {
                    if (!db) return;
                    const cueId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
                    onLocalTrumpetTriggered?.(cueId);
                    playIplTrumpetCue();
                    void runEngineAction(
                      "go-live",
                      async () => {
                        await startOfficialLiveAuction(db!, cueId);
                        setConfirmGoLive(false);
                        onNotice?.({
                          kind: "success",
                          text: "Live Auction Started • Test feed cleared & welcome banner broadcast!",
                        });
                      }
                    );
                  }}
                  className="min-h-[44px] flex-1 rounded-lg bg-amber-400 px-3 py-1.5 text-[11px] font-black text-slate-950 hover:bg-amber-300 disabled:opacity-50 sm:min-h-0 sm:flex-none sm:px-2.5 sm:py-1"
                >
                  Confirm Go Live
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmGoLive(false)}
                  className="min-h-[44px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-slate-800 sm:min-h-0 sm:flex-none sm:px-2.5 sm:py-1"
                >
                  Cancel
                </button>
              </div>
            ))}

          {!isAuctionEnded &&
            (!confirmAccelerated ? (
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => {
                  setConfirmGoLive(false);
                  setConfirmAccelerated(true);
                }}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-orange-400/60 bg-orange-500/20 px-3.5 py-2 text-xs font-extrabold text-orange-200 transition hover:bg-orange-500/30 disabled:opacity-40 sm:min-h-0 sm:w-auto"
              >
                <Flame className="h-3.5 w-3.5 text-orange-400" />
                Start Accelerated Auction
              </button>
            ) : (
              <div className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-orange-400/60 bg-orange-500/15 p-2 sm:w-auto sm:px-3 sm:py-1.5">
                <span className="text-[11px] font-bold text-orange-200">
                  Enter Accelerated Round &amp; broadcast alert?
                </span>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() =>
                    db &&
                    runEngineAction("start-accelerated", async () => {
                      await startAcceleratedAuction(db!);
                      setConfirmAccelerated(false);
                      onNotice?.({
                        kind: "success",
                        text: "Accelerated Auction phase started & broadcast to all viewers!",
                      });
                    })
                  }
                  className="min-h-[44px] flex-1 rounded-lg bg-orange-500 px-3 py-1.5 text-[11px] font-black text-slate-950 hover:bg-orange-400 disabled:opacity-50 sm:min-h-0 sm:flex-none sm:px-2.5 sm:py-1"
                >
                  Confirm Accelerated
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAccelerated(false)}
                  className="min-h-[44px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-slate-800 sm:min-h-0 sm:flex-none sm:px-2.5 sm:py-1"
                >
                  Cancel
                </button>
              </div>
            ))}

          {!isAuctionEnded ? (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => setLifecycleModal("END_AUCTION")}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-400/60 bg-indigo-500/20 px-3.5 py-2 text-xs font-extrabold text-indigo-200 transition hover:bg-indigo-500/30 disabled:opacity-40 sm:min-h-0 sm:w-auto"
            >
              <Flag className="h-3.5 w-3.5 text-indigo-300" />
              Auction Ended
            </button>
          ) : (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => setLifecycleModal("RESTART_NEXT_YEAR")}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-black text-slate-950 transition hover:bg-emerald-400 disabled:opacity-40 sm:min-h-0 sm:w-auto"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Restart Auction for Next Year
            </button>
          )}

          {allowTestReset && !isAuctionEnded && (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => setLifecycleModal("RESET_TEST_BIDS")}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-40 sm:min-h-0 sm:w-auto sm:py-1.5"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Reset All Test Bids
            </button>
          )}

          <button
            type="button"
            disabled={Boolean(busyAction) || totalUpcomingCount === 0}
            onClick={() => setLifecycleModal("MARK_UPCOMING_UNSOLD")}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-600 bg-slate-800/80 px-3 py-2 text-xs font-bold text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200 disabled:opacity-40 sm:min-h-0 sm:w-auto sm:py-1.5"
          >
            <Ban className="h-3.5 w-3.5 text-slate-300" />
            Mark Upcoming Unsold ({totalUpcomingCount})
          </button>
        </div>
      </div>

      {/* Active Trade Spotlight Banner Quick Dismiss */}
      {hasActiveTradeBanner && tradeBanner && (
        <div className="flex flex-col gap-3 rounded-2xl border border-indigo-400/40 bg-indigo-500/10 p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="text-[10px] font-black uppercase tracking-wider text-indigo-200">
              Live Trade Spotlight Banner Active •{" "}
              {tradeBanner.headline}
            </div>
            <p className="mt-0.5 truncate text-xs text-slate-300">
              {tradeBanner.summary}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {!confirmDeleteTradeBanner ? (
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => setConfirmDeleteTradeBanner(true)}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Trade Banner
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() =>
                    db &&
                    runEngineAction(
                      "delete-trade-banner",
                      async () => {
                        await deleteTradeBanner(db!);
                        setConfirmDeleteTradeBanner(false);
                      },
                      "Trade spotlight banner deleted (squad rosters preserved)."
                    )
                  }
                  className="min-h-[40px] rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-black text-white hover:bg-rose-400 disabled:opacity-50"
                >
                  Confirm Delete Banner
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => setConfirmDeleteTradeBanner(false)}
                  className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Auction Break Controller Panel */}
      <div className="rounded-2xl border border-cyan-500/25 bg-slate-900/65 p-4 backdrop-blur-md">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <Coffee className="h-4 w-4 text-cyan-400" />
              <h2 className="text-sm font-bold text-white">
                Auction Break Controller
              </h2>
              {activeBreak && (
                <span className="rounded-full border border-cyan-400/50 bg-cyan-500/20 px-2 py-0.5 text-[10px] font-extrabold uppercase text-cyan-200">
                  ON BREAK • {activeBreak.label}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {BREAK_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setBreakLabel(preset)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                    breakLabel === preset
                      ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                      : "border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {preset}
                </button>
              ))}
              <input
                type="text"
                value={breakLabel}
                onChange={(e) => setBreakLabel(e.target.value)}
                placeholder="Custom break title"
                className="w-40 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 text-[11px] text-white placeholder:text-slate-600 focus:border-cyan-400/60 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap gap-1">
                {BREAK_DURATIONS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setBreakDuration(mins)}
                    className={`rounded-lg border px-2 py-1 text-[11px] font-bold transition ${
                      breakDuration === mins
                        ? "border-amber-400 bg-amber-500/20 text-amber-200"
                        : "border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={1}
                  max={90}
                  value={breakDuration}
                  onChange={(e) => setBreakDuration(Number(e.target.value))}
                  aria-label="Break duration slider"
                  className="w-24 accent-cyan-400 sm:w-32"
                />
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={breakDuration}
                  onChange={(e) =>
                    setBreakDuration(Math.max(1, Number(e.target.value) || 1))
                  }
                  aria-label="Break duration minutes"
                  className="w-16 rounded-lg border border-slate-800 bg-slate-950 px-2 py-1 text-center text-xs font-bold text-white focus:border-cyan-400/60 focus:outline-none"
                />
                <span className="text-[11px] text-slate-400">min</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {activeBreak ? (
              <>
                <div className="flex items-center gap-2 rounded-xl border border-cyan-400/40 bg-slate-950/85 px-3.5 py-2">
                  <Timer className="h-4 w-4 text-cyan-300" />
                  <div>
                    <div className="text-[10px] font-bold uppercase text-cyan-300">
                      Remaining
                    </div>
                    <div className="font-mono text-lg font-black tabular-nums text-white">
                      {formatCountdownMmSs(
                        Math.max(
                          0,
                          activeBreak.endsAt - (nowMs ?? activeBreak.startedAt)
                        )
                      )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() =>
                    db &&
                    runEngineAction(
                      "resume-break",
                      () => resumeAuctionFromBreak(db!),
                      "Auction resumed from break."
                    )
                  }
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-black text-slate-950 shadow-lg transition hover:bg-emerald-400 disabled:opacity-40 sm:w-auto"
                >
                  <Play className="h-4 w-4" />
                  Resume Auction Now
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={isAuctionEnded || Boolean(busyAction)}
                onClick={() =>
                  db &&
                  runEngineAction(
                    "start-break",
                    () =>
                      startAuctionBreak(db!, {
                        label: breakLabel,
                        durationMinutes: breakDuration,
                      }),
                    `Started ${breakLabel || "Auction Break"} (${breakDuration}m).`
                  )
                }
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-500/20 px-4 py-2.5 text-xs font-extrabold text-cyan-200 transition hover:bg-cyan-500/30 disabled:opacity-40 sm:w-auto"
              >
                <Coffee className="h-4 w-4" />
                Start Break
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 overflow-x-hidden md:grid-cols-12">
        {/* LEFT / BOTTOM ON MOBILE: Set-Wise Player Queue + Accelerated Pool */}
        <div className="order-2 space-y-5 md:order-2 md:col-span-5 lg:order-1 lg:col-span-5">
          {/* Set-Wise & Role-Wise Player Picker */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-2 text-sm font-bold text-white">
                <Gavel className="h-4 w-4 text-amber-400" />
                Set-Wise Queue ({upcomingPool.length})
              </h2>

              <button
                type="button"
                disabled={!nextInSetPlayer}
                onClick={handleHighlightNextInSet}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-300 transition hover:bg-amber-500/25 disabled:opacity-40"
              >
                <span>Next in Set</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            {/* Quick Set Pills (Sets 1–5 + All) */}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {QUICK_SET_PILLS.map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setSetFilter(pill.key)}
                  className={`rounded-lg border px-2 py-1 text-[11px] font-bold transition ${
                    setFilter === pill.key
                      ? "border-sky-400 bg-sky-500/20 text-sky-200"
                      : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            <div className="mt-2.5 space-y-2">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={queueSearch}
                    onChange={(e) => setQueueSearch(e.target.value)}
                    placeholder="Search name, country..."
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 py-2 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-amber-500/60 focus:outline-none"
                  />
                </div>

                <select
                  aria-label="Filter queue by IPL Set"
                  value={setFilter}
                  onChange={(e) => setSetFilter(e.target.value)}
                  className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:border-amber-500/60 focus:outline-none"
                >
                  <option value="ALL">All Sets (1–39+)</option>
                  {setOptions.map((opt) => (
                    <option key={opt.setNo} value={String(opt.setNo)}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {ROLE_FILTERS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRoleFilter(r)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                      roleFilter === r
                        ? "border-amber-400 bg-amber-500/20 text-amber-200"
                        : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 max-h-[420px] space-y-3 overflow-y-auto pr-1">
              {groupedUpcoming.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-800 py-8 text-center text-xs text-slate-500">
                  No eligible UPCOMING players match your filter.
                </p>
              ) : (
                groupedUpcoming.map((group) => (
                  <div key={group.setNo} className="space-y-1.5">
                    <div className="sticky top-0 z-10 flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/95 px-2.5 py-1 text-[11px] font-extrabold text-amber-300 backdrop-blur-sm">
                      <span className="truncate">{group.label}</span>
                      <span className="shrink-0 text-slate-400">
                        {group.items.length} left
                      </span>
                    </div>

                    {group.items.map((player) => {
                      const isHighlighted =
                        highlightedPlayerId === player.id ||
                        nextInSetPlayer?.id === player.id;
                      const isFocusRing = highlightedPlayerId === player.id;

                      return (
                        <div
                          key={player.id}
                          id={`queue-player-${player.id}`}
                          className={`flex flex-col gap-2.5 rounded-xl border p-2.5 transition sm:flex-row sm:items-center sm:justify-between ${
                            isFocusRing
                              ? "border-amber-400 bg-amber-500/15 ring-1 ring-amber-400/50"
                              : isHighlighted
                                ? "border-sky-500/40 bg-slate-950/90"
                                : "border-slate-800/90 bg-slate-950/75 hover:border-slate-700"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <PlayerAvatar
                              name={player.name}
                              imageUrl={player.imageUrl}
                              role={player.role}
                              overseas={player.overseas}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-[10px] text-slate-500">
                                  #{player.srNo}
                                </span>
                                <span className="truncate text-xs font-bold text-white">
                                  {player.name}
                                </span>
                                {nextInSetPlayer?.id === player.id && (
                                  <span className="rounded border border-sky-500/40 bg-sky-500/15 px-1 py-0 text-[9px] font-extrabold uppercase text-sky-300">
                                    NEXT
                                  </span>
                                )}
                                {player.availabilityTag !== "AVAILABLE" && (
                                  <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1 py-0 text-[9px] font-bold uppercase text-amber-300">
                                    {player.availabilityTag}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {player.setCode} • {player.country} •{" "}
                                <span className="font-semibold text-emerald-400">
                                  {formatRupeesFromLakh(player.basePriceLakh)}
                                </span>
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={isAuctionEnded || Boolean(busyAction)}
                            onClick={() =>
                              db &&
                              runEngineAction(
                                `hammer-${player.id}`,
                                async () => {
                                  await putPlayerUnderHammer(db!, player);
                                  setHighlightedPlayerId(null);
                                },
                                `${player.name} is now LIVE under the hammer.`
                              )
                            }
                            className="min-h-[44px] w-full shrink-0 rounded-lg bg-amber-500 px-3 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-400 disabled:opacity-40 sm:min-h-0 sm:w-auto sm:px-2.5 sm:py-1.5 sm:text-[11px]"
                          >
                            Put Under Hammer
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Accelerated / Re-Auction Unsold Pool + Add Custom Accelerated Player */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-2 text-sm font-bold text-white">
                <Flame className="h-4 w-4 text-orange-400" />
                Accelerated / Re-Auction Pool ({unsoldPool.length})
              </h2>
              <button
                type="button"
                onClick={() => setShowAccCreator((prev) => !prev)}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-orange-400/50 bg-orange-500/15 px-2.5 py-1 text-[11px] font-bold text-orange-200 transition hover:bg-orange-500/25"
              >
                <Plus className="h-3.5 w-3.5" />
                {showAccCreator ? "Close Creator" : "Add Accelerated / Custom Player"}
              </button>
            </div>

            {showAccCreator && (
              <div className="mt-3 space-y-3 rounded-xl border border-orange-500/35 bg-slate-950/85 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-orange-300">
                    <Zap className="h-3.5 w-3.5" />
                    New Accelerated / Custom Player (Set 40 • ACC)
                  </span>
                </div>

                {/* Drag-and-Drop / Upload / URL Photo */}
                <div
                  onDragEnter={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setAccDragOver(true);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!accDragOver) setAccDragOver(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.currentTarget.contains(e.relatedTarget as Node | null))
                      return;
                    setAccDragOver(false);
                  }}
                  onDrop={handleAccImageDrop}
                  className={`flex flex-col gap-3 rounded-xl border-2 border-dashed p-3 transition sm:flex-row sm:items-center ${
                    accDragOver
                      ? "border-amber-400 bg-amber-500/15"
                      : "border-slate-800 bg-slate-900/70"
                  }`}
                >
                  <PlayerAvatar
                    name={accName || "Accelerated Player"}
                    imageUrl={accImageUrl}
                    role={accRole}
                    overseas={accOverseas}
                    size="md"
                  />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-300 hover:bg-sky-500/25">
                        <Upload className="h-3.5 w-3.5" />
                        <span>
                          {accCompressing
                            ? "Compressing..."
                            : "Upload or Drop Chrome Photo"}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={accCompressing}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = "";
                            if (f) void handleAccImageFile(f);
                          }}
                          className="hidden"
                        />
                      </label>
                      {accImageUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setAccImageUrl("");
                            setAccPhotoNotice(null);
                          }}
                          className="text-[11px] font-semibold text-rose-400 hover:text-rose-300"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Link2 className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
                      <input
                        type="text"
                        value={accImageUrl.startsWith("data:") ? "" : accImageUrl}
                        onChange={(e) => {
                          setAccPhotoNotice(null);
                          setAccImageUrl(e.target.value);
                        }}
                        placeholder="Or paste Chrome image URL / /players/..."
                        className="min-h-[38px] w-full rounded-lg border border-slate-800 bg-slate-950 py-1.5 pl-7 pr-2.5 text-[11px] text-white placeholder:text-slate-600 focus:border-orange-400/60 focus:outline-none"
                      />
                    </div>
                    {accPhotoNotice && (
                      <p className="text-[10px] font-semibold text-emerald-300">
                        {accPhotoNotice}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-semibold text-slate-300">
                      Player Name *
                    </label>
                    <input
                      type="text"
                      value={accName}
                      onChange={(e) => setAccName(e.target.value)}
                      placeholder="e.g. Unmukt Chand"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white focus:border-orange-400/60 focus:outline-none sm:min-h-0"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-300">
                      Role
                    </label>
                    <select
                      value={accRole}
                      onChange={(e) => setAccRole(e.target.value as PlayerRole)}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white focus:border-orange-400/60 focus:outline-none sm:min-h-0"
                    >
                      {ACC_ROLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-300">
                      Nationality Category
                    </label>
                    <div className="mt-1 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setAccOverseas(false);
                          setAccCountry("India");
                        }}
                        className={`min-h-[44px] rounded-xl border px-2.5 py-1.5 text-xs font-bold transition sm:min-h-0 sm:py-2 ${
                          !accOverseas
                            ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                            : "border-slate-800 bg-slate-900 text-slate-400"
                        }`}
                      >
                        INDIAN
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAccOverseas(true);
                          if (accCountry.trim().toLowerCase() === "india") {
                            setAccCountry("Australia");
                          }
                        }}
                        className={`min-h-[44px] rounded-xl border px-2.5 py-1.5 text-xs font-bold transition sm:min-h-0 sm:py-2 ${
                          accOverseas
                            ? "border-sky-400 bg-sky-500/20 text-sky-200"
                            : "border-slate-800 bg-slate-900 text-slate-400"
                        }`}
                      >
                        OVERSEAS
                      </button>
                    </div>
                  </div>

                  {accOverseas && (
                    <div className="sm:col-span-2">
                      <label className="text-[11px] font-semibold text-slate-300">
                        Country
                      </label>
                      <input
                        type="text"
                        value={accCountry}
                        onChange={(e) => setAccCountry(e.target.value)}
                        placeholder="e.g. England, South Africa, New Zealand"
                        className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white focus:border-orange-400/60 focus:outline-none sm:min-h-0"
                      />
                    </div>
                  )}

                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-semibold text-slate-300">
                      Base Price (Lakhs) —{" "}
                      <span className="text-emerald-400">
                        {formatRupeesFromLakh(accBasePriceLakh)}
                      </span>
                    </label>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {ACC_PRICE_CHIPS.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => setAccBasePriceLakh(chip)}
                          className={`min-h-[38px] rounded-lg border px-2.5 py-1 text-[11px] font-bold transition sm:min-h-0 ${
                            accBasePriceLakh === chip
                              ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                              : "border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          {formatRupeesFromLakh(chip)}
                        </button>
                      ))}
                    </div>
                    <input
                      type="number"
                      min={0}
                      value={accBasePriceLakh}
                      onChange={(e) =>
                        setAccBasePriceLakh(Math.max(0, Number(e.target.value) || 0))
                      }
                      className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white focus:border-orange-400/60 focus:outline-none sm:min-h-0"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={
                      !accName.trim() || accCompressing || Boolean(busyAction)
                    }
                    onClick={() => handleCreateAcceleratedPlayer(false)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3 py-2 text-xs font-extrabold text-amber-200 transition hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add to Accelerated Pool
                  </button>
                  <button
                    type="button"
                    disabled={
                      !accName.trim() || accCompressing || Boolean(busyAction)
                    }
                    onClick={() => handleCreateAcceleratedPlayer(true)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-3 py-2 text-xs font-black text-slate-950 shadow-lg transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Gavel className="h-3.5 w-3.5" />
                    Add &amp; Call on Block Now
                  </button>
                </div>
              </div>
            )}

            <div className="mt-3 max-h-[260px] space-y-2 overflow-y-auto pr-1">
              {unsoldPool.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-800 py-6 text-center text-xs text-slate-500">
                  No UNSOLD players waiting for accelerated re-auction.
                </p>
              ) : (
                unsoldPool.map((player) => (
                  <div
                    key={player.id}
                    className="flex flex-col gap-2.5 rounded-xl border border-slate-800 bg-slate-950/75 p-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <PlayerAvatar
                        name={player.name}
                        imageUrl={player.imageUrl}
                        role={player.role}
                        overseas={player.overseas}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-white">
                          {player.name}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {player.setCode} • {player.role} •{" "}
                          {formatRupeesFromLakh(player.basePriceLakh)}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isAuctionEnded || Boolean(busyAction)}
                      onClick={() =>
                        db &&
                        runEngineAction(
                          `reauction-${player.id}`,
                          () => reAuctionUnsoldPlayer(db!, player),
                          `${player.name} brought back for Accelerated Re-Auction.`
                        )
                      }
                      className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1 rounded-lg border border-orange-500/50 bg-orange-500/15 px-3 py-2 text-xs font-bold text-orange-300 transition hover:bg-orange-500/25 disabled:opacity-40 sm:min-h-0 sm:w-auto sm:px-2.5 sm:py-1.5 sm:text-[11px]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Re-Auction Now
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* RIGHT / TOP ON MOBILE: Active Hammer Stage + Franchise Bid Grid */}
        <div className="order-1 space-y-4 md:order-1 md:col-span-7 lg:order-2 lg:col-span-7">
          {/* Active Hammer Stage Card */}
          <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-slate-900/85 via-[#091126]/90 to-slate-950/95 p-4 shadow-[0_12px_40px_rgba(0,0,0,0.5)] backdrop-blur-md sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider ${
                  isLive
                    ? "border-rose-500/60 bg-rose-500/20 text-rose-200"
                    : liveState?.status === "SOLD"
                      ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                      : "border-amber-500/40 bg-amber-500/15 text-amber-300"
                }`}
              >
                Hammer Stage: {liveState?.status ?? "WAITING"}
              </span>

              {isLive && (
                <span className="text-xs font-bold text-sky-300">
                  Next Bid: {formatRupeesFromLakh(nextBidLakh)}
                  {overrideIncrement
                    ? ` (+₹${overrideIncrement}L Override)`
                    : " (Auto IPL Slab)"}
                </span>
              )}
            </div>

            {liveState?.playerId && liveState.playerName ? (
              <div className="mt-4 space-y-4">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-3.5">
                    <PlayerAvatar
                      name={liveState.playerName}
                      imageUrl={liveState.imageUrl}
                      role={liveState.role}
                      overseas={liveState.overseas}
                      size="lg"
                    />
                    <div className="min-w-0">
                      <h3 className="truncate text-xl font-black text-white sm:text-2xl">
                        {liveState.playerName}
                      </h3>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                        <span>{liveState.role}</span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1">
                          {liveState.overseas && (
                            <Globe className="h-3 w-3 text-sky-400" />
                          )}
                          {liveState.country}
                        </span>
                        <span>•</span>
                        <span>
                          Base {formatRupeesFromLakh(liveState.basePriceLakh)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/80 px-4 py-2.5">
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        Current Bid
                      </div>
                      <div className="text-2xl font-black tabular-nums text-emerald-400">
                        {formatRupeesFromLakh(liveState.currentBidLakh)}
                      </div>
                    </div>
                    <div className="border-l border-slate-800 pl-3">
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        Leading
                      </div>
                      <div className="text-sm font-black text-amber-300">
                        {leadingTeamObj ? leadingTeamObj.shortName : "—"}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Desktop & Tablet Hammer Controls */}
                <div className="hidden sm:block">{hammerButtons}</div>
              </div>
            ) : (
              <p className="mt-4 rounded-xl border border-dashed border-slate-800 py-8 text-center text-xs text-slate-400">
                Select an eligible player from the set-wise queue and click{" "}
                <strong>Put Under Hammer</strong> to begin live bidding.
              </p>
            )}
          </div>

          {/* Franchise Bid Grid & Increment Overrides */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md sm:p-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-bold text-white">
                  Franchise Bid Grid
                </h2>
                <p className="text-[11px] text-slate-400">
                  Tap a franchise to place{" "}
                  {isLive ? formatRupeesFromLakh(nextBidLakh) : "the next bid"}.
                  Ineligible teams are auto-locked.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setOverrideIncrement(null)}
                  className={`min-h-[44px] rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition sm:min-h-0 sm:px-2 sm:py-1 ${
                    overrideIncrement === null
                      ? "border-sky-400 bg-sky-500/20 text-sky-200"
                      : "border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Auto IPL
                </button>
                {OVERRIDE_INCREMENTS.map((inc) => (
                  <button
                    key={inc}
                    type="button"
                    onClick={() =>
                      setOverrideIncrement((prev) =>
                        prev === inc ? null : inc
                      )
                    }
                    className={`min-h-[44px] rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition sm:min-h-0 sm:px-2 sm:py-1 ${
                      overrideIncrement === inc
                        ? "border-amber-400 bg-amber-500/20 text-amber-200"
                        : "border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    +{inc}L
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {teams.map((team) => {
                const isLeading = liveState?.leadingTeam === team.code;
                const check = isLive
                  ? canTeamBid(
                      team,
                      { overseas: liveState?.overseas ?? false },
                      nextBidLakh
                    )
                  : { allowed: false, reason: "Stage not LIVE" };

                const disabled =
                  !isLive ||
                  !check.allowed ||
                  (isLeading && overrideIncrement === null) ||
                  Boolean(busyAction);

                return (
                  <button
                    key={team.code}
                    type="button"
                    disabled={disabled}
                    onClick={() => handleTeamBid(team.code)}
                    className={`flex min-h-12 flex-col items-start justify-between rounded-xl border p-2.5 text-left transition ${
                      isLeading
                        ? "border-amber-400 bg-amber-500/20 shadow-[0_0_16px_rgba(245,158,11,0.2)]"
                        : disabled
                          ? "cursor-not-allowed border-slate-800/70 bg-slate-950/40 opacity-50"
                          : "border-slate-700/90 bg-slate-950/80 hover:border-sky-400/70 hover:bg-slate-800/80 active:scale-[0.98]"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <TeamLogoBadge
                        code={team.shortName}
                        name={team.name}
                        logoUrl={team.logoUrl}
                        primaryColor={team.primaryColor}
                        secondaryColor={team.secondaryColor}
                        size="xs"
                      />
                      <span className="text-[10px] font-semibold text-slate-400">
                        {team.slotsRemaining}s/{team.overseasSlotsRemaining}os
                      </span>
                    </div>

                    <div className="mt-1.5 w-full">
                      <div className="text-xs font-extrabold tabular-nums text-emerald-400">
                        {formatRupeesFromLakh(team.purseRemainingLakh)}
                      </div>
                      <div className="truncate text-[10px] font-medium text-slate-400">
                        {isLeading
                          ? "Leading Bid"
                          : !isLive
                            ? "Standby"
                            : !check.allowed
                              ? check.reason
                              : `Bid ${formatRupeesFromLakh(nextBidLakh)}`}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Bid History */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 backdrop-blur-md">
            <div className="flex items-center justify-between">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                Active Lot Bid History ({bidHistory.length})
              </h3>
              <span className="text-[11px] text-slate-500">Latest on top</span>
            </div>
            {bidHistory.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                No bids placed on the current lot yet.
              </p>
            ) : (
              <div className="mt-2.5 max-h-40 space-y-1.5 overflow-y-auto pr-1">
                {[...bidHistory].reverse().map((bid, idx) => (
                  <div
                    key={bid.id}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/75 px-3 py-1.5 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] text-slate-500">
                        #{bidHistory.length - idx}
                      </span>
                      <span className="font-bold text-white">
                        {bid.teamCode}
                      </span>
                      {bid.isOverride && (
                        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-sky-300">
                          Override
                        </span>
                      )}
                    </div>
                    <span className="font-extrabold tabular-nums text-emerald-400">
                      {formatRupeesFromLakh(bid.amountLakh)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Sticky Bottom Mobile Thumb-Zone Action Bar (< 640px) */}
          <div className="sticky bottom-2 z-30 rounded-2xl border border-amber-500/40 bg-[#050811]/95 p-2.5 shadow-[0_-8px_30px_rgba(0,0,0,0.7)] backdrop-blur-xl sm:hidden">
            {hammerButtons}
          </div>
        </div>
      </div>

      {/* Captain & Vice-Captain Management Section */}
      {teams.length > 0 && (() => {
        const selectedLeadershipTeam =
          teams.find((t) => t.code === leadershipTeamCode) ?? teams[0];
        const activeSquadPlayers = selectedLeadershipTeam.squad
          .filter((p) => p.status === "ACTIVE")
          .slice()
          .sort((a, b) => a.name.localeCompare(b.name));
        const resolvedLeadership = sanitizeTeamLeadership(
          selectedLeadershipTeam.squad,
          selectedLeadershipTeam.captainId,
          selectedLeadershipTeam.viceCaptainId
        );

        return (
          <div className="rounded-2xl border border-amber-500/25 bg-slate-900/65 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md sm:p-5">
            <div className="flex flex-col gap-2 border-b border-slate-800 pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <Crown className="h-4 w-4 text-amber-400" />
                <div>
                  <h2 className="text-sm font-bold text-white">
                    Captain &amp; Vice-Captain Management
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Select a franchise to assign, edit, or clear Captain (C) and
                    Vice-Captain (VC). Updates sync live to all squad views.
                  </p>
                </div>
              </div>
            </div>

            {/* Franchise Quick-Selector Strip */}
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {teams.map((t) => {
                const isSelected = t.code === selectedLeadershipTeam.code;
                const lead = sanitizeTeamLeadership(
                  t.squad,
                  t.captainId,
                  t.viceCaptainId
                );
                return (
                  <button
                    key={t.code}
                    type="button"
                    onClick={() => setLeadershipTeamCode(t.code)}
                    className={`flex min-h-[44px] flex-col items-start justify-between rounded-xl border p-2.5 text-left transition ${
                      isSelected
                        ? "border-amber-400 bg-amber-500/15 shadow-[0_0_14px_rgba(245,158,11,0.18)]"
                        : "border-slate-800 bg-slate-950/65 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1.5">
                      <TeamLogoBadge
                        code={t.shortName}
                        name={t.name}
                        logoUrl={t.logoUrl}
                        primaryColor={t.primaryColor}
                        secondaryColor={t.secondaryColor}
                        size="xs"
                      />
                      <span className="text-[10px] font-semibold text-slate-400">
                        {t.squad.filter((p) => p.status === "ACTIVE").length} active
                      </span>
                    </div>
                    <div className="mt-1.5 w-full space-y-0.5 text-[10px]">
                      <div className="truncate text-slate-300">
                        <span className="font-black text-amber-300">C:</span>{" "}
                        {lead.captainPlayer?.name ?? (
                          <span className="text-slate-500">Unassigned</span>
                        )}
                      </div>
                      <div className="truncate text-slate-300">
                        <span className="font-black text-sky-300">VC:</span>{" "}
                        {lead.viceCaptainPlayer?.name ?? (
                          <span className="text-slate-500">Unassigned</span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Franchise Captain & Vice-Captain Editor */}
            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Captain Slot */}
              <div className="rounded-xl border border-amber-500/30 bg-slate-950/75 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300">
                    C • Captain
                  </span>
                  {resolvedLeadership.captainPlayer && (
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() =>
                        db &&
                        runEngineAction(
                          `clear-captain-${selectedLeadershipTeam.code}`,
                          async () => {
                            await updateTeamLeadership(db!, {
                              teamCode: selectedLeadershipTeam.code,
                              captainId: null,
                            });
                          },
                          `Cleared Captain for ${selectedLeadershipTeam.shortName}.`
                        )
                      }
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition hover:border-rose-500/50 hover:text-rose-300 disabled:opacity-40"
                    >
                      <X className="h-3 w-3" />
                      Clear
                    </button>
                  )}
                </div>

                {resolvedLeadership.captainPlayer ? (
                  <div className="mt-3 flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                    <PlayerAvatar
                      name={resolvedLeadership.captainPlayer.name}
                      imageUrl={resolvedLeadership.captainPlayer.imageUrl}
                      role={resolvedLeadership.captainPlayer.role}
                      overseas={resolvedLeadership.captainPlayer.overseas}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-extrabold text-white">
                        {resolvedLeadership.captainPlayer.name}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {resolvedLeadership.captainPlayer.role} •{" "}
                        {resolvedLeadership.captainPlayer.country}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 rounded-xl border border-dashed border-slate-800 bg-slate-900/40 px-3 py-4 text-center text-xs text-slate-500">
                    No Captain assigned for {selectedLeadershipTeam.name}.
                  </div>
                )}

                <label className="mt-3 block text-[11px] font-semibold text-slate-400">
                  Assign / Change Captain ({selectedLeadershipTeam.shortName})
                </label>
                <select
                  aria-label={`Select Captain for ${selectedLeadershipTeam.shortName}`}
                  disabled={
                    Boolean(busyAction) || activeSquadPlayers.length === 0
                  }
                  value={resolvedLeadership.captainId ?? ""}
                  onChange={(e) => {
                    if (!db) return;
                    const nextId = e.target.value || null;
                    const chosen = activeSquadPlayers.find(
                      (p) => p.id === nextId
                    );
                    void runEngineAction(
                      `set-captain-${selectedLeadershipTeam.code}`,
                      async () => {
                        await updateTeamLeadership(db!, {
                          teamCode: selectedLeadershipTeam.code,
                          captainId: nextId,
                        });
                      },
                      chosen
                        ? `${chosen.name} assigned as ${selectedLeadershipTeam.shortName} Captain.`
                        : `Cleared Captain for ${selectedLeadershipTeam.shortName}.`
                    );
                  }}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-semibold text-white focus:border-amber-500/60 focus:outline-none disabled:opacity-50"
                >
                  <option value="">— Unassigned —</option>
                  {activeSquadPlayers.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name} ({sp.role})
                      {resolvedLeadership.viceCaptainId === sp.id
                        ? " — Currently VC (moves to C)"
                        : ""}
                    </option>
                  ))}
                </select>
              </div>

              {/* Vice-Captain Slot */}
              <div className="rounded-xl border border-sky-500/30 bg-slate-950/75 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded border border-sky-400/50 bg-sky-500/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-sky-300">
                    VC • Vice-Captain
                  </span>
                  {resolvedLeadership.viceCaptainPlayer && (
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() =>
                        db &&
                        runEngineAction(
                          `clear-vc-${selectedLeadershipTeam.code}`,
                          async () => {
                            await updateTeamLeadership(db!, {
                              teamCode: selectedLeadershipTeam.code,
                              viceCaptainId: null,
                            });
                          },
                          `Cleared Vice-Captain for ${selectedLeadershipTeam.shortName}.`
                        )
                      }
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition hover:border-rose-500/50 hover:text-rose-300 disabled:opacity-40"
                    >
                      <X className="h-3 w-3" />
                      Clear
                    </button>
                  )}
                </div>

                {resolvedLeadership.viceCaptainPlayer ? (
                  <div className="mt-3 flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                    <PlayerAvatar
                      name={resolvedLeadership.viceCaptainPlayer.name}
                      imageUrl={resolvedLeadership.viceCaptainPlayer.imageUrl}
                      role={resolvedLeadership.viceCaptainPlayer.role}
                      overseas={resolvedLeadership.viceCaptainPlayer.overseas}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-extrabold text-white">
                        {resolvedLeadership.viceCaptainPlayer.name}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {resolvedLeadership.viceCaptainPlayer.role} •{" "}
                        {resolvedLeadership.viceCaptainPlayer.country}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 rounded-xl border border-dashed border-slate-800 bg-slate-900/40 px-3 py-4 text-center text-xs text-slate-500">
                    No Vice-Captain assigned for {selectedLeadershipTeam.name}.
                  </div>
                )}

                <label className="mt-3 block text-[11px] font-semibold text-slate-400">
                  Assign / Change Vice-Captain ({selectedLeadershipTeam.shortName})
                </label>
                <select
                  aria-label={`Select Vice-Captain for ${selectedLeadershipTeam.shortName}`}
                  disabled={
                    Boolean(busyAction) || activeSquadPlayers.length === 0
                  }
                  value={resolvedLeadership.viceCaptainId ?? ""}
                  onChange={(e) => {
                    if (!db) return;
                    const nextId = e.target.value || null;
                    const chosen = activeSquadPlayers.find(
                      (p) => p.id === nextId
                    );
                    void runEngineAction(
                      `set-vc-${selectedLeadershipTeam.code}`,
                      async () => {
                        await updateTeamLeadership(db!, {
                          teamCode: selectedLeadershipTeam.code,
                          viceCaptainId: nextId,
                        });
                      },
                      chosen
                        ? `${chosen.name} assigned as ${selectedLeadershipTeam.shortName} Vice-Captain.`
                        : `Cleared Vice-Captain for ${selectedLeadershipTeam.shortName}.`
                    );
                  }}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-semibold text-white focus:border-sky-500/60 focus:outline-none disabled:opacity-50"
                >
                  <option value="">— Unassigned —</option>
                  {activeSquadPlayers.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name} ({sp.role})
                      {resolvedLeadership.captainId === sp.id
                        ? " — Currently C (moves to VC)"
                        : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Support Staff Management Section */}
      {teams.length > 0 && (
        <AdminSupportStaffPanel
          teams={teams}
          selectedTeamCode={leadershipTeamCode}
          onSelectTeamCode={setLeadershipTeamCode}
          showTeamSelector
          onNotice={onNotice}
        />
      )}

      {/* Latest Activity / Live Feed Log Management */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-sm font-bold text-white sm:text-base">
              Latest Activity &amp; Live Feed Log ({activityItems.length})
            </h2>
            <p className="text-[11px] text-slate-400">
              Delete any unwanted activity or feed entry from Firestore without
              affecting squads or player records.
            </p>
          </div>
        </div>

        {activityItems.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            No entries in activity_feed yet.
          </p>
        ) : (
          <div className="mt-3 max-h-96 space-y-2 overflow-y-auto pr-1">
            {activityItems.map((item, idx) => {
              const docId = typeof item.id === "string" ? item.id.trim() : "";
              const rowKey = docId || `activity-row-${idx}`;
              const isConfirming =
                Boolean(docId) && confirmDeleteActivityId === docId;
              const isDeleting =
                Boolean(docId) && busyAction === `delete-activity-${docId}`;

              return (
                <div
                  key={rowKey}
                  className="flex flex-col gap-2.5 rounded-xl border border-slate-800 bg-slate-950/75 p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          item.type === "SOLD"
                            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                            : item.type === "UNSOLD"
                              ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                              : item.type === "WELCOME"
                                ? "border-amber-400/50 bg-amber-500/15 text-amber-300"
                                : "border-slate-700 bg-slate-800 text-slate-300"
                        }`}
                      >
                        {item.type || "LOG"}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {formatSafeActivityTime(item.createdAt)}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-bold text-white">
                      {item.title || "Untitled entry"}
                    </div>
                    {item.description && (
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {item.description}
                      </p>
                    )}
                  </div>

                  {docId && (
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {!isConfirming ? (
                        <button
                          type="button"
                          disabled={Boolean(busyAction)}
                          onClick={() => setConfirmDeleteActivityId(docId)}
                          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-40 sm:min-h-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-2">
                          <span className="text-[11px] font-bold text-rose-200">
                            Delete log?
                          </span>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() =>
                              db &&
                              runEngineAction(
                                `delete-activity-${docId}`,
                                async () => {
                                  await deleteActivityFeedItem(db!, docId);
                                  setConfirmDeleteActivityId(null);
                                },
                                "Deleted activity log entry from Firestore."
                              )
                            }
                            className="min-h-[38px] rounded-lg bg-rose-500 px-3 py-1 text-xs font-black text-white hover:bg-rose-400 disabled:opacity-50 sm:min-h-0"
                          >
                            {isDeleting ? "Deleting..." : "Confirm Delete"}
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => setConfirmDeleteActivityId(null)}
                            className="min-h-[38px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-semibold text-slate-300 hover:bg-slate-800 sm:min-h-0"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Explicit Confirmation Dialog for Auction Ended / Restart / Test Reset */}
      {lifecycleModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="lifecycle-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-md sm:p-4"
        >
          <div className="w-full max-w-[92vw] rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl sm:max-w-md sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    lifecycleModal === "END_AUCTION"
                      ? "bg-indigo-500/20 text-indigo-300"
                      : lifecycleModal === "RESTART_NEXT_YEAR"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-rose-500/20 text-rose-300"
                  }`}
                >
                  {lifecycleModal === "END_AUCTION" ? (
                    <Flag className="h-5 w-5" />
                  ) : lifecycleModal === "RESTART_NEXT_YEAR" ? (
                    <RefreshCw className="h-5 w-5" />
                  ) : lifecycleModal === "MARK_UPCOMING_UNSOLD" ? (
                    <Ban className="h-5 w-5" />
                  ) : (
                    <ShieldAlert className="h-5 w-5" />
                  )}
                </div>
                <h3
                  id="lifecycle-modal-title"
                  className="text-base font-black text-white"
                >
                  {lifecycleModal === "END_AUCTION"
                    ? "Confirm Auction Ended?"
                    : lifecycleModal === "RESTART_NEXT_YEAR"
                      ? "Restart Auction for Next Year?"
                      : lifecycleModal === "MARK_UPCOMING_UNSOLD"
                        ? "Mark Remaining Upcoming as Unsold?"
                        : "Confirm Reset All Test Bids?"}
                </h3>
              </div>
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => setLifecycleModal(null)}
                aria-label="Close confirmation dialog"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-300">
              {lifecycleModal === "END_AUCTION"
                ? "Closes live bidding on the public hub. Sold players, Top Buys, squads, News, Feed, and Schedule stay intact."
                : lifecycleModal === "RESTART_NEXT_YEAR"
                  ? "Exits ENDED status, starts a fresh WAITING / NORMAL cycle, and re-opens the live auction stage and bidding controls."
                  : lifecycleModal === "MARK_UPCOMING_UNSOLD"
                    ? `Marks all ${totalUpcomingCount} remaining UPCOMING players as UNSOLD and clears any active live lot without changing SOLD players or franchise squads.`
                    : "WARNING: Wipes all test bids, restores all 10 pre-auction purses and slots, and sets non-opted-out players back to UPCOMING (player photos and team logos are kept)."}
            </p>

            {lifecycleModal === "END_AUCTION" && (
              <label className="mt-3 flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2.5 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={markRemainingUnsoldOnEnd}
                  onChange={(e) =>
                    setMarkRemainingUnsoldOnEnd(e.target.checked)
                  }
                  className="h-4 w-4 rounded border-slate-700 bg-slate-900 accent-indigo-500"
                />
                <span>
                  Also mark all remaining{" "}
                  <strong>UPCOMING ({totalUpcomingCount})</strong> players as{" "}
                  <strong>UNSOLD</strong>
                </span>
              </label>
            )}

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => setLifecycleModal(null)}
                className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 sm:min-h-0"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => {
                  if (!db) return;
                  if (lifecycleModal === "END_AUCTION") {
                    void runEngineAction("end-auction", async () => {
                      const { markedUnsoldCount } = await endAuctionLifecycle(
                        db!,
                        { markRemainingUnsold: markRemainingUnsoldOnEnd }
                      );
                      setLifecycleModal(null);
                      onNotice?.({
                        kind: "success",
                        text:
                          markedUnsoldCount > 0
                            ? `Auction marked ENDED and ${markedUnsoldCount} remaining player(s) marked UNSOLD.`
                            : "Auction marked ENDED. Live bidding closed while all results, squads, News, and Schedule stay preserved.",
                      });
                    });
                  } else if (lifecycleModal === "RESTART_NEXT_YEAR") {
                    void runEngineAction("restart-next-year", async () => {
                      await restartAuctionForNextYear(db!);
                      setLifecycleModal(null);
                      onNotice?.({
                        kind: "success",
                        text: "Fresh auction cycle initialized! Live auction stage is now active on /.",
                      });
                    });
                  } else if (lifecycleModal === "MARK_UPCOMING_UNSOLD") {
                    void runEngineAction("mark-upcoming-unsold", async () => {
                      const { updatedCount } =
                        await markRemainingUpcomingAsUnsold(db!);
                      setLifecycleModal(null);
                      onNotice?.({
                        kind: "success",
                        text: `Marked ${updatedCount} remaining UPCOMING player${updatedCount === 1 ? "" : "s"} as UNSOLD.`,
                      });
                    });
                  } else {
                    void runEngineAction("reset-all-test", async () => {
                      const { resetCount } = await resetAllTestAuctionData(db!);
                      setLifecycleModal(null);
                      onNotice?.({
                        kind: "success",
                        text: `Reset ${resetCount} players to UPCOMING and re-seeded all 10 franchises (photos preserved).`,
                      });
                    });
                  }
                }}
                className={`min-h-[44px] rounded-xl px-4 py-2 text-xs font-black transition disabled:opacity-50 sm:min-h-0 ${
                  lifecycleModal === "END_AUCTION"
                    ? "bg-indigo-500 text-white hover:bg-indigo-400"
                    : lifecycleModal === "RESTART_NEXT_YEAR"
                      ? "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                      : lifecycleModal === "MARK_UPCOMING_UNSOLD"
                        ? "bg-amber-500 text-slate-950 hover:bg-amber-400"
                        : "bg-rose-500 text-white hover:bg-rose-400"
                }`}
              >
                {busyAction
                  ? "Processing..."
                  : lifecycleModal === "END_AUCTION"
                    ? "Yes, End Auction"
                    : lifecycleModal === "RESTART_NEXT_YEAR"
                      ? "Yes, Restart for Next Year"
                      : lifecycleModal === "MARK_UPCOMING_UNSOLD"
                        ? "Yes, Mark All Unsold"
                        : "Yes, Wipe Test Bids"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
