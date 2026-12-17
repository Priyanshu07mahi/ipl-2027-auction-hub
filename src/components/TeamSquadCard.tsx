"use client";

import React, { useState } from "react";
import {
  Briefcase,
  ChevronDown,
  ChevronUp,
  Crown,
  FileDown,
  Globe,
  Loader2,
  ShieldAlert,
  Users,
  Wallet,
} from "lucide-react";
import {
  formatRupeesFromLakh,
  getSquadPlayerTradeInfo,
  resolveSquadPlayerPriceLakh,
} from "@/lib/formatters";
import { sanitizeTeamLeadership } from "@/lib/auctionEngine";
import { INITIAL_IPL_2027_TEAMS } from "@/lib/seedData";
import { exportSingleTeamSquadPdf } from "@/lib/squadPdfExport";
import {
  AvailabilityTag,
  LiveAuctionDoc,
  SquadPlayer,
  TeamDoc,
} from "@/types/ipl";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { TeamLogoBadge } from "@/components/TeamLogoBadge";

interface TeamSquadCardProps {
  team: TeamDoc;
  defaultExpanded?: boolean;
  auctionState?: LiveAuctionDoc | null;
  filteredSquad?: SquadPlayer[];
  forceExpand?: boolean;
}

const AVAILABILITY_BADGE: Record<
  AvailabilityTag,
  { label: string; className: string } | null
> = {
  AVAILABLE: null,
  PARTIAL: {
    label: "Partial",
    className: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  },
  UNCERTAIN: {
    label: "Uncertain",
    className: "border-orange-500/40 bg-orange-500/15 text-orange-300",
  },
  LATE_ADDITION: {
    label: "Late Addition",
    className: "border-cyan-500/40 bg-cyan-500/15 text-cyan-300",
  },
};

