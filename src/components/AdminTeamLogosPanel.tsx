"use client";

import React, { useState } from "react";
import { Link2, Shield, Sparkles, Trash2, Upload } from "lucide-react";
import { db } from "@/lib/firebase";
import { INITIAL_IPL_2027_TEAMS } from "@/lib/seedData";
import { updateTeamLogo } from "@/lib/auctionEngine";
import {
  compressImageFileToDataUrl,
  compressImageUrlToDataUrl,
  extractImageFromDataTransfer,
  ImageCorsBlockedError,
} from "@/lib/imageCompressor";
import { TeamDoc } from "@/types/ipl";
import { TeamLogoBadge } from "@/components/TeamLogoBadge";

interface AdminTeamLogosPanelProps {
  teams: TeamDoc[];
  onNotice?: (notice: { kind: "success" | "error"; text: string }) => void;
}

const ORDERED_TEAM_CODES = [
  "CSK",
  "MI",
  "RCB",
  "KKR",
  "DC",
  "SRH",
  "RR",
  "PBKS",
  "LSG",
  "GT",
];

function TeamLogoCard({
  team,
  onNotice,
}: {
  team: TeamDoc;
  onNotice?: (notice: { kind: "success" | "error"; text: string }) => void;
}) {
  const [urlDraft, setUrlDraft] = useState("");
  const [isDragOver, setIsDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);

  async function saveLogo(nextUrl: string | null, okMsg: string) {
    if (!db) return;
    setBusy(true);
    setCardError(null);
    try {
      await updateTeamLogo(db, team.code, nextUrl);
      onNotice?.({ kind: "success", text: okMsg });
      setUrlDraft("");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : `Failed to update ${team.code} logo.`;
      setCardError(msg);
      onNotice?.({ kind: "error", text: msg });
    } finally {
      setBusy(false);
    }
  }

  async function handleFile(file: File) {
    setBusy(true);
    setCardError(null);
    try {
      const compressed = await compressImageFileToDataUrl(
        file,
        200,
        0.86,
        "contain"
      );
      await updateTeamLogo(db!, team.code, compressed);
      onNotice?.({
        kind: "success",
        text: `${team.shortName} logo compressed & saved to Firestore.`,
      });
    } catch (err) {
      setCardError(
        err instanceof Error ? err.message : "Failed to process image file."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    setCardError(null);
    if (!db) return;

    const payload = extractImageFromDataTransfer(e.dataTransfer);
    if (!payload) {
      setCardError(
        "No image file or URL detected in drop. Try dragging directly from Chrome or pasting a URL."
      );
      return;
    }

    if (payload.kind === "file") {
      await handleFile(payload.file);
      return;
    }

    setBusy(true);
    try {
      const compressed = await compressImageUrlToDataUrl(
        payload.url,
        200,
        0.86,
        "contain"
      );
      await updateTeamLogo(db, team.code, compressed);
      onNotice?.({
        kind: "success",
        text: `${team.shortName} logo captured from Chrome & saved!`,
      });
    } catch (err) {
      if (err instanceof ImageCorsBlockedError) {
        await saveLogo(
          payload.url,
          `${team.shortName} logo URL linked & saved (host blocked pixel compression).`
        );
      } else {
        setCardError(
          err instanceof Error ? err.message : "Could not process dropped logo."
        );
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col justify-between rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md">
      <div>
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <TeamLogoBadge
              code={team.shortName}
              name={team.name}
              logoUrl={team.logoUrl}
              primaryColor={team.primaryColor}
              secondaryColor={team.secondaryColor}
              size="lg"
            />
            <div className="min-w-0">
              <h3 className="truncate text-sm font-extrabold text-white">
                {team.name}
              </h3>
              <p className="text-[11px] font-semibold text-slate-400">
                {team.shortName} •{" "}
                {team.logoUrl?.trim() ? (
                  <span className="text-emerald-400">Logo Active</span>
                ) : (
                  <span className="text-amber-300">Badge Fallback</span>
                )}
              </p>
            </div>
          </div>

          {team.logoUrl?.trim() && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                saveLogo(null, `Removed custom logo for ${team.shortName}.`)
              }
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-bold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-40 sm:min-h-0 sm:py-1"
            >
              <Trash2 className="h-3 w-3" />
              Remove Logo
            </button>
          )}
        </div>

        {/* Drag-and-Drop Zone */}
        <div
          onDragEnter={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragOver(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!isDragOver) setIsDragOver(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
            setIsDragOver(false);
          }}
          onDrop={handleDrop}
          className={`mt-3 rounded-xl border-2 border-dashed p-3 text-center transition ${
            isDragOver
              ? "border-amber-400 bg-amber-500/15"
              : "border-sky-500/35 bg-sky-500/10 hover:border-sky-400/65"
          }`}
        >
          <div className="flex flex-col items-center gap-1.5">
            {isDragOver ? (
              <Sparkles className="h-5 w-5 animate-pulse text-amber-300" />
            ) : (
              <Upload className="h-4 w-4 text-sky-300" />
            )}
            <div className="text-[11px] font-bold text-white">
              {busy
                ? "Processing logo..."
                : isDragOver
                  ? `Drop ${team.shortName} logo here`
                  : "Drag & Drop Crest from Chrome or Device"}
            </div>
            <label className="mt-0.5 inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-lg border border-sky-400/40 bg-slate-950/75 px-3 py-1.5 text-[11px] font-bold text-sky-300 hover:bg-slate-900 sm:min-h-0 sm:px-2.5 sm:py-1 sm:text-[10px]">
              <span>Choose Image File</span>
              <input
                type="file"
                accept="image/*"
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void handleFile(file);
                }}
                className="hidden"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Paste URL Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!urlDraft.trim()) return;
          void saveLogo(
            urlDraft.trim(),
            `Saved logo URL for ${team.shortName}.`
          );
        }}
        className="mt-3 flex flex-col gap-2 sm:flex-row sm:gap-1.5"
      >
        <div className="relative flex-1">
          <Link2 className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder="Paste image URL or /logos/..."
            className="min-h-[44px] w-full rounded-lg border border-slate-800 bg-slate-950 py-2 pl-7 pr-2.5 text-xs text-white placeholder:text-slate-600 focus:border-amber-500/60 focus:outline-none sm:min-h-0 sm:py-1.5 sm:text-[11px]"
          />
        </div>
        <button
          type="submit"
          disabled={busy || !urlDraft.trim()}
          className="min-h-[44px] rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-40 sm:min-h-0 sm:px-2.5 sm:py-1.5 sm:text-[11px]"
        >
          Save URL
        </button>
      </form>

      {cardError && (
        <p className="mt-2 text-[11px] text-rose-300">{cardError}</p>
      )}
    </div>
  );
}

