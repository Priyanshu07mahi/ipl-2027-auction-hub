"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Gavel, ShieldCheck, Trophy } from "lucide-react";
import { collection, doc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { AdminAuthGate } from "@/components/AdminAuthGate";
import { LiveAuctionDoc } from "@/types/ipl";

function AdminHubOverview() {
  const [cricketMatchCount, setCricketMatchCount] = useState(0);
  const [teamCount, setTeamCount] = useState(0);
  const [playerCount, setPlayerCount] = useState(0);
  const [auctionStatus, setAuctionStatus] = useState<string>("WAITING");

  useEffect(() => {
    if (!db) return;
    const unsubMatches = onSnapshot(collection(db, "cricket_matches"), (s) =>
      setCricketMatchCount(s.size)
    );
    const unsubTeams = onSnapshot(collection(db, "teams"), (s) =>
      setTeamCount(s.size)
    );
    const unsubPlayers = onSnapshot(collection(db, "players"), (s) =>
      setPlayerCount(s.size)
    );
    const unsubLive = onSnapshot(doc(db, "auction_state", "live"), (s) => {
      if (s.exists()) {
        setAuctionStatus((s.data() as LiveAuctionDoc).status);
      }
    });
    return () => {
      unsubMatches();
      unsubTeams();
      unsubPlayers();
      unsubLive();
    };
  }, []);

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-amber-500/25 bg-slate-900/70 p-5 shadow-[0_8px_32px_rgba(0,0,0,0.45)] backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-black text-white sm:text-xl">
              KhelDesk Admin Hub
            </h1>
            <p className="text-xs text-slate-400">
              Choose a dedicated admin desk below. Your Firebase session is
              shared seamlessly across both desks.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {/* Desk 1: Live & Upcoming Matches */}
        <Link
          href="/admin/matches"
          className="group flex flex-col justify-between rounded-2xl border border-emerald-500/40 bg-gradient-to-br from-emerald-500/15 via-slate-900/85 to-slate-950/90 p-6 shadow-[0_12px_36px_rgba(0,0,0,0.45)] transition hover:-translate-y-0.5 hover:border-emerald-400"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                <Trophy className="h-5 w-5" />
              </div>
              <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-200">
                {cricketMatchCount} Match{cricketMatchCount === 1 ? "" : "es"}
              </span>
            </div>

            <h2 className="mt-4 text-xl font-black text-white">
              Live &amp; Upcoming Matches Desk
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
              Add or edit India &amp; international fixtures, push manual
              between-overs / end-of-day scorecards (batting &amp; bowling
              tables), and declare team Playing XI squads.
            </p>
          </div>

          <div className="mt-6 inline-flex items-center gap-1.5 text-xs font-black text-emerald-300 transition group-hover:translate-x-1">
            <span>Open Matches Desk</span>
            <ArrowRight className="h-4 w-4" />
          </div>
        </Link>

        {/* Desk 2: IPL 2027 Auction */}
        <Link
          href="/admin/auction"
          className="group flex flex-col justify-between rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-500/15 via-slate-900/85 to-slate-950/90 p-6 shadow-[0_12px_36px_rgba(0,0,0,0.45)] transition hover:-translate-y-0.5 hover:border-amber-400"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
                <Gavel className="h-5 w-5" />
              </div>
              <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-200">
                Stage: {auctionStatus}
              </span>
            </div>

            <h2 className="mt-4 text-xl font-black text-white">
              IPL 2027 Auction Desk
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
              Run live bidding, Captain &amp; Vice-Captain assignments, Support
              Staff &amp; photos, Two-Team Trades, Trade Spotlight Banner, News,
              Points Table, and IPL Schedule ({teamCount} teams • {playerCount}{" "}
              pool players).
            </p>
          </div>

          <div className="mt-6 inline-flex items-center gap-1.5 text-xs font-black text-amber-300 transition group-hover:translate-x-1">
            <span>Open IPL 2027 Auction Desk</span>
            <ArrowRight className="h-4 w-4" />
          </div>
        </Link>
      </div>
    </div>
  );
}

export default function AdminHubPage() {
  return (
    <AdminAuthGate activeDesk="hub">{() => <AdminHubOverview />}</AdminAuthGate>
  );
}
