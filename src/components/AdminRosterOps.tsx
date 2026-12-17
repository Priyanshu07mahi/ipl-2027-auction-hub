"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  HeartPulse,
  History,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
} from "lucide-react";
import { db } from "@/lib/firebase";
import { formatRupeesFromLakh } from "@/lib/formatters";
import {
  deleteRosterTransactionLog,
  deleteTradeBanner,
  isTradeBannerActive,
  previewInjuryReplacement,
  previewTrade,
  undoTradeTransaction,
  validateAndExecuteInjuryReplacement,
  validateAndExecuteTrade,
} from "@/lib/rosterEngine";

function formatSafeTransactionTime(val: unknown): string {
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
import {
  AuctionPlayer,
  PlayerRole,
  RosterTransaction,
  TeamDoc,
  TradeBannerDoc,
} from "@/types/ipl";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { TeamLogoBadge } from "@/components/TeamLogoBadge";

interface AdminRosterOpsProps {
  teams: TeamDoc[];
  players: AuctionPlayer[];
  transactions: RosterTransaction[];
  tradeBanner?: TradeBannerDoc | null;
  onNotice?: (notice: { kind: "success" | "error"; text: string }) => void;
}

const ROLES: PlayerRole[] = [
  "Batter",
  "All-Rounder",
  "Wicketkeeper",
  "Fast Bowler",
  "Spinner",
];

export function AdminRosterOps({
  teams,
  players,
  transactions,
  tradeBanner,
  onNotice,
}: AdminRosterOpsProps) {
  // --- TRADE STATE ---
  const [teamACode, setTeamACode] = useState<string>("CSK");
  const [teamBCode, setTeamBCode] = useState<string>("MI");
  const [teamAPlayerIds, setTeamAPlayerIds] = useState<string[]>([]);
  const [teamBPlayerIds, setTeamBPlayerIds] = useState<string[]>([]);
  const [playerNewPricesLakh, setPlayerNewPricesLakh] = useState<
    Record<string, number>
  >({});
  const [cashFromAToBLakh, setCashFromAToBLakh] = useState<number>(0);
  const [executingTrade, setExecutingTrade] = useState(false);

  // --- INJURY REPLACEMENT STATE ---
  const [injTeamCode, setInjTeamCode] = useState<string>("CSK");
  const [injuredPlayerId, setInjuredPlayerId] = useState<string>("");
  const [replacementSource, setReplacementSource] = useState<
    "UNSOLD_POOL" | "CUSTOM"
  >("UNSOLD_POOL");
  const [poolSearch, setPoolSearch] = useState("");
  const [unsoldPlayerId, setUnsoldPlayerId] = useState<string>("");
  const [agreedFeeLakh, setAgreedFeeLakh] = useState<number>(0);
  const [customName, setCustomName] = useState("");
  const [customCountry, setCustomCountry] = useState("India");
  const [customRole, setCustomRole] = useState<PlayerRole>("Batter");
  const [customOverseas, setCustomOverseas] = useState(false);
  const [customImageUrl, setCustomImageUrl] = useState("");
  const [executingInjury, setExecutingInjury] = useState(false);

  // --- UNDO TRADE & DELETE LOG STATE ---
  const [confirmUndoTxId, setConfirmUndoTxId] = useState<string | null>(null);
  const [undoingTxId, setUndoingTxId] = useState<string | null>(null);
  const [confirmDeleteTxId, setConfirmDeleteTxId] = useState<string | null>(
    null
  );
  const [deletingTxId, setDeletingTxId] = useState<string | null>(null);

  // --- TRADE BANNER DELETE STATE ---
  const [confirmDeleteBanner, setConfirmDeleteBanner] = useState(false);
  const [deletingBanner, setDeletingBanner] = useState(false);

  const hasActiveTradeBanner = isTradeBannerActive(tradeBanner);

  const teamA = useMemo(
    () => teams.find((t) => t.code === teamACode) ?? teams[0] ?? null,
    [teams, teamACode]
  );
  const teamB = useMemo(
    () =>
      teams.find((t) => t.code === teamBCode) ??
      teams.find((t) => t.code !== teamA?.code) ??
      teams[0] ??
      null,
    [teams, teamBCode, teamA]
  );

  const activeSquadA = useMemo(
    () => (teamA ? teamA.squad.filter((p) => p.status === "ACTIVE") : []),
    [teamA]
  );
  const activeSquadB = useMemo(
    () => (teamB ? teamB.squad.filter((p) => p.status === "ACTIVE") : []),
    [teamB]
  );

  const tradePreview = useMemo(() => {
    if (!teamA || !teamB) return null;
    return previewTrade(
      teamA,
      teamB,
      teamAPlayerIds,
      teamBPlayerIds,
      cashFromAToBLakh,
      playerNewPricesLakh
    );
  }, [
    teamA,
    teamB,
    teamAPlayerIds,
    teamBPlayerIds,
    cashFromAToBLakh,
    playerNewPricesLakh,
  ]);

  const injTeam = useMemo(
    () => teams.find((t) => t.code === injTeamCode) ?? teams[0] ?? null,
    [teams, injTeamCode]
  );
  const injActiveSquad = useMemo(
    () => (injTeam ? injTeam.squad.filter((p) => p.status === "ACTIVE") : []),
    [injTeam]
  );
  const selectedInjuredPlayer = useMemo(
    () =>
      injActiveSquad.find((p) => p.id === injuredPlayerId) ??
      injActiveSquad[0] ??
      null,
    [injActiveSquad, injuredPlayerId]
  );

  const eligiblePoolPlayers = useMemo(() => {
    const q = poolSearch.trim().toLowerCase();
    return players
      .filter((p) => {
        if (p.status !== "UNSOLD" && p.status !== "UPCOMING") return false;
        if (!p.optedIn) return false;
        if (
          selectedInjuredPlayer &&
          !selectedInjuredPlayer.overseas &&
          p.overseas
        ) {
          return false;
        }
        if (q) {
          const hay = `${p.name} ${p.country} ${p.role} ${p.setCode}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.srNo - b.srNo || a.name.localeCompare(b.name));
  }, [players, poolSearch, selectedInjuredPlayer]);

  const selectedPoolPlayer = useMemo(
    () =>
      eligiblePoolPlayers.find((p) => p.id === unsoldPlayerId) ??
      eligiblePoolPlayers[0] ??
      null,
    [eligiblePoolPlayers, unsoldPlayerId]
  );

  const replacementCandidate = useMemo(() => {
    if (replacementSource === "UNSOLD_POOL") {
      return selectedPoolPlayer
        ? {
            name: selectedPoolPlayer.name,
            overseas: selectedPoolPlayer.overseas,
          }
        : null;
    }
    return customName.trim()
      ? {
          name: customName.trim(),
          overseas:
            selectedInjuredPlayer && !selectedInjuredPlayer.overseas
              ? false
              : customOverseas,
        }
      : null;
  }, [
    replacementSource,
    selectedPoolPlayer,
    customName,
    customOverseas,
    selectedInjuredPlayer,
  ]);

  const injuryPreview = useMemo(() => {
    if (!injTeam) return null;
    return previewInjuryReplacement(
      injTeam,
      selectedInjuredPlayer,
      replacementCandidate,
      agreedFeeLakh
    );
  }, [injTeam, selectedInjuredPlayer, replacementCandidate, agreedFeeLakh]);

  function toggleTeamAPlayer(id: string, defaultPriceLakh: number) {
    setTeamAPlayerIds((prev) => {
      const removing = prev.includes(id);
      if (!removing) {
        setPlayerNewPricesLakh((prices) =>
          id in prices ? prices : { ...prices, [id]: defaultPriceLakh }
        );
      }
      return removing ? prev.filter((x) => x !== id) : [...prev, id];
    });
  }

  function toggleTeamBPlayer(id: string, defaultPriceLakh: number) {
    setTeamBPlayerIds((prev) => {
      const removing = prev.includes(id);
      if (!removing) {
        setPlayerNewPricesLakh((prices) =>
          id in prices ? prices : { ...prices, [id]: defaultPriceLakh }
        );
      }
      return removing ? prev.filter((x) => x !== id) : [...prev, id];
    });
  }

  async function handleExecuteTrade() {
    if (!db || !teamA || !teamB) return;
    setExecutingTrade(true);
    try {
      const txRecord = await validateAndExecuteTrade(db, {
        teamACode: teamA.code,
        teamBCode: teamB.code,
        teamAPlayerIds,
        teamBPlayerIds,
        playerNewPricesLakh,
        cashFromAToBLakh,
      });
      setTeamAPlayerIds([]);
      setTeamBPlayerIds([]);
      setPlayerNewPricesLakh({});
      setCashFromAToBLakh(0);
      onNotice?.({ kind: "success", text: txRecord.summary });
    } catch (err) {
      onNotice?.({
        kind: "error",
        text: err instanceof Error ? err.message : "Trade execution failed.",
      });
    } finally {
      setExecutingTrade(false);
    }
  }

  async function handleExecuteInjuryReplacement(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !injTeam || !selectedInjuredPlayer) return;
    setExecutingInjury(true);
    try {
      const isIndianOnly = !selectedInjuredPlayer.overseas;
      const txRecord = await validateAndExecuteInjuryReplacement(db, {
        teamCode: injTeam.code,
        injuredPlayerId: selectedInjuredPlayer.id,
        replacementSource,
        unsoldPlayerId:
          replacementSource === "UNSOLD_POOL"
            ? selectedPoolPlayer?.id
            : undefined,
        customPlayer:
          replacementSource === "CUSTOM"
            ? {
                name: customName.trim(),
                country: isIndianOnly
                  ? "India"
                  : customCountry.trim() || "India",
                role: customRole,
                overseas: isIndianOnly ? false : customOverseas,
                feeLakh: agreedFeeLakh,
                imageUrl: customImageUrl.trim(),
              }
            : undefined,
        agreedFeeLakh,
      });
      setCustomName("");
      setCustomImageUrl("");
      setAgreedFeeLakh(0);
      setUnsoldPlayerId("");
      onNotice?.({ kind: "success", text: txRecord.summary });
    } catch (err) {
      onNotice?.({
        kind: "error",
        text:
          err instanceof Error ? err.message : "Injury replacement failed.",
      });
    } finally {
      setExecutingInjury(false);
    }
  }

  async function handleUndoTrade(transactionId: string) {
    if (!db) return;
    setUndoingTxId(transactionId);
    try {
      await undoTradeTransaction(db, transactionId);
      setConfirmUndoTxId(null);
      onNotice?.({
        kind: "success",
        text: "Trade reverted! Players, purses, and squad slots have been restored.",
      });
    } catch (err) {
      onNotice?.({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to undo trade.",
      });
    } finally {
      setUndoingTxId(null);
    }
  }

  async function handleDeleteTransactionLog(transactionId: string) {
    if (!db) return;
    setDeletingTxId(transactionId);
    try {
      await deleteRosterTransactionLog(db, transactionId);
      setConfirmDeleteTxId(null);
      onNotice?.({
        kind: "success",
        text: "Log entry deleted from Firestore (squad rosters untouched).",
      });
    } catch (err) {
      onNotice?.({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to delete log entry.",
      });
    } finally {
      setDeletingTxId(null);
    }
  }

  async function handleDeleteTradeBanner() {
    if (!db) return;
    setDeletingBanner(true);
    try {
      await deleteTradeBanner(db);
      setConfirmDeleteBanner(false);
      onNotice?.({
        kind: "success",
        text: "Trade spotlight banner removed from the public portal. Squad rosters were not changed.",
      });
    } catch (err) {
      onNotice?.({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to delete trade banner.",
      });
    } finally {
      setDeletingBanner(false);
    }
  }

  if (teams.length < 2) {
    return (
      <div className="mt-5 rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 p-10 text-center text-sm text-slate-400">
        Seed all 10 franchises first in <strong>1. Seed &amp; Bulk Import</strong>{" "}
        before running trades or injury replacements.
      </div>
    );
  }

  return (
    <div className="mt-5 space-y-6 overflow-x-hidden">
      {/* ACTIVE TRADE SPOTLIGHT BANNER MANAGEMENT */}
      {hasActiveTradeBanner && tradeBanner && (
        <section className="flex flex-col gap-3 rounded-2xl border border-indigo-400/40 bg-indigo-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-indigo-200">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              Active Public Trade Spotlight Banner (Auto-expires{" "}
              {new Date(tradeBanner.expiresAt).toLocaleDateString()})
            </div>
            <p className="mt-1 text-xs font-bold text-white">
              {tradeBanner.headline}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-300">
              {tradeBanner.summary}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {!confirmDeleteBanner ? (
              <button
                type="button"
                disabled={deletingBanner}
                onClick={() => setConfirmDeleteBanner(true)}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-500/15 px-3.5 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-40 sm:min-h-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Trade Banner
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-500/45 bg-slate-950/90 p-2">
                <span className="text-[11px] font-semibold text-rose-200">
                  Remove banner only (keep squads)?
                </span>
                <button
                  type="button"
                  disabled={deletingBanner}
                  onClick={handleDeleteTradeBanner}
                  className="min-h-[40px] rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-black text-white hover:bg-rose-400 disabled:opacity-50 sm:min-h-0"
                >
                  {deletingBanner ? "Deleting..." : "Confirm Delete"}
                </button>
                <button
                  type="button"
                  disabled={deletingBanner}
                  onClick={() => setConfirmDeleteBanner(false)}
                  className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 sm:min-h-0"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* A. TWO-TEAM TRADE WINDOW */}
      <section className="rounded-2xl border border-indigo-500/25 bg-slate-900/65 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="h-4 w-4 text-indigo-400" />
            <h2 className="text-base font-bold text-white">
              Two-Team Player Trade Window
            </h2>
          </div>
          <span className="text-[11px] text-slate-400">
            Player-for-player, player-for-cash, or multi-player deals
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Team A */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                {teamA && (
                  <TeamLogoBadge
                    code={teamA.shortName}
                    name={teamA.name}
                    logoUrl={teamA.logoUrl}
                    primaryColor={teamA.primaryColor}
                    secondaryColor={teamA.secondaryColor}
                    size="sm"
                  />
                )}
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                  Team A (Outgoing)
                </span>
              </div>
              <select
                aria-label="Select Team A"
                value={teamA?.code ?? ""}
                onChange={(e) => {
                  setTeamACode(e.target.value);
                  setTeamAPlayerIds([]);
                }}
                className="min-h-[44px] w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-bold text-white focus:border-indigo-400 focus:outline-none sm:min-h-0 sm:w-auto sm:px-2.5 sm:py-1.5"
              >
                {teams.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.shortName} — {formatRupeesFromLakh(t.purseRemainingLakh)}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-3 max-h-60 space-y-1.5 overflow-y-auto pr-1">
              {activeSquadA.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  No active players in {teamA?.shortName}.
                </p>
              ) : (
                activeSquadA.map((sp) => {
                  const checked = teamAPlayerIds.includes(sp.id);
                  const newPriceVal =
                    playerNewPricesLakh[sp.id] ?? sp.priceLakh ?? 0;
                  return (
                    <div
                      key={sp.id}
                      className={`rounded-lg border px-2.5 py-2 text-xs transition ${
                        checked
                          ? "border-indigo-400 bg-indigo-500/15"
                          : "border-slate-800/80 bg-slate-900/60 hover:border-slate-700"
                      }`}
                    >
                      <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              toggleTeamAPlayer(sp.id, sp.priceLakh || 0)
                            }
                            className="h-5 w-5 shrink-0 rounded accent-indigo-500 sm:h-4 sm:w-4"
                          />
                          <PlayerAvatar
                            name={sp.name}
                            imageUrl={sp.imageUrl}
                            role={sp.role}
                            overseas={sp.overseas}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="truncate font-bold text-white">
                              {sp.name}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {sp.role} • {sp.country}
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 font-bold tabular-nums text-emerald-400">
                          {sp.priceLakh > 0
                            ? formatRupeesFromLakh(sp.priceLakh)
                            : "Retained"}
                        </span>
                      </label>

                      {checked && (
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-indigo-400/25 pt-2">
                          <span className="text-[11px] font-semibold text-indigo-200">
                            New {teamB?.shortName ?? "Team B"} Price (L):
                          </span>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={0}
                              value={newPriceVal}
                              onChange={(e) =>
                                setPlayerNewPricesLakh((prev) => ({
                                  ...prev,
                                  [sp.id]: Math.max(
                                    0,
                                    Number(e.target.value) || 0
                                  ),
                                }))
                              }
                              aria-label={`New team price in Lakhs for ${sp.name}`}
                              className="min-h-[38px] w-24 rounded-lg border border-indigo-400/40 bg-slate-950 px-2.5 py-1 text-right text-xs font-bold text-white focus:border-indigo-400 focus:outline-none"
                            />
                            <span className="min-w-[68px] text-right text-[11px] font-bold tabular-nums text-emerald-300">
                              {formatRupeesFromLakh(newPriceVal)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Team B */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                {teamB && (
                  <TeamLogoBadge
                    code={teamB.shortName}
                    name={teamB.name}
                    logoUrl={teamB.logoUrl}
                    primaryColor={teamB.primaryColor}
                    secondaryColor={teamB.secondaryColor}
                    size="sm"
                  />
                )}
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                  Team B (Outgoing)
                </span>
              </div>
              <select
                aria-label="Select Team B"
                value={teamB?.code ?? ""}
                onChange={(e) => {
                  setTeamBCode(e.target.value);
                  setTeamBPlayerIds([]);
                }}
                className="min-h-[44px] w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-bold text-white focus:border-indigo-400 focus:outline-none sm:min-h-0 sm:w-auto sm:px-2.5 sm:py-1.5"
              >
                {teams.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.shortName} — {formatRupeesFromLakh(t.purseRemainingLakh)}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-3 max-h-60 space-y-1.5 overflow-y-auto pr-1">
              {activeSquadB.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  No active players in {teamB?.shortName}.
                </p>
              ) : (
                activeSquadB.map((sp) => {
                  const checked = teamBPlayerIds.includes(sp.id);
                  const newPriceVal =
                    playerNewPricesLakh[sp.id] ?? sp.priceLakh ?? 0;
                  return (
                    <div
                      key={sp.id}
                      className={`rounded-lg border px-2.5 py-2 text-xs transition ${
                        checked
                          ? "border-indigo-400 bg-indigo-500/15"
                          : "border-slate-800/80 bg-slate-900/60 hover:border-slate-700"
                      }`}
                    >
                      <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              toggleTeamBPlayer(sp.id, sp.priceLakh || 0)
                            }
                            className="h-5 w-5 shrink-0 rounded accent-indigo-500 sm:h-4 sm:w-4"
                          />
                          <PlayerAvatar
                            name={sp.name}
                            imageUrl={sp.imageUrl}
                            role={sp.role}
                            overseas={sp.overseas}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="truncate font-bold text-white">
                              {sp.name}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {sp.role} • {sp.country}
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 font-bold tabular-nums text-emerald-400">
                          {sp.priceLakh > 0
                            ? formatRupeesFromLakh(sp.priceLakh)
                            : "Retained"}
                        </span>
                      </label>

                      {checked && (
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-indigo-400/25 pt-2">
                          <span className="text-[11px] font-semibold text-indigo-200">
                            New {teamA?.shortName ?? "Team A"} Price (L):
                          </span>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={0}
                              value={newPriceVal}
                              onChange={(e) =>
                                setPlayerNewPricesLakh((prev) => ({
                                  ...prev,
                                  [sp.id]: Math.max(
                                    0,
                                    Number(e.target.value) || 0
                                  ),
                                }))
                              }
                              aria-label={`New team price in Lakhs for ${sp.name}`}
                              className="min-h-[38px] w-24 rounded-lg border border-indigo-400/40 bg-slate-950 px-2.5 py-1 text-right text-xs font-bold text-white focus:border-indigo-400 focus:outline-none"
                            />
                            <span className="min-w-[68px] text-right text-[11px] font-bold tabular-nums text-emerald-300">
                              {formatRupeesFromLakh(newPriceVal)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Cash Adjustment + Pre-Flight Validation Preview */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 lg:col-span-4">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Cash Transfer (Lakhs)
              </label>
              {tradePreview?.isOneSidedCashDeal && (
                <span className="rounded border border-amber-400/50 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-amber-300">
                  All-Cash Deal
                </span>
              )}
            </div>
            <input
              type="number"
              value={cashFromAToBLakh}
              onChange={(e) => setCashFromAToBLakh(Number(e.target.value))}
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-bold text-white focus:border-indigo-400 focus:outline-none sm:min-h-0"
            />
            <p className="mt-1.5 text-[11px] text-slate-400">
              {cashFromAToBLakh > 0
                ? `${teamA?.shortName ?? "A"} pays ${formatRupeesFromLakh(cashFromAToBLakh)} cash to ${teamB?.shortName ?? "B"}`
                : cashFromAToBLakh < 0
                  ? `${teamB?.shortName ?? "B"} pays ${formatRupeesFromLakh(Math.abs(cashFromAToBLakh))} cash to ${teamA?.shortName ?? "A"}`
                  : "Positive = Team A pays Team B • Negative = Team B pays Team A"}
            </p>
            {tradePreview?.isOneSidedCashDeal && (
              <button
                type="button"
                onClick={() => {
                  const sumA = tradePreview.outgoingA.reduce(
                    (s, p) =>
                      s +
                      (tradePreview.resolvedNewPricesLakh[p.id] ??
                        p.priceLakh ??
                        0),
                    0
                  );
                  const sumB = tradePreview.outgoingB.reduce(
                    (s, p) =>
                      s +
                      (tradePreview.resolvedNewPricesLakh[p.id] ??
                        p.priceLakh ??
                        0),
                    0
                  );
                  // If Team B sends players to Team A, Team A pays Team B (+sumB).
                  // If Team A sends players to Team B, Team B pays Team A (-sumA).
                  setCashFromAToBLakh(sumB > 0 ? sumB : -sumA);
                }}
                className="mt-2 min-h-[38px] w-full rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1.5 text-[11px] font-bold text-indigo-200 transition hover:bg-indigo-500/25"
              >
                Match Cash to New Player Price
              </button>
            )}
          </div>

          {tradePreview && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 lg:col-span-8">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  Pre-Flight Validation Preview
                </span>
                {tradePreview.valid ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Rules Passed
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-400">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Validation Alert
                  </span>
                )}
              </div>

              <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {[tradePreview.teamA, tradePreview.teamB].map((proj) => (
                  <div
                    key={proj.code}
                    className="rounded-lg border border-slate-800 bg-slate-900/75 p-2.5 text-[11px]"
                  >
                    <div className="font-extrabold text-white">
                      {proj.code} Post-Trade
                    </div>
                    <div className="mt-1 flex justify-between text-slate-400">
                      <span>Purse:</span>
                      <span
                        className={`font-bold tabular-nums ${
                          proj.newPurseLakh < 0
                            ? "text-rose-400"
                            : "text-emerald-400"
                        }`}
                      >
                        {formatRupeesFromLakh(proj.newPurseLakh)}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-400">
                      <span>Active Squad:</span>
                      <span
                        className={`font-bold tabular-nums ${
                          proj.newActiveCount > 25 || proj.newSlotsRemaining < 0
                            ? "text-rose-400"
                            : "text-slate-200"
                        }`}
                      >
                        {proj.newActiveCount}/25 ({proj.newSlotsRemaining} open)
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-400">
                      <span>Overseas:</span>
                      <span
                        className={`font-bold tabular-nums ${
                          proj.newActiveOverseas > 8 ||
                          proj.newOverseasSlotsRemaining < 0
                            ? "text-rose-400"
                            : "text-sky-300"
                        }`}
                      >
                        {proj.newActiveOverseas}/8 (
                        {proj.newOverseasSlotsRemaining} OS open)
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {!tradePreview.valid && (
                <ul className="mt-2 space-y-0.5 text-[11px] text-rose-300">
                  {tradePreview.errors.map((err, idx) => (
                    <li key={idx}>• {err}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            disabled={executingTrade || !tradePreview?.valid}
            onClick={handleExecuteTrade}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-xs font-extrabold text-white shadow-lg transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
          >
            <ArrowLeftRight className="h-4 w-4" />
            {executingTrade ? "Executing Trade..." : "Execute Official Trade"}
          </button>
        </div>
      </section>

      {/* B. OFFICIAL INJURY REPLACEMENT DESK */}
      <section className="rounded-2xl border border-rose-500/25 bg-slate-900/65 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <HeartPulse className="h-4 w-4 text-rose-400" />
            <h2 className="text-base font-bold text-white">
              Official Injury Replacement Desk
            </h2>
          </div>
          <span className="text-[11px] text-slate-400">
            Rule out active player (INJURED) &amp; sign eligible replacement
          </span>
        </div>

        <form onSubmit={handleExecuteInjuryReplacement} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="text-[11px] font-semibold text-slate-300">
                1. Franchise
              </label>
              <select
                value={injTeam?.code ?? ""}
                onChange={(e) => {
                  setInjTeamCode(e.target.value);
                  setInjuredPlayerId("");
                }}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold text-white focus:border-rose-400 focus:outline-none sm:min-h-0"
              >
                {teams.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.shortName} — {formatRupeesFromLakh(t.purseRemainingLakh)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-300">
                2. Active Player Ruled Out
              </label>
              <select
                value={selectedInjuredPlayer?.id ?? ""}
                onChange={(e) => setInjuredPlayerId(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-rose-400 focus:outline-none sm:min-h-0"
              >
                {injActiveSquad.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.name} ({sp.overseas ? "Overseas" : "Indian"} •{" "}
                    {sp.priceLakh > 0
                      ? formatRupeesFromLakh(sp.priceLakh)
                      : "Retained"}
                    )
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-300">
                3. Agreed Fee (Lakhs) —{" "}
                <span className="text-emerald-400">
                  {formatRupeesFromLakh(agreedFeeLakh)}
                </span>
              </label>
              <input
                type="number"
                min={0}
                value={agreedFeeLakh}
                onChange={(e) => setAgreedFeeLakh(Number(e.target.value))}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-rose-400 focus:outline-none sm:min-h-0"
              />
            </div>
          </div>

          {/* Replacement Source Toggle */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setReplacementSource("UNSOLD_POOL")}
                  className={`min-h-[44px] rounded-lg border px-3 py-2 text-xs font-bold transition sm:min-h-0 sm:py-1.5 ${
                    replacementSource === "UNSOLD_POOL"
                      ? "border-rose-400 bg-rose-500/20 text-rose-200"
                      : "border-slate-800 bg-slate-900 text-slate-400"
                  }`}
                >
                  From Unsold / Eligible Pool
                </button>
                <button
                  type="button"
                  onClick={() => setReplacementSource("CUSTOM")}
                  className={`min-h-[44px] rounded-lg border px-3 py-2 text-xs font-bold transition sm:min-h-0 sm:py-1.5 ${
                    replacementSource === "CUSTOM"
                      ? "border-rose-400 bg-rose-500/20 text-rose-200"
                      : "border-slate-800 bg-slate-900 text-slate-400"
                  }`}
                >
                  Custom Replacement Player
                </button>
              </div>

              {selectedInjuredPlayer && !selectedInjuredPlayer.overseas && (
                <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                  Indian player out → Indian replacement only
                </span>
              )}
            </div>

            {replacementSource === "UNSOLD_POOL" ? (
              <div className="mt-3 space-y-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={poolSearch}
                    onChange={(e) => setPoolSearch(e.target.value)}
                    placeholder="Search eligible unsold / upcoming players..."
                    className="min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-900 py-2 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-rose-400 focus:outline-none sm:min-h-0"
                  />
                </div>
                <select
                  aria-label="Select replacement player from pool"
                  value={selectedPoolPlayer?.id ?? ""}
                  onChange={(e) => setUnsoldPlayerId(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white focus:border-rose-400 focus:outline-none sm:min-h-0"
                >
                  {eligiblePoolPlayers.length === 0 ? (
                    <option value="">No eligible pool players found</option>
                  ) : (
                    eligiblePoolPlayers.map((p) => (
                      <option key={p.id} value={p.id}>
                        #{p.srNo} {p.name} ({p.role}, {p.country} • {p.status} •
                        Base {formatRupeesFromLakh(p.basePriceLakh)})
                      </option>
                    ))
                  )}
                </select>
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div>
                  <label className="text-[11px] font-semibold text-slate-400">
                    Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="Replacement name"
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white focus:border-rose-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-400">
                    Country
                  </label>
                  <input
                    type="text"
                    disabled={Boolean(
                      selectedInjuredPlayer && !selectedInjuredPlayer.overseas
                    )}
                    value={
                      selectedInjuredPlayer && !selectedInjuredPlayer.overseas
                        ? "India"
                        : customCountry
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomCountry(val);
                      setCustomOverseas(val.trim().toLowerCase() !== "india");
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white disabled:opacity-60 focus:border-rose-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-400">
                    Role
                  </label>
                  <select
                    value={customRole}
                    onChange={(e) => setCustomRole(e.target.value as PlayerRole)}
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white focus:border-rose-400 focus:outline-none"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-400">
                    Image URL (Optional)
                  </label>
                  <input
                    type="text"
                    value={customImageUrl}
                    onChange={(e) => setCustomImageUrl(e.target.value)}
                    placeholder="/players/..."
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white focus:border-rose-400 focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {injuryPreview && !injuryPreview.valid && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {injuryPreview.errors.map((err, idx) => (
                <div key={idx}>• {err}</div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            {injuryPreview && injTeam && (
              <div className="text-xs text-slate-400">
                Post-Replacement {injTeam.shortName}: Purse{" "}
                <strong className="text-emerald-400">
                  {formatRupeesFromLakh(injuryPreview.newPurseLakh)}
                </strong>{" "}
                • Overseas{" "}
                <strong className="text-sky-300">
                  {injuryPreview.newActiveOverseas}/8
                </strong>
              </div>
            )}
            <button
              type="submit"
              disabled={executingInjury || !injuryPreview?.valid}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-rose-500 px-4 py-2.5 text-xs font-extrabold text-white shadow-lg transition hover:bg-rose-400 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
            >
              <UserPlus className="h-4 w-4" />
              {executingInjury
                ? "Confirming..."
                : "Confirm Injury Replacement"}
            </button>
          </div>
        </form>
      </section>

      {/* C. ROSTER TRANSACTION LEDGER */}
      <section className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 backdrop-blur-md sm:p-5">
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-amber-400" />
            <h2 className="text-base font-bold text-white">
              Roster Transaction Ledger ({transactions.length})
            </h2>
          </div>
        </div>

        {transactions.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">
            No trades or injury replacements executed yet.
          </p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {transactions.map((tx, idx) => {
              const docId = typeof tx.id === "string" ? tx.id.trim() : "";
              const rowKey = docId || `roster-tx-${idx}`;
              const isTrade = tx.type === "TRADE";
              const isRevoked = Boolean(tx.revoked);
              const isConfirmingUndo = Boolean(docId) && confirmUndoTxId === docId;
              const isUndoing = Boolean(docId) && undoingTxId === docId;
              const isConfirmingDelete =
                Boolean(docId) && confirmDeleteTxId === docId;
              const isDeleting = Boolean(docId) && deletingTxId === docId;

              return (
                <div
                  key={rowKey}
                  className={`flex flex-col gap-2.5 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${
                    isRevoked
                      ? "border-slate-800/60 bg-slate-950/40 opacity-70"
                      : "border-slate-800 bg-slate-950/70"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          isTrade
                            ? "border-indigo-500/40 bg-indigo-500/15 text-indigo-300"
                            : "border-rose-500/40 bg-rose-500/15 text-rose-300"
                        }`}
                      >
                        {isTrade ? "TRADE" : "INJURY REPLACEMENT"}
                      </span>
                      {isRevoked && (
                        <span className="inline-block rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                          Revoked
                        </span>
                      )}
                      <span className="text-[11px] text-slate-500">
                        {formatSafeTransactionTime(tx.createdAt)}
                      </span>
                    </div>
                    <p
                      className={`mt-1 text-xs font-semibold ${
                        isRevoked
                          ? "text-slate-400 line-through"
                          : "text-white"
                      }`}
                    >
                      {tx.summary || "Roster transaction entry"}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {isTrade && !isRevoked && docId && (
                      <>
                        {!isConfirmingUndo ? (
                          <button
                            type="button"
                            disabled={Boolean(undoingTxId) || Boolean(deletingTxId)}
                            onClick={() => {
                              setConfirmDeleteTxId(null);
                              setConfirmUndoTxId(docId);
                            }}
                            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-300 transition hover:bg-amber-500/20 disabled:opacity-40 sm:min-h-0 sm:w-auto sm:py-1.5"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Undo / Revoke Trade
                          </button>
                        ) : (
                          <div className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-2 sm:w-auto">
                            <span className="text-[11px] font-bold text-rose-200">
                              Revert players &amp; cash?
                            </span>
                            <button
                              type="button"
                              disabled={isUndoing}
                              onClick={() => handleUndoTrade(docId)}
                              className="min-h-[44px] flex-1 rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-black text-white hover:bg-rose-400 disabled:opacity-50 sm:min-h-0 sm:flex-none"
                            >
                              {isUndoing ? "Reverting..." : "Confirm Revoke"}
                            </button>
                            <button
                              type="button"
                              disabled={isUndoing}
                              onClick={() => setConfirmUndoTxId(null)}
                              className="min-h-[44px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 sm:min-h-0 sm:flex-none"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </>
                    )}

                    {docId && (
                      <>
                        {!isConfirmingDelete ? (
                          <button
                            type="button"
                            disabled={Boolean(undoingTxId) || Boolean(deletingTxId)}
                            onClick={() => {
                              setConfirmUndoTxId(null);
                              setConfirmDeleteTxId(docId);
                            }}
                            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-40 sm:min-h-0 sm:w-auto sm:py-1.5"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        ) : (
                          <div className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-rose-500/45 bg-slate-950/90 p-2 sm:w-auto">
                            <span className="text-[11px] font-bold text-rose-200">
                              Delete log entry?
                            </span>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => handleDeleteTransactionLog(docId)}
                              className="min-h-[44px] flex-1 rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-black text-white hover:bg-rose-400 disabled:opacity-50 sm:min-h-0 sm:flex-none"
                            >
                              {isDeleting ? "Deleting..." : "Confirm Delete"}
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteTxId(null)}
                              className="min-h-[44px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 sm:min-h-0 sm:flex-none"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