export function AdminTeamLogosPanel({
  teams,
  onNotice,
}: AdminTeamLogosPanelProps) {
  const orderedTeams: TeamDoc[] = ORDERED_TEAM_CODES.map((code) => {
    const live = teams.find((t) => t.code === code);
    if (live) return live;
    return (
      INITIAL_IPL_2027_TEAMS.find((t) => t.code === code) ?? {
        code,
        name: code,
        shortName: code,
        primaryColor: "#334155",
        secondaryColor: "#1E293B",
        logoUrl: null,
        purseRemainingLakh: 0,
        slotsRemaining: 0,
        overseasSlotsRemaining: 0,
        squad: [],
      }
    );
  });

  const configuredCount = orderedTeams.filter((t) =>
    Boolean(t.logoUrl?.trim())
  ).length;

  return (
    <div className="mt-5 space-y-4">
      <div className="flex flex-col gap-2 rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 backdrop-blur-md sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <Shield className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white sm:text-base">
              Franchise Team Logos Manager
            </h2>
            <p className="text-xs text-slate-400">
              Drag crests directly from Google Chrome, upload files, or paste
              URLs. Logos sync live across <code>/</code> and <code>/admin</code>{" "}
              and survive test resets.
            </p>
          </div>
        </div>

        <span className="self-start rounded-full border border-sky-500/40 bg-sky-500/10 px-3 py-1 text-xs font-bold text-sky-300 sm:self-center">
          {configuredCount} / 10 Logos Set
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {orderedTeams.map((team) => (
          <TeamLogoCard key={team.code} team={team} onNotice={onNotice} />
        ))}
      </div>
    </div>
  );
}