export function TeamSquadCard({
  team,
  defaultExpanded = false,
  auctionState,
  filteredSquad,
  forceExpand = false,
}: TeamSquadCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [exportingPdf, setExportingPdf] = useState(false);

  const isExpanded = forceExpand || expanded;
  const displaySquad = filteredSquad ?? team.squad;

  const activePlayers = team.squad.filter((p) => p.status === "ACTIVE");
  const { captainId, viceCaptainId, captainPlayer, viceCaptainPlayer } =
    sanitizeTeamLeadership(team.squad, team.captainId, team.viceCaptainId);
  const supportStaffList = Array.isArray(team.supportStaff)
    ? team.supportStaff
    : INITIAL_IPL_2027_TEAMS.find((t) => t.code === team.code)?.supportStaff ??
      [];
  const batCount = activePlayers.filter((p) => p.role === "Batter").length;
  const bowlCount = activePlayers.filter(
    (p) => p.role === "Fast Bowler" || p.role === "Spinner"
  ).length;
  const arCount = activePlayers.filter((p) => p.role === "All-Rounder").length;
  const wkCount = activePlayers.filter((p) => p.role === "Wicketkeeper").length;

  const filledSlots = Math.max(0, Math.min(25, 25 - team.slotsRemaining));
  const filledOS = Math.max(0, Math.min(8, 8 - team.overseasSlotsRemaining));
  const pursePct = Math.max(
    0,
    Math.min(100, Math.round((team.purseRemainingLakh / 12000) * 100))
  );
  const slotsPct = Math.round((filledSlots / 25) * 100);
  const osPct = Math.round((filledOS / 8) * 100);

  async function handleExportTeamPdf() {
    setExportingPdf(true);
    try {
      await exportSingleTeamSquadPdf(team, auctionState);
    } finally {
      setExportingPdf(false);
    }
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-800/80 bg-slate-900/65 shadow-[0_8px_32px_rgba(0,0,0,0.45)] backdrop-blur-md transition hover:border-amber-500/35">
      <div
        className="h-1.5 w-full"
        style={{
          background: `linear-gradient(90deg, ${team.primaryColor}, ${team.secondaryColor})`,
        }}
      />

      <div className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <TeamLogoBadge
              code={team.shortName}
              name={team.name}
              logoUrl={team.logoUrl}
              primaryColor={team.primaryColor}
              secondaryColor={team.secondaryColor}
              size="md"
            />
            <div>
              <h3 className="text-base font-bold leading-snug text-white">
                {team.name}
              </h3>
              <p className="text-xs font-medium text-slate-400">
                {team.squad.length} player{team.squad.length === 1 ? "" : "s"}{" "}
                in squad
              </p>
            </div>
          </div>

          <div className="text-right">
            <div className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Wallet className="h-3 w-3 text-emerald-400" />
              Purse
            </div>
            <div className="text-lg font-extrabold tabular-nums text-emerald-400">
              {formatRupeesFromLakh(team.purseRemainingLakh)}
            </div>
          </div>
        </div>

        {/* Captain & Vice-Captain Spotlight at Top of Team Card */}
        <div className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {/* Captain Card */}
          <div
            className={`flex items-center gap-2.5 rounded-xl border p-2.5 ${
              captainPlayer
                ? "border-amber-500/40 bg-gradient-to-br from-amber-500/15 via-slate-950/85 to-slate-950/90"
                : "border-dashed border-slate-800 bg-slate-950/45"
            }`}
          >
            {captainPlayer ? (
              <>
                <PlayerAvatar
                  name={captainPlayer.name}
                  imageUrl={captainPlayer.imageUrl}
                  role={captainPlayer.role}
                  overseas={captainPlayer.overseas}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded border border-amber-400/60 bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-amber-300">
                      C
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-200/80">
                      Captain
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-xs font-extrabold text-white">
                    {captainPlayer.name}
                  </div>
                  <div className="truncate text-[10px] text-slate-400">
                    {captainPlayer.role}
                  </div>
                </div>
              </>
            ) : (
              <div className="flex w-full items-center justify-between px-1 py-1 text-[11px]">
                <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-black uppercase text-amber-300/80">
                  C
                </span>
                <span className="font-medium text-slate-500">
                  Captain Unassigned
                </span>
              </div>
            )}
          </div>

          {/* Vice-Captain Card */}
          <div
            className={`flex items-center gap-2.5 rounded-xl border p-2.5 ${
              viceCaptainPlayer
                ? "border-sky-500/40 bg-gradient-to-br from-sky-500/15 via-slate-950/85 to-slate-950/90"
                : "border-dashed border-slate-800 bg-slate-950/45"
            }`}
          >
            {viceCaptainPlayer ? (
              <>
                <PlayerAvatar
                  name={viceCaptainPlayer.name}
                  imageUrl={viceCaptainPlayer.imageUrl}
                  role={viceCaptainPlayer.role}
                  overseas={viceCaptainPlayer.overseas}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded border border-sky-400/60 bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-sky-300">
                      VC
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-sky-200/80">
                      Vice-Captain
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-xs font-extrabold text-white">
                    {viceCaptainPlayer.name}
                  </div>
                  <div className="truncate text-[10px] text-slate-400">
                    {viceCaptainPlayer.role}
                  </div>
                </div>
              </>
            ) : (
              <div className="flex w-full items-center justify-between px-1 py-1 text-[11px]">
                <span className="rounded border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-[9px] font-black uppercase text-sky-300/80">
                  VC
                </span>
                <span className="font-medium text-slate-500">
                  VC Unassigned
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Purse, Squad Slots & Overseas Progress Meters */}
        <div className="mt-4 space-y-2.5 rounded-xl border border-slate-800/80 bg-slate-950/55 p-3 text-xs backdrop-blur-sm">
          <div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="inline-flex items-center gap-1 text-slate-400">
                <Wallet className="h-3 w-3 text-emerald-400" />
                Remaining Purse
              </span>
              <span className="font-bold tabular-nums text-emerald-400">
                {formatRupeesFromLakh(team.purseRemainingLakh)}
              </span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all"
                style={{ width: `${pursePct}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-0.5">
            <div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1 text-slate-400">
                  <Users className="h-3 w-3 text-amber-400" />
                  Squad
                </span>
                <span className="font-bold tabular-nums text-slate-100">
                  {filledSlots}/25
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-amber-400 transition-all"
                  style={{ width: `${slotsPct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1 text-slate-400">
                  <Globe className="h-3 w-3 text-sky-400" />
                  Overseas
                </span>
                <span className="font-bold tabular-nums text-slate-100">
                  {filledOS}/8
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-sky-400 transition-all"
                  style={{ width: `${osPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Quick Role Breakdown Pills */}
          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-2 text-[10px] font-bold">
            <span className="rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-slate-300">
              BAT: {batCount}
            </span>
            <span className="rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-slate-300">
              BOWL: {bowlCount}
            </span>
            <span className="rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-slate-300">
              AR: {arCount}
            </span>
            <span className="rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-slate-300">
              WK: {wkCount}
            </span>
            <span className="ml-auto text-slate-400">
              {team.slotsRemaining} open ({team.overseasSlotsRemaining} OS)
            </span>
          </div>
        </div>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="flex min-h-[44px] flex-1 items-center justify-between rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:border-slate-700 hover:bg-slate-800/70 hover:text-white sm:min-h-0"
          >
            <span>
              {isExpanded
                ? `Hide Squad (${displaySquad.length})`
                : `View Squad (${displaySquad.length})`}
            </span>
            {isExpanded ? (
              <ChevronUp className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            )}
          </button>

          <button
            type="button"
            disabled={exportingPdf}
            onClick={handleExportTeamPdf}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-50 sm:min-h-0"
          >
            {exportingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileDown className="h-3.5 w-3.5" />
            )}
            <span>{exportingPdf ? "Generating PDF..." : "Download Team PDF"}</span>
          </button>
        </div>

        {isExpanded && (
          <div className="mt-3 space-y-3 border-t border-slate-800/90 pt-3">
            {/* Pinned Leadership Strip Right Above Full Squad List */}
            {(captainPlayer || viceCaptainPlayer) && (
              <div className="rounded-xl border border-amber-500/35 bg-gradient-to-r from-amber-500/10 via-slate-950/80 to-sky-500/10 p-2.5">
                <div className="mb-2 flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-amber-300">
                  <Crown className="h-3 w-3" />
                  Team Leadership (C &amp; VC)
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {captainPlayer && (
                    <div className="flex items-center gap-2 rounded-lg border border-amber-400/40 bg-slate-950/75 px-2.5 py-2">
                      <PlayerAvatar
                        name={captainPlayer.name}
                        imageUrl={captainPlayer.imageUrl}
                        role={captainPlayer.role}
                        overseas={captainPlayer.overseas}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="rounded border border-amber-400/60 bg-amber-500/20 px-1 py-0.5 text-[9px] font-black text-amber-300">
                            C
                          </span>
                          <span className="truncate text-xs font-bold text-white">
                            {captainPlayer.name}
                          </span>
                        </div>
                        <div className="truncate text-[10px] text-slate-400">
                          {captainPlayer.role}
                        </div>
                      </div>
                    </div>
                  )}
                  {viceCaptainPlayer && (
                    <div className="flex items-center gap-2 rounded-lg border border-sky-400/40 bg-slate-950/75 px-2.5 py-2">
                      <PlayerAvatar
                        name={viceCaptainPlayer.name}
                        imageUrl={viceCaptainPlayer.imageUrl}
                        role={viceCaptainPlayer.role}
                        overseas={viceCaptainPlayer.overseas}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="rounded border border-sky-400/60 bg-sky-500/20 px-1 py-0.5 text-[9px] font-black text-sky-300">
                            VC
                          </span>
                          <span className="truncate text-xs font-bold text-white">
                            {viceCaptainPlayer.name}
                          </span>
                        </div>
                        <div className="truncate text-[10px] text-slate-400">
                          {viceCaptainPlayer.role}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Full 25-Player Squad List */}
            <div className="space-y-2">
              {displaySquad.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-800 py-4 text-center text-xs text-slate-500">
                  No matching players in {team.shortName}.
                </p>
              ) : (
                displaySquad.map((player) => {
                const availBadge = player.availabilityTag
                  ? AVAILABILITY_BADGE[player.availabilityTag]
                  : null;
                const isCaptain =
                  captainId === player.id && player.status === "ACTIVE";
                const isViceCaptain =
                  viceCaptainId === player.id && player.status === "ACTIVE";
                const tradeInfo = getSquadPlayerTradeInfo(player);
                const resolvedPriceLakh = resolveSquadPlayerPriceLakh(player);

                return (
                  <div
                    key={player.id}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 ${
                      isCaptain
                        ? "border-amber-500/45 bg-amber-500/10"
                        : isViceCaptain
                          ? "border-sky-500/40 bg-sky-500/10"
                          : "border-slate-800/80 bg-slate-950/70"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <PlayerAvatar
                        name={player.name}
                        imageUrl={player.imageUrl}
                        role={player.role}
                        overseas={player.overseas}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-white">
                            {player.name}
                          </span>
                          {isCaptain && (
                            <span
                              title="Captain"
                              className="rounded border border-amber-400/60 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-black uppercase text-amber-300"
                            >
                              C
                            </span>
                          )}
                          {isViceCaptain && (
                            <span
                              title="Vice-Captain"
                              className="rounded border border-sky-400/60 bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-black uppercase text-sky-300"
                            >
                              VC
                            </span>
                          )}
                          {availBadge && (
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${availBadge.className}`}
                            >
                              {availBadge.label}
                            </span>
                          )}
                        </div>

                        {/* Unmistakable status / acquisition subtitle directly beneath player name */}
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                          {player.status === "INJURED" && (
                            <span className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                              <ShieldAlert className="h-2.5 w-2.5" />
                              Ruled Out (Injured)
                            </span>
                          )}
                          {player.status === "TRADED_OUT" && (
                            <span className="inline-flex items-center rounded border border-slate-600/60 bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                              Traded Out
                            </span>
                          )}
                          {tradeInfo.isTraded && (
                            <span className="inline-flex items-center rounded border border-indigo-500/40 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-bold text-indigo-300">
                              {tradeInfo.label}
                            </span>
                          )}
                          {!tradeInfo.isTraded &&
                            player.acquiredType === "REPLACEMENT" && (
                              <span className="inline-flex items-center rounded border border-cyan-500/40 bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-bold text-cyan-200">
                                Replaced
                                {player.replacedPlayerName
                                  ? ` • In for ${player.replacedPlayerName}`
                                  : ""}
                              </span>
                            )}
                          {!tradeInfo.isTraded &&
                            player.acquiredType === "AUCTION" &&
                            resolvedPriceLakh > 0 && (
                              <span className="inline-flex items-center rounded border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                Bought this season for{" "}
                                {formatRupeesFromLakh(resolvedPriceLakh)}
                              </span>
                            )}
                          {!tradeInfo.isTraded &&
                            (player.acquiredType === "RETAINED" ||
                              player.isRetained) &&
                            player.status === "ACTIVE" && (
                              <span className="inline-flex items-center rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                                Retained
                              </span>
                            )}
                          <span className="text-slate-400">
                            {player.country} • {player.role}
                          </span>
                        </div>

                        {(player.availabilityNote ||
                          (player.replacementNote &&
                            player.acquiredType !== "REPLACEMENT" &&
                            !tradeInfo.isTraded)) && (
                          <p className="mt-1 text-[11px] text-amber-300/90">
                            {player.availabilityNote || player.replacementNote}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      {resolvedPriceLakh > 0 ? (
                        <div className="text-xs font-bold tabular-nums text-emerald-400">
                          {formatRupeesFromLakh(resolvedPriceLakh)}
                        </div>
                      ) : player.acquiredType === "RETAINED" ||
                        player.isRetained ? (
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          Retained
                        </div>
                      ) : (
                        <div className="text-[11px] font-semibold text-slate-500">
                          —
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            </div>

            {/* Support Staff Section Directly Below Squad List */}
            <div className="border-t border-slate-800/90 pt-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-slate-300">
                  <Briefcase className="h-3.5 w-3.5 text-amber-400" />
                  Support Staff ({supportStaffList.length})
                </div>
              </div>

              {supportStaffList.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-800 py-3 text-center text-[11px] text-slate-500">
                  No support staff entries added yet.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {supportStaffList.map((staff) => {
                    const hasName = Boolean(staff.name?.trim());
                    return (
                      <div
                        key={staff.id}
                        className="flex items-center gap-2.5 rounded-xl border border-slate-800/80 bg-slate-950/65 px-3 py-2"
                      >
                        <PlayerAvatar
                          name={staff.name?.trim() || staff.role || "Staff"}
                          imageUrl={staff.photoUrl}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[10px] font-bold uppercase tracking-wider text-amber-300/90">
                            {staff.role}
                          </div>
                          {hasName ? (
                            <div className="truncate text-xs font-semibold text-white">
                              {staff.name}
                            </div>
                          ) : (
                            <div className="truncate text-[11px] italic text-slate-500">
                              Not assigned — edit in Admin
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
        )}
      </div>
    </div>
  );
}
