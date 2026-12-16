"use client";

import React from "react";
import { Trophy } from "lucide-react";
import { formatInningsShort, MATCH_STAGE_LABEL } from "@/lib/seasonEngine";
import { MatchDoc, MatchStage, TeamDoc } from "@/types/ipl";
import { TeamLogoBadge } from "@/components/TeamLogoBadge";

interface PlayoffsBracketViewProps {
  matches: MatchDoc[];
  teams: TeamDoc[];
}

const PLAYOFF_SLOTS: Array<{ stage: MatchStage; subtitle: string }> = [
  { stage: "QUALIFIER_1", subtitle: "Rank 1 vs Rank 2" },
  { stage: "ELIMINATOR", subtitle: "Rank 3 vs Rank 4" },
  { stage: "QUALIFIER_2", subtitle: "Loser Q1 vs Winner Eliminator" },
  { stage: "FINAL", subtitle: "Winner Q1 vs Winner Q2" },
];

export function PlayoffsBracketView({
  matches,
  teams,
}: PlayoffsBracketViewProps) {
  const playoffByStage = new Map<MatchStage, MatchDoc>();
  for (const m of matches) {
    if (m.stage !== "LEAGUE") {
      playoffByStage.set(m.stage, m);
    }
  }

  return (
    <section className="rounded-2xl border border-amber-500/25 bg-slate-900/65 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-amber-400" />
          <h2 className="text-base font-bold text-white">
            IPL 2027 Playoffs Bracket
          </h2>
        </div>
        <span className="text-xs text-slate-400">
          Auto-populates once playoff fixtures are scheduled
        </span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {PLAYOFF_SLOTS.map(({ stage, subtitle }) => {
          const match = playoffByStage.get(stage);
          const teamA = match
            ? teams.find((t) => t.code === match.teamACode)
            : undefined;
          const teamB = match
            ? teams.find((t) => t.code === match.teamBCode)
            : undefined;
          const isFinal = stage === "FINAL";

          return (
            <div
              key={stage}
              className={`rounded-xl border p-3.5 ${
                isFinal
                  ? "border-amber-400/50 bg-gradient-to-br from-amber-500/15 via-slate-950/85 to-slate-950/90"
                  : "border-slate-800 bg-slate-950/75"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-[11px] font-black uppercase tracking-wider ${
                    isFinal ? "text-amber-300" : "text-sky-300"
                  }`}
                >
                  {MATCH_STAGE_LABEL[stage]}
                </span>
                {match && (
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${
                      match.status === "LIVE"
                        ? "border-rose-500/50 bg-rose-500/20 text-rose-200"
                        : match.status === "COMPLETED"
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                          : "border-slate-700 bg-slate-800 text-slate-300"
                    }`}
                  >
                    {match.status}
                  </span>
                )}
              </div>

              <div className="mt-0.5 text-[10px] text-slate-500">{subtitle}</div>

              {!match ? (
                <div className="mt-3 rounded-lg border border-dashed border-slate-800 py-5 text-center text-[11px] text-slate-500">
                  Matchup TBD
                </div>
              ) : (
                <div className="mt-3 space-y-2">
                  {[
                    { code: match.teamACode, team: teamA, score: match.teamAScore },
                    { code: match.teamBCode, team: teamB, score: match.teamBScore },
                  ].map((side) => {
                    const isWinner = match.winnerCode === side.code;
                    return (
                      <div
                        key={side.code}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs ${
                          isWinner
                            ? "border-emerald-500/45 bg-emerald-500/10"
                            : "border-slate-800/80 bg-slate-900/70"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <TeamLogoBadge
                            code={side.code}
                            name={side.team?.name ?? side.code}
                            logoUrl={side.team?.logoUrl}
                            primaryColor={side.team?.primaryColor}
                            secondaryColor={side.team?.secondaryColor}
                            size="xs"
                          />
                          <span className="truncate font-bold text-white">
                            {side.code}
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] font-bold text-slate-300">
                          {formatInningsShort(side.score)}
                        </span>
                      </div>
                    );
                  })}

                  <div className="text-[10px] text-slate-400">
                    {match.venue} • {match.startTimeIst}
                  </div>
                  {match.resultSummary && (
                    <div className="text-[11px] font-semibold text-emerald-300">
                      {match.resultSummary}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
