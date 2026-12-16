"use client";

import React, { useMemo } from "react";
import { Award, TrendingUp } from "lucide-react";
import { computePointsTable, formatNrr } from "@/lib/seasonEngine";
import { MatchDoc, TeamDoc } from "@/types/ipl";
import { TeamLogoBadge } from "@/components/TeamLogoBadge";

interface PointsTableViewProps {
  teams: TeamDoc[];
  matches: MatchDoc[];
  title?: string;
}

export function PointsTableView({
  teams,
  matches,
  title = "IPL 2027 Points Table & Net Run Rate",
}: PointsTableViewProps) {
  const rows = useMemo(
    () => computePointsTable(teams, matches),
    [teams, matches]
  );

  const completedLeagueCount = useMemo(
    () =>
      matches.filter(
        (m) =>
          m.stage === "LEAGUE" &&
          (m.status === "COMPLETED" || m.status === "ABANDONED")
      ).length,
    [matches]
  );

  return (
    <section className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-amber-400" />
          <h2 className="text-base font-bold text-white">{title}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
            <Award className="h-3 w-3" />
            Top 4 Qualify for Playoffs
          </span>
          <span className="text-slate-400">
            {completedLeagueCount} league match
            {completedLeagueCount === 1 ? "" : "es"} played
          </span>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[660px] text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
              <th className="pb-2.5 pr-2 font-semibold">#</th>
              <th className="pb-2.5 pr-3 font-semibold">Franchise</th>
              <th className="pb-2.5 px-2 text-right font-semibold">P</th>
              <th className="pb-2.5 px-2 text-right font-semibold">W</th>
              <th className="pb-2.5 px-2 text-right font-semibold">L</th>
              <th className="pb-2.5 px-2 text-right font-semibold">NR</th>
              <th className="pb-2.5 px-2 text-right font-semibold">Pts</th>
              <th className="pb-2.5 px-2 text-right font-semibold">NRR</th>
              <th className="pb-2.5 pl-3 text-right font-semibold">
                Form (Last 5)
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {rows.map((row) => {
              const isTopFour = row.rank <= 4;
              const isCutoffRow = row.rank === 4;
              const nrrColor =
                row.nrr > 0.0005
                  ? "text-emerald-400"
                  : row.nrr < -0.0005
                    ? "text-rose-400"
                    : "text-slate-300";

              return (
                <tr
                  key={row.teamCode}
                  className={`transition hover:bg-slate-800/40 ${
                    isTopFour ? "bg-emerald-500/[0.04]" : ""
                  } ${isCutoffRow ? "border-b-2 border-dashed border-amber-400/50" : ""}`}
                >
                  <td className="py-2.5 pr-2">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-md text-[11px] font-black ${
                        isTopFour
                          ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {row.rank}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3">
                    <div className="flex items-center gap-2.5">
                      <TeamLogoBadge
                        code={row.shortName}
                        name={row.teamName}
                        logoUrl={row.logoUrl}
                        primaryColor={row.primaryColor}
                        secondaryColor={row.secondaryColor}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-bold text-white">
                          <span className="truncate">{row.teamName}</span>
                          {isTopFour && (
                            <span className="rounded bg-emerald-500/15 px-1 py-0.5 text-[9px] font-extrabold uppercase text-emerald-300">
                              Q
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-right font-semibold tabular-nums text-slate-300">
                    {row.played}
                  </td>
                  <td className="px-2 py-2.5 text-right font-semibold tabular-nums text-emerald-300">
                    {row.won}
                  </td>
                  <td className="px-2 py-2.5 text-right font-semibold tabular-nums text-rose-300">
                    {row.lost}
                  </td>
                  <td className="px-2 py-2.5 text-right font-semibold tabular-nums text-slate-400">
                    {row.noResult}
                  </td>
                  <td className="px-2 py-2.5 text-right text-sm font-black tabular-nums text-amber-300">
                    {row.points}
                  </td>
                  <td
                    className={`px-2 py-2.5 text-right font-mono font-bold tabular-nums ${nrrColor}`}
                  >
                    {formatNrr(row.nrr)}
                  </td>
                  <td className="py-2.5 pl-3 text-right">
                    {row.recentForm.length === 0 ? (
                      <span className="text-[11px] text-slate-500">—</span>
                    ) : (
                      <div className="inline-flex items-center justify-end gap-1">
                        {row.recentForm.map((res, idx) => (
                          <span
                            key={idx}
                            className={`inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-black ${
                              res === "W"
                                ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                                : res === "L"
                                  ? "bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40"
                                  : "bg-slate-700/70 text-slate-300"
                            }`}
                          >
                            {res}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
