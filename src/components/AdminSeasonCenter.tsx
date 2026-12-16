"use client";

import React, { useMemo, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Edit3,
  FileSpreadsheet,
  Plus,
  Radio,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
} from "lucide-react";
import { db } from "@/lib/firebase";
import { INITIAL_IPL_2027_TEAMS } from "@/lib/seedData";
import {
  bulkImportMatches,
  createOrUpdateMatch,
  cricketOversToDecimal,
  deleteMatch,
  finalizeMatchResult,
  formatInningsShort,
  MATCH_STAGE_LABEL,
  updateLiveMatchScore,
} from "@/lib/seasonEngine";
import {
  InningsScore,
  MatchDoc,
  MatchStage,
  TeamDoc,
} from "@/types/ipl";
import { TeamLogoBadge } from "@/components/TeamLogoBadge";
import { PointsTableView } from "@/components/PointsTableView";

interface AdminSeasonCenterProps {
  teams: TeamDoc[];
  matches: MatchDoc[];
  onNotice?: (notice: { kind: "success" | "error"; text: string }) => void;
}

const STAGES: MatchStage[] = [
  "LEAGUE",
  "QUALIFIER_1",
  "ELIMINATOR",
  "QUALIFIER_2",
  "FINAL",
];

function emptyScore(): InningsScore {
  return {
    runs: 0,
    wickets: 0,
    overs: "20.0",
    isAllOut: false,
    maxOvers: 20,
  };
}

