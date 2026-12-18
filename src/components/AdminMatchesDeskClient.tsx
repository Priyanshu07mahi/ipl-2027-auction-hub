"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Edit3,
  ExternalLink,
  Flag,
  Plus,
  Save,
  Trash2,
  Trophy,
  Users,
} from "lucide-react";
import { collection, onSnapshot, orderBy, query } from "firebase/firestore";
import { db } from "@/lib/firebase";
import {
  computeBatterStrikeRate,
  computeBowlerEconomy,
  deleteCricketMatch,
  isIndiaCricketMatch,
  saveCricketFixture,
  saveMatchScorecardSnapshot,
  saveMatchSquads,
} from "@/lib/matchesEngine";
import {
  CricketFormat,
  CricketMatchDoc,
  CricketMatchStatus,
  MatchBatterLine,
  MatchBowlerLine,
  MatchInningsSnapshot,
  MatchSquadMember,
} from "@/types/matches";

type MatchesDeskTab = "fixtures" | "scorecard" | "squads";

const FORMATS: CricketFormat[] = ["T20", "ODI", "Test"];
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
    seriesName: "India International Series 2027",
    matchTitle: "1st T20I",
    format: "T20",
    teamACode: "IND",
    teamAName: "India",
    teamALogoUrl: "",
    teamBCode: "AUS",
    teamBName: "Australia",
    teamBLogoUrl: "",
    venue: "Wankhede Stadium, Mumbai",
    startTimeInput: "2027-03-10T19:30",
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

  // Selected match for Scorecard / Squads editors
  const [selectedMatchId, setSelectedMatchId] = useState<string>("");

  // Scorecard snapshot draft state
  const [scoreStatus, setScoreStatus] =
    useState<CricketMatchStatus>("UPCOMING");
  const [scoreLiveNote, setScoreLiveNote] = useState("");
  const [scoreToss, setScoreToss] = useState("");
  const [scoreResult, setScoreResult] = useState("");
  const [scoreInnings, setScoreInnings] = useState<MatchInningsSnapshot[]>([]);
  const [savingScorecard, setSavingScorecard] = useState(false);

  // Squads draft state
  const [squadDeclared, setSquadDeclared] = useState(false);
  const [teamASquad, setTeamASquad] = useState<MatchSquadMember[]>([]);
  const [teamBSquad, setTeamBSquad] = useState<MatchSquadMember[]>([]);
  const [bulkTextA, setBulkTextA] = useState("");
  const [bulkTextB, setBulkTextB] = useState("");
  const [savingSquads, setSavingSquads] = useState(false);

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
      setMatches(list);
    });
    return () => unsub();
  }, []);

  const selectedMatch = useMemo(
    () => matches.find((m) => m.id === selectedMatchId) ?? matches[0] ?? null,
    [matches, selectedMatchId]
  );

  function loadMatchIntoEditors(m: CricketMatchDoc) {
    setSelectedMatchId(m.id);
    setScoreStatus(m.status);
    setScoreLiveNote(m.liveNote ?? "");
    setScoreToss(m.tossSummary ?? "");
    setScoreResult(m.resultSummary ?? "");
    setScoreInnings(
      Array.isArray(m.innings)
        ? m.innings.map((inn) => ({
            ...inn,
            batting: [...(inn.batting ?? [])],
            bowling: [...(inn.bowling ?? [])],
          }))
        : []
    );
    setSquadDeclared(Boolean(m.squadDeclared));
    setTeamASquad([...(m.teamASquad ?? [])]);
    setTeamBSquad([...(m.teamBSquad ?? [])]);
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
        batting: [],
        bowling: [],
      },
    ]);
  }

  function updateInningsField(
    innIdx: number,
    patch: Partial<MatchInningsSnapshot>
  ) {
    setScoreInnings((prev) =>
      prev.map((inn, i) => (i === innIdx ? { ...inn, ...patch } : inn))
    );
  }

  function addBatterRow(innIdx: number) {
    const newRow: MatchBatterLine = {
      id: `bat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: "",
      status: "not out",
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
      prev.map((inn, i) =>
        i === innIdx
          ? {
              ...inn,
              batting: inn.batting.map((b, bi) =>
                bi === batIdx ? { ...b, ...patch } : b
              ),
            }
          : inn
      )
    );
  }

  function removeBatterRow(innIdx: number, batIdx: number) {
    setScoreInnings((prev) =>
      prev.map((inn, i) =>
        i === innIdx
          ? { ...inn, batting: inn.batting.filter((_, bi) => bi !== batIdx) }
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
      runs: 0,
      wickets: 0,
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
      await saveMatchScorecardSnapshot(db, selectedMatch.id, {
        status: scoreStatus,
        liveNote: scoreLiveNote,
        resultSummary: scoreResult,
        tossSummary: scoreToss,
        innings: scoreInnings,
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

  async function handleSaveSquads(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !selectedMatch) return;
    setSavingSquads(true);
    setNotice(null);
    try {
      await saveMatchSquads(db, selectedMatch.id, {
        squadDeclared,
        teamASquad,
        teamBSquad,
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

        <Link
          href="/matches"
          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3.5 py-2 text-xs font-bold text-sky-200 transition hover:bg-sky-500/25"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          <span>View Public Matches</span>
        </Link>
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

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            {
              id: "fixtures",
              label: `1. Fixtures (${matches.length})`,
              icon: Calendar,
            },
            {
              id: "scorecard",
              label: "2. Manual Scorecard Snapshot",
              icon: ClipboardList,
            },
            { id: "squads", label: "3. Squads / Playing XI", icon: Users },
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
                          onClick={() => {
                            loadMatchIntoEditors(m);
                            setTab("scorecard");
                          }}
                          className="min-h-[38px] rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                        >
                          Scorecard
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            loadMatchIntoEditors(m);
                            setTab("squads");
                          }}
                          className="min-h-[38px] rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-500/25"
                        >
                          Squads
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
              {/* Match Picker & Snapshot Controls */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div className="flex-1">
                    <label className="text-[11px] font-semibold text-slate-400">
                      Select Match to Update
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
                          {m.seriesName} ({m.matchTitle})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="w-full sm:w-44">
                    <label className="text-[11px] font-semibold text-slate-400">
                      Match Status
                    </label>
                    <select
                      value={scoreStatus}
                      onChange={(e) =>
                        setScoreStatus(e.target.value as CricketMatchStatus)
                      }
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold text-white focus:border-emerald-400 focus:outline-none"
                    >
                      {STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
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
                        Toss Summary
                      </label>
                      <input
                        type="text"
                        value={scoreToss}
                        onChange={(e) => setScoreToss(e.target.value)}
                        placeholder="e.g. India won the toss and elected to bat"
                        className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                      />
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

                {selectedMatch && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleAddInnings("A")}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/25"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add {selectedMatch.teamACode} Innings
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAddInnings("B")}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add {selectedMatch.teamBCode} Innings
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={savingScorecard}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 shadow-lg hover:bg-emerald-400 disabled:opacity-50"
                    >
                      <Save className="h-4 w-4" />
                      {savingScorecard
                        ? "Saving Snapshot..."
                        : "Save Scorecard Snapshot"}
                    </button>
                  </div>
                )}
              </div>

              {/* Innings Editors */}
              {scoreInnings.map((inn, innIdx) => (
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
                      onClick={() =>
                        setScoreInnings((prev) =>
                          prev.filter((_, i) => i !== innIdx)
                        )
                      }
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

                    <div className="space-y-2">
                      {inn.batting.map((b, batIdx) => (
                        <div
                          key={b.id}
                          className="grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950/75 p-2.5 sm:grid-cols-12 sm:items-center"
                        >
                          <input
                            type="text"
                            placeholder="Batter Name"
                            value={b.name}
                            onChange={(e) =>
                              updateBatterRow(innIdx, batIdx, {
                                name: e.target.value,
                              })
                            }
                            className="col-span-2 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs font-semibold text-white sm:col-span-3"
                          />
                          <input
                            type="text"
                            placeholder="not out / b Starc"
                            value={b.status}
                            onChange={(e) =>
                              updateBatterRow(innIdx, batIdx, {
                                status: e.target.value,
                              })
                            }
                            className="col-span-2 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs text-slate-300 sm:col-span-3"
                          />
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
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-center text-xs font-bold text-emerald-300 sm:col-span-1"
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
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-center text-xs text-white sm:col-span-1"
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
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-center text-xs text-white sm:col-span-1"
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
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-center text-xs text-white sm:col-span-1"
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
                      ))}
                    </div>
                  </div>

                  {/* Bowling Rows */}
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-bold text-sky-300">
                        Bowling Snapshot ({inn.bowling.length})
                      </span>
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
                      {inn.bowling.map((bw, bowlIdx) => (
                        <div
                          key={bw.id}
                          className="grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950/75 p-2.5 sm:grid-cols-12 sm:items-center"
                        >
                          <input
                            type="text"
                            placeholder="Bowler Name"
                            value={bw.name}
                            onChange={(e) =>
                              updateBowlerRow(innIdx, bowlIdx, {
                                name: e.target.value,
                              })
                            }
                            className="col-span-2 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs font-semibold text-white sm:col-span-4"
                          />
                          <input
                            type="text"
                            placeholder="Overs (4.0)"
                            value={bw.overs}
                            onChange={(e) =>
                              updateBowlerRow(innIdx, bowlIdx, {
                                overs: e.target.value,
                              })
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-center text-xs text-white sm:col-span-2"
                          />
                          <input
                            type="number"
                            min={0}
                            aria-label="Maidens"
                            placeholder="M"
                            value={bw.maidens}
                            onChange={(e) =>
                              updateBowlerRow(innIdx, bowlIdx, {
                                maidens: Number(e.target.value) || 0,
                              })
                            }
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-center text-xs text-white sm:col-span-1"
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
                          <span className="text-center font-mono text-[11px] text-slate-400 sm:col-span-2">
                            Econ {computeBowlerEconomy(bw.runs, bw.overs)}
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
                      ))}
                    </div>
                  </div>
                </div>
              ))}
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
                        label: `${selectedMatch.teamAName} (${selectedMatch.teamACode})`,
                        prefix: "sq-a",
                        list: teamASquad,
                        setList: setTeamASquad,
                        bulk: bulkTextA,
                        setBulk: setBulkTextA,
                      },
                      {
                        label: `${selectedMatch.teamBName} (${selectedMatch.teamBCode})`,
                        prefix: "sq-b",
                        list: teamBSquad,
                        setList: setTeamBSquad,
                        bulk: bulkTextB,
                        setBulk: setBulkTextB,
                      },
                    ] as const
                  ).map((side) => (
                    <div
                      key={side.prefix}
                      className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-4"
                    >
                      <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                        <h3 className="text-sm font-black text-white">
                          {side.label} ({side.list.length})
                        </h3>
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
                                isWicketkeeper: false,
                                isPlayingXI: prev.length < 11,
                              },
                            ])
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-amber-400"
                        >
                          <Plus className="h-3 w-3" />
                          Add Player
                        </button>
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
                                checked={Boolean(player.isPlayingXI)}
                                onChange={(e) =>
                                  side.setList((prev) =>
                                    prev.map((p, i) =>
                                      i === idx
                                        ? {
                                            ...p,
                                            isPlayingXI: e.target.checked,
                                          }
                                        : p
                                    )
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
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </form>
          )}
        </div>
      )}
    </div>
  );
}