export function AdminSeasonCenter({
  teams,
  matches,
  onNotice,
}: AdminSeasonCenterProps) {
  const franchiseOptions = teams.length > 0 ? teams : INITIAL_IPL_2027_TEAMS;

  // --- CREATE / EDIT FIXTURE STATE ---
  const [editingMatchId, setEditingMatchId] = useState<string | null>(null);
  const [matchNo, setMatchNo] = useState<number>(1);
  const [stage, setStage] = useState<MatchStage>("LEAGUE");
  const [teamACode, setTeamACode] = useState("CSK");
  const [teamBCode, setTeamBCode] = useState("MI");
  const [venue, setVenue] = useState("");
  const [startTimeIst, setStartTimeIst] = useState("");
  const [savingFixture, setSavingFixture] = useState(false);

  // --- BULK SCHEDULE IMPORT ---
  const [bulkInput, setBulkInput] = useState("");
  const [importingBulk, setImportingBulk] = useState(false);

  // --- FILTERS ---
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "LIVE" | "UPCOMING" | "COMPLETED"
  >("ALL");
  const [teamFilter, setTeamFilter] = useState<string>("ALL");

  // --- ACTIVE SCORE / RESULT PANEL ---
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [editorMode, setEditorMode] = useState<"LIVE" | "RESULT">("RESULT");
  const [scoreA, setScoreA] = useState<InningsScore>(emptyScore);
  const [scoreB, setScoreB] = useState<InningsScore>(emptyScore);
  const [liveNote, setLiveNote] = useState("");
  const [resultStatus, setResultStatus] = useState<"COMPLETED" | "ABANDONED">(
    "COMPLETED"
  );
  const [winnerChoice, setWinnerChoice] = useState<string>("");
  const [superOverWinner, setSuperOverWinner] = useState<string>("");
  const [resultSummary, setResultSummary] = useState("");
  const [playerOfMatch, setPlayerOfMatch] = useState("");
  const [savingScore, setSavingScore] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const sortedMatches = useMemo(() => {
    return [...matches].sort(
      (a, b) => a.matchNo - b.matchNo || a.timestamp - b.timestamp
    );
  }, [matches]);

  const filteredMatches = useMemo(() => {
    return sortedMatches.filter((m) => {
      if (statusFilter === "LIVE" && m.status !== "LIVE") return false;
      if (statusFilter === "UPCOMING" && m.status !== "UPCOMING") return false;
      if (
        statusFilter === "COMPLETED" &&
        m.status !== "COMPLETED" &&
        m.status !== "ABANDONED"
      ) {
        return false;
      }
      if (
        teamFilter !== "ALL" &&
        m.teamACode !== teamFilter &&
        m.teamBCode !== teamFilter
      ) {
        return false;
      }
      return true;
    });
  }, [sortedMatches, statusFilter, teamFilter]);

  function startEditFixture(m: MatchDoc) {
    setEditingMatchId(m.id);
    setMatchNo(m.matchNo);
    setStage(m.stage);
    setTeamACode(m.teamACode);
    setTeamBCode(m.teamBCode);
    setVenue(m.venue);
    setStartTimeIst(m.startTimeIst);
  }

  function resetFixtureForm() {
    setEditingMatchId(null);
    setMatchNo(
      matches.length > 0
        ? Math.max(...matches.map((m) => m.matchNo || 0)) + 1
        : 1
    );
    setStage("LEAGUE");
    setVenue("");
    setStartTimeIst("");
  }

  async function handleSaveFixture(e: React.FormEvent) {
    e.preventDefault();
    if (!db) return;
    setSavingFixture(true);
    try {
      const saved = await createOrUpdateMatch(db, {
        id: editingMatchId ?? undefined,
        matchNo,
        stage,
        teamACode,
        teamBCode,
        venue,
        startTimeIst,
      });
      onNotice?.({
        kind: "success",
        text: editingMatchId
          ? `Updated Match #${saved.matchNo} (${saved.teamACode} vs ${saved.teamBCode}).`
          : `Added Match #${saved.matchNo} (${saved.teamACode} vs ${saved.teamBCode}).`,
      });
      resetFixtureForm();
    } catch (err) {
      onNotice?.({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to save fixture.",
      });
    } finally {
      setSavingFixture(false);
    }
  }

  async function handleBulkImport() {
    if (!db) return;
    setImportingBulk(true);
    try {
      const { importedCount } = await bulkImportMatches(db, bulkInput);
      setBulkInput("");
      onNotice?.({
        kind: "success",
        text: `Imported ${importedCount} official fixture${importedCount === 1 ? "" : "s"} into Firestore.`,
      });
    } catch (err) {
      onNotice?.({
        kind: "error",
        text: err instanceof Error ? err.message : "Bulk import failed.",
      });
    } finally {
      setImportingBulk(false);
    }
  }

  function handleBulkFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setBulkInput(reader.result);
      }
    };
    reader.readAsText(file);
  }

  function openScoreEditor(m: MatchDoc, mode: "LIVE" | "RESULT") {
    setActiveMatchId(m.id);
    setEditorMode(mode);
    setScoreA(m.teamAScore ? { ...m.teamAScore } : emptyScore());
    setScoreB(m.teamBScore ? { ...m.teamBScore } : emptyScore());
    setLiveNote(m.liveNote ?? "");
    setResultStatus(m.status === "ABANDONED" ? "ABANDONED" : "COMPLETED");
    setWinnerChoice(
      m.superOverWinnerCode
        ? "SUPER_OVER"
        : m.winnerCode ?? m.teamACode
    );
    setSuperOverWinner(m.superOverWinnerCode ?? m.teamACode);
    setResultSummary(m.resultSummary ?? "");
    setPlayerOfMatch(m.playerOfMatch ?? "");
  }

  function autoGenerateSummary(m: MatchDoc) {
    if (resultStatus === "ABANDONED" || winnerChoice === "NR") {
      setResultSummary("Match abandoned due to weather / no result (1 pt each)");
      return;
    }
    if (winnerChoice === "SUPER_OVER") {
      const soCode = superOverWinner || m.teamACode;
      setResultSummary(`${soCode} won via Super Over (Match Tied)`);
      return;
    }

    const aRuns = Math.round(Number(scoreA.runs) || 0);
    const bRuns = Math.round(Number(scoreB.runs) || 0);
    if (aRuns > bRuns) {
      setWinnerChoice(m.teamACode);
      setResultSummary(`${m.teamACode} won by ${aRuns - bRuns} runs`);
    } else if (bRuns > aRuns) {
      setWinnerChoice(m.teamBCode);
      const wktsLeft = Math.max(1, 10 - (Number(scoreB.wickets) || 0));
      const dec = cricketOversToDecimal(scoreB.overs);
      const ballsLeft = Math.max(0, Math.round((20 - dec) * 6));
      setResultSummary(
        ballsLeft > 0
          ? `${m.teamBCode} won by ${wktsLeft} wicket${wktsLeft === 1 ? "" : "s"} (${ballsLeft} balls remaining)`
          : `${m.teamBCode} won by ${wktsLeft} wicket${wktsLeft === 1 ? "" : "s"}`
      );
    } else {
      setWinnerChoice("SUPER_OVER");
      setResultSummary(
        `Match Tied — ${superOverWinner || m.teamACode} won Super Over`
      );
    }
  }

  async function handleSubmitScore(m: MatchDoc) {
    if (!db) return;
    setSavingScore(true);
    try {
      if (editorMode === "LIVE") {
        await updateLiveMatchScore(db, m.id, {
          teamAScore: scoreA,
          teamBScore: scoreB,
          liveNote,
        });
        onNotice?.({
          kind: "success",
          text: `Live score updated for Match #${m.matchNo}.`,
        });
      } else {
        const finalWinner =
          resultStatus === "ABANDONED" || winnerChoice === "NR"
            ? "NR"
            : winnerChoice === "SUPER_OVER"
              ? superOverWinner || m.teamACode
              : winnerChoice || null;

        await finalizeMatchResult(db, m.id, {
          status: resultStatus,
          teamAScore: resultStatus === "ABANDONED" ? null : scoreA,
          teamBScore: resultStatus === "ABANDONED" ? null : scoreB,
          winnerCode: finalWinner,
          superOverWinnerCode:
            winnerChoice === "SUPER_OVER" ? superOverWinner : null,
          resultSummary,
          playerOfMatch,
        });
        onNotice?.({
          kind: "success",
          text: `Match #${m.matchNo} finalized — Points Table, NRR, and News Feed updated!`,
        });
      }
      setActiveMatchId(null);
    } catch (err) {
      onNotice?.({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to save match score.",
      });
    } finally {
      setSavingScore(false);
    }
  }

  async function handleDeleteMatch(matchId: string) {
    if (!db) return;
    setDeletingId(matchId);
    try {
      await deleteMatch(db, matchId);
      setConfirmDeleteId(null);
      if (activeMatchId === matchId) setActiveMatchId(null);
      onNotice?.({
        kind: "success",
        text: "Fixture deleted and Points Table / News synced.",
      });
    } catch (err) {
      onNotice?.({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to delete fixture.",
      });
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="mt-5 space-y-6 overflow-x-hidden">
      {matches.length === 0 && (
        <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3.5 text-xs font-medium text-amber-200">
          No fixtures added yet — add or bulk-import matches here as soon as the
          official IPL 2027 schedule is announced.
        </div>
      )}

      {/* 1. SCHEDULE CREATOR + BULK IMPORTER */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <form
          onSubmit={handleSaveFixture}
          className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md sm:p-5"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-amber-400" />
              <h2 className="text-base font-bold text-white">
                {editingMatchId
                  ? `Edit Fixture #${matchNo}`
                  : "Add Official Match Fixture"}
              </h2>
            </div>
            {editingMatchId && (
              <button
                type="button"
                onClick={resetFixtureForm}
                className="text-xs font-semibold text-slate-400 hover:text-white"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="text-[11px] font-semibold text-slate-300">
                Match #
              </label>
              <input
                type="number"
                min={1}
                required
                value={matchNo}
                onChange={(e) => setMatchNo(Number(e.target.value))}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none sm:min-h-0"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-300">
                Stage
              </label>
              <select
                value={stage}
                onChange={(e) => setStage(e.target.value as MatchStage)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none sm:min-h-0"
              >
                {STAGES.map((st) => (
                  <option key={st} value={st}>
                    {MATCH_STAGE_LABEL[st]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-300">
                Team A (Home / Batting 1st)
              </label>
              <select
                value={teamACode}
                onChange={(e) => setTeamACode(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold text-white focus:border-amber-500/60 focus:outline-none sm:min-h-0"
              >
                {franchiseOptions.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.code} — {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-300">
                Team B
              </label>
              <select
                value={teamBCode}
                onChange={(e) => setTeamBCode(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold text-white focus:border-amber-500/60 focus:outline-none sm:min-h-0"
              >
                {franchiseOptions.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.code} — {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-300">
                Venue *
              </label>
              <input
                type="text"
                required
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                placeholder="e.g. MA Chidambaram Stadium, Chennai"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none sm:min-h-0"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-300">
                Date &amp; IST Kickoff Time *
              </label>
              <input
                type="text"
                required
                value={startTimeIst}
                onChange={(e) => setStartTimeIst(e.target.value)}
                placeholder="e.g. 22 Mar 2027, 7:30 PM IST"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none sm:min-h-0"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingFixture}
            className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {savingFixture
              ? "Saving..."
              : editingMatchId
                ? "Update Fixture"
                : "Add Fixture to Schedule"}
          </button>
        </form>

        {/* Bulk Schedule Importer */}
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-sky-400" />
              <h2 className="text-base font-bold text-white">
                Bulk Schedule Import (JSON or CSV)
              </h2>
            </div>

            <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-slate-600">
              <Upload className="h-3.5 w-3.5 text-sky-400" />
              Upload File
              <input
                type="file"
                accept=".json,.csv,.txt"
                onChange={handleBulkFileUpload}
                className="hidden"
              />
            </label>
          </div>

          <p className="mt-2.5 text-[11px] leading-relaxed text-slate-400">
            CSV columns:{" "}
            <code>matchNo,stage,teamACode,teamBCode,venue,startTimeIst</code>{" "}
            (or JSON array with those keys). Stages: <code>LEAGUE</code>,{" "}
            <code>QUALIFIER_1</code>, <code>ELIMINATOR</code>,{" "}
            <code>QUALIFIER_2</code>, <code>FINAL</code>.
          </p>

          <textarea
            rows={7}
            value={bulkInput}
            onChange={(e) => setBulkInput(e.target.value)}
            placeholder="Paste official JSON array or CSV schedule lines here once announced..."
            className="mt-2.5 w-full rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-200 placeholder:text-slate-600 focus:border-sky-400/60 focus:outline-none"
          />

          <button
            type="button"
            disabled={importingBulk || !bulkInput.trim()}
            onClick={handleBulkImport}
            className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-sky-400 disabled:opacity-40"
          >
            <Upload className="h-4 w-4" />
            {importingBulk ? "Importing..." : "Bulk Import Official Fixtures"}
          </button>
        </div>
      </div>

      {/* 2. MATCH SCHEDULE & SCORE CENTER */}
      <section className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md sm:p-5">
        <div className="flex flex-col gap-3 border-b border-slate-800 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-emerald-400" />
            <h2 className="text-base font-bold text-white">
              Match Schedule &amp; Score Center ({filteredMatches.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(["ALL", "LIVE", "UPCOMING", "COMPLETED"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-bold transition sm:min-h-0 ${
                  statusFilter === st
                    ? "border-amber-400 bg-amber-500/20 text-amber-200"
                    : "border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200"
                }`}
              >
                {st}
              </button>
            ))}

            <select
              aria-label="Filter matches by franchise"
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              className="min-h-[38px] rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-200 focus:border-amber-500/60 focus:outline-none sm:min-h-0"
            >
              <option value="ALL">All Franchises</option>
              {franchiseOptions.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.code}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredMatches.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-500">
            No fixtures match the selected filters.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {filteredMatches.map((m) => {
              const teamA = franchiseOptions.find(
                (t) => t.code === m.teamACode
              );
              const teamB = franchiseOptions.find(
                (t) => t.code === m.teamBCode
              );
              const isOpen = activeMatchId === m.id;
              const isConfirmingDel = confirmDeleteId === m.id;

              return (
                <div
                  key={m.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 sm:p-4"
                >
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-200">
                          Match #{m.matchNo}
                        </span>
                        <span className="rounded border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[10px] font-bold uppercase text-sky-300">
                          {MATCH_STAGE_LABEL[m.stage]}
                        </span>
                        <span
                          className={`rounded border px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                            m.status === "LIVE"
                              ? "border-rose-500/60 bg-rose-500/20 text-rose-200"
                              : m.status === "COMPLETED"
                                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                                : m.status === "ABANDONED"
                                  ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                                  : "border-slate-700 bg-slate-800/80 text-slate-300"
                          }`}
                        >
                          {m.status}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 text-sm font-extrabold text-white">
                        <span className="inline-flex items-center gap-1.5">
                          <TeamLogoBadge
                            code={m.teamACode}
                            name={teamA?.name ?? m.teamACode}
                            logoUrl={teamA?.logoUrl}
                            primaryColor={teamA?.primaryColor}
                            secondaryColor={teamA?.secondaryColor}
                            size="xs"
                          />
                          <span>{m.teamACode}</span>
                          {m.teamAScore && (
                            <span className="font-mono text-xs text-emerald-300">
                              {formatInningsShort(m.teamAScore)}
                            </span>
                          )}
                        </span>
                        <span className="text-xs text-slate-500">vs</span>
                        <span className="inline-flex items-center gap-1.5">
                          <TeamLogoBadge
                            code={m.teamBCode}
                            name={teamB?.name ?? m.teamBCode}
                            logoUrl={teamB?.logoUrl}
                            primaryColor={teamB?.primaryColor}
                            secondaryColor={teamB?.secondaryColor}
                            size="xs"
                          />
                          <span>{m.teamBCode}</span>
                          {m.teamBScore && (
                            <span className="font-mono text-xs text-emerald-300">
                              {formatInningsShort(m.teamBScore)}
                            </span>
                          )}
                        </span>
                      </div>

                      <div className="text-[11px] text-slate-400">
                        {m.venue} • {m.startTimeIst}
                      </div>

                      {m.liveNote && m.status === "LIVE" && (
                        <div className="text-xs font-semibold text-rose-300">
                          LIVE: {m.liveNote}
                        </div>
                      )}
                      {m.resultSummary && (
                        <div className="text-xs font-semibold text-emerald-300">
                          {m.resultSummary}
                          {m.playerOfMatch
                            ? ` • POTM: ${m.playerOfMatch}`
                            : ""}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openScoreEditor(m, "LIVE")}
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200 transition hover:bg-rose-500/25 sm:min-h-0 sm:flex-none"
                      >
                        <Radio className="h-3.5 w-3.5" />
                        Update Live Score
                      </button>

                      <button
                        type="button"
                        onClick={() => openScoreEditor(m, "RESULT")}
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/25 sm:min-h-0 sm:flex-none"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Enter / Edit Result
                      </button>

                      <button
                        type="button"
                        onClick={() => startEditFixture(m)}
                        title="Edit Fixture Details"
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 p-2 text-slate-300 hover:text-white sm:min-h-0 sm:min-w-0"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>

                      {!isConfirmingDel ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(m.id)}
                          title="Delete Fixture"
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 p-2 text-slate-400 hover:border-rose-500/50 hover:text-rose-300 sm:min-h-0 sm:min-w-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <div className="flex w-full items-center gap-1.5 sm:w-auto">
                          <button
                            type="button"
                            disabled={deletingId === m.id}
                            onClick={() => handleDeleteMatch(m.id)}
                            className="min-h-[44px] flex-1 rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-400 disabled:opacity-50 sm:min-h-0 sm:flex-none"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[44px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 sm:min-h-0 sm:flex-none"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* INLINE LIVE SCORE / RESULT EDITOR */}
                  {isOpen && (
                    <div className="mt-4 space-y-4 border-t border-slate-800 pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                          {editorMode === "LIVE"
                            ? `Live Score Entry — Match #${m.matchNo}`
                            : `Final Match Result — Match #${m.matchNo}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => setActiveMatchId(null)}
                          className="text-xs font-semibold text-slate-400 hover:text-white"
                        >
                          Close
                        </button>
                      </div>

                      {editorMode === "RESULT" && (
                        <div className="flex flex-wrap gap-2">
                          {(["COMPLETED", "ABANDONED"] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => {
                                setResultStatus(st);
                                if (st === "ABANDONED") {
                                  setWinnerChoice("NR");
                                  setResultSummary(
                                    "Match abandoned — 1 point each"
                                  );
                                }
                              }}
                              className={`min-h-[40px] rounded-xl border px-3 py-1.5 text-xs font-bold transition sm:min-h-0 ${
                                resultStatus === st
                                  ? "border-amber-400 bg-amber-500/20 text-amber-200"
                                  : "border-slate-800 bg-slate-900 text-slate-400"
                              }`}
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                      )}

                      {(editorMode === "LIVE" ||
                        resultStatus === "COMPLETED") && (
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                          {[
                            {
                              code: m.teamACode,
                              score: scoreA,
                              setScore: setScoreA,
                            },
                            {
                              code: m.teamBCode,
                              score: scoreB,
                              setScore: setScoreB,
                            },
                          ].map((side) => (
                            <div
                              key={side.code}
                              className="rounded-xl border border-slate-800 bg-slate-900/75 p-3"
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-extrabold text-white">
                                  {side.code} Innings
                                </span>
                                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(side.score.isAllOut)}
                                    onChange={(e) =>
                                      side.setScore((prev) => ({
                                        ...prev,
                                        isAllOut: e.target.checked,
                                        wickets: e.target.checked
                                          ? 10
                                          : prev.wickets,
                                      }))
                                    }
                                    className="h-4 w-4 rounded accent-amber-500"
                                  />
                                  All Out (20.0 ov NRR)
                                </label>
                              </div>

                              <div className="mt-2.5 grid grid-cols-3 gap-2">
                                <div>
                                  <label className="text-[10px] font-semibold text-slate-400">
                                    Runs
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    value={side.score.runs}
                                    onChange={(e) =>
                                      side.setScore((prev) => ({
                                        ...prev,
                                        runs: Number(e.target.value),
                                      }))
                                    }
                                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-white"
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
                                    value={side.score.wickets}
                                    onChange={(e) => {
                                      const w = Math.min(
                                        10,
                                        Math.max(0, Number(e.target.value))
                                      );
                                      side.setScore((prev) => ({
                                        ...prev,
                                        wickets: w,
                                        isAllOut: w >= 10 ? true : prev.isAllOut,
                                      }));
                                    }}
                                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-white"
                                  />
                                </div>
                                <div>
                                  <label className="text-[10px] font-semibold text-slate-400">
                                    Overs (0.0–20.0)
                                  </label>
                                  <input
                                    type="text"
                                    value={side.score.overs}
                                    onChange={(e) =>
                                      side.setScore((prev) => ({
                                        ...prev,
                                        overs: e.target.value,
                                      }))
                                    }
                                    placeholder="19.4"
                                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 font-mono text-xs font-bold text-white"
                                  />
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {editorMode === "LIVE" ? (
                        <div>
                          <label className="text-[11px] font-semibold text-slate-300">
                            Live Status Note
                          </label>
                          <input
                            type="text"
                            value={liveNote}
                            onChange={(e) => setLiveNote(e.target.value)}
                            placeholder="e.g. MI need 24 runs from 14 balls"
                            className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white focus:border-rose-400 focus:outline-none sm:min-h-0"
                          />
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <div>
                              <label className="text-[11px] font-semibold text-slate-300">
                                Winner
                              </label>
                              <select
                                value={winnerChoice}
                                disabled={resultStatus === "ABANDONED"}
                                onChange={(e) => setWinnerChoice(e.target.value)}
                                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-50 sm:min-h-0"
                              >
                                <option value={m.teamACode}>
                                  {m.teamACode} Won
                                </option>
                                <option value={m.teamBCode}>
                                  {m.teamBCode} Won
                                </option>
                                <option value="SUPER_OVER">
                                  Tied — Super Over Winner
                                </option>
                                <option value="NR">No Result (1 pt each)</option>
                              </select>
                            </div>

                            {winnerChoice === "SUPER_OVER" &&
                              resultStatus === "COMPLETED" && (
                                <div>
                                  <label className="text-[11px] font-semibold text-slate-300">
                                    Super Over Winner
                                  </label>
                                  <select
                                    value={superOverWinner}
                                    onChange={(e) =>
                                      setSuperOverWinner(e.target.value)
                                    }
                                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-bold text-white sm:min-h-0"
                                  >
                                    <option value={m.teamACode}>
                                      {m.teamACode}
                                    </option>
                                    <option value={m.teamBCode}>
                                      {m.teamBCode}
                                    </option>
                                  </select>
                                </div>
                              )}

                            <div>
                              <label className="text-[11px] font-semibold text-slate-300">
                                Player of the Match (Optional)
                              </label>
                              <input
                                type="text"
                                value={playerOfMatch}
                                onChange={(e) =>
                                  setPlayerOfMatch(e.target.value)
                                }
                                placeholder="e.g. Virat Kohli"
                                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white sm:min-h-0"
                              />
                            </div>
                          </div>

                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="text-[11px] font-semibold text-slate-300">
                                Result Summary *
                              </label>
                              <button
                                type="button"
                                onClick={() => autoGenerateSummary(m)}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 hover:text-amber-200"
                              >
                                <Sparkles className="h-3 w-3" />
                                Auto-Generate Summary
                              </button>
                            </div>
                            <input
                              type="text"
                              value={resultSummary}
                              onChange={(e) => setResultSummary(e.target.value)}
                              placeholder="e.g. CSK won by 14 runs"
                              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white sm:min-h-0"
                            />
                          </div>
                        </div>
                      )}

                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={savingScore}
                          onClick={() => handleSubmitScore(m)}
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-black text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50 sm:w-auto"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          {savingScore
                            ? "Saving..."
                            : editorMode === "LIVE"
                              ? "Save Live Score"
                              : "Save Match Result"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. ADMIN LIVE POINTS TABLE PREVIEW */}
      <PointsTableView
        teams={franchiseOptions}
        matches={matches}
        title="Live IPL 2027 Points Table Preview (Auto-Calculated NRR)"
      />
    </div>
  );
}
