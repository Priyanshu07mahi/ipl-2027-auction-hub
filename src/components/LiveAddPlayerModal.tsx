"use client";

import React, { useState } from "react";
import { Plus, Upload, X, Zap } from "lucide-react";
import { collection, doc, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { formatRupeesFromLakh } from "@/lib/formatters";
import { compressImageFileToDataUrl } from "@/lib/imageCompressor";
import {
  ActivityItem,
  AuctionPlayer,
  AvailabilityTag,
  PlayerRole,
} from "@/types/ipl";
import { PlayerAvatar } from "@/components/PlayerAvatar";

interface LiveAddPlayerModalProps {
  isOpen: boolean;
  nextSrNo: number;
  onClose: () => void;
  onAdded?: (player: AuctionPlayer) => void;
}

const ROLES: PlayerRole[] = [
  "Batter",
  "All-Rounder",
  "Wicketkeeper",
  "Fast Bowler",
  "Spinner",
];

const AVAILABILITY_OPTIONS: AvailabilityTag[] = [
  "AVAILABLE",
  "PARTIAL",
  "UNCERTAIN",
  "LATE_ADDITION",
];

const BASE_PRICE_CHIPS = [30, 50, 75, 100, 200];

export function LiveAddPlayerModal({
  isOpen,
  nextSrNo,
  onClose,
  onAdded,
}: LiveAddPlayerModalProps) {
  if (!isOpen) return null;
  return (
    <LiveAddPlayerDialog
      nextSrNo={nextSrNo}
      onClose={onClose}
      onAdded={onAdded}
    />
  );
}

function LiveAddPlayerDialog({
  nextSrNo,
  onClose,
  onAdded,
}: Omit<LiveAddPlayerModalProps, "isOpen">) {
  const [name, setName] = useState("");
  const [role, setRole] = useState<PlayerRole>("Batter");
  const [country, setCountry] = useState("India");
  const [overseas, setOverseas] = useState(false);
  const [basePriceLakh, setBasePriceLakh] = useState<number>(30);
  const [setCode, setSetCode] = useState("LIVE-ADD");
  const [availabilityTag, setAvailabilityTag] =
    useState<AvailabilityTag>("LATE_ADDITION");
  const [availabilityNote, setAvailabilityNote] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [compressing, setCompressing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setCompressing(true);
    setError(null);
    try {
      const compressed = await compressImageFileToDataUrl(file, 220, 0.82);
      setImageUrl(compressed);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to compress photo."
      );
    } finally {
      setCompressing(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!db) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Player name is required.");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const playerRef = doc(collection(db, "players"));
      const cleanCountry = country.trim() || "India";
      const cleanSetCode = setCode.trim() || "LIVE-ADD";
      const cleanPrice = Math.max(0, Math.round(Number(basePriceLakh) || 0));

      const newPlayer: AuctionPlayer = {
        id: playerRef.id,
        srNo: nextSrNo,
        setNo: 99,
        setCode: cleanSetCode,
        name: trimmedName,
        country: cleanCountry,
        overseas,
        role,
        basePriceLakh: cleanPrice,
        status: "UPCOMING",
        optedIn: true,
        availabilityTag,
        isOnTheSpotAddition: true,
        soldTo: null,
        soldPriceLakh: null,
        imageUrl: imageUrl.trim(),
        ...(availabilityNote.trim()
          ? { availabilityNote: availabilityNote.trim() }
          : {}),
      };

      const batch = writeBatch(db);
      batch.set(playerRef, newPlayer);

      const feedRef = doc(collection(db, "activity_feed"));
      const feedItem: ActivityItem = {
        id: feedRef.id,
        type: "PLAYER_ADDED",
        title: `Live Player Added: ${newPlayer.name}`,
        description: `${newPlayer.role} (${newPlayer.country}) added on the spot in ${newPlayer.setCode} at base ${formatRupeesFromLakh(newPlayer.basePriceLakh)}.`,
        amountLakh: newPlayer.basePriceLakh,
        createdAt: Date.now(),
      };
      batch.set(feedRef, feedItem);

      await batch.commit();
      onAdded?.(newPlayer);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to add player to pool."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="live-add-player-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div className="max-h-[92dvh] w-full max-w-[94vw] overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl sm:max-w-lg">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-800 bg-slate-900/95 px-5 py-4 backdrop-blur-sm">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <Zap className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="live-add-player-title"
                className="text-sm font-bold text-white"
              >
                Live Add Player (On-the-Fly)
              </h2>
              <p className="text-[11px] text-slate-400">
                Add a surprise player appearing on broadcast directly to the
                pool
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close live add modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {/* Avatar + Photo Quick Picker */}
          <div className="flex items-center gap-3.5 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <PlayerAvatar
              name={name || "New Player"}
              imageUrl={imageUrl}
              role={role}
              overseas={overseas}
              size="lg"
            />
            <div className="min-w-0 flex-1 space-y-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-[11px] font-bold text-sky-300 hover:bg-sky-500/25">
                <Upload className="h-3.5 w-3.5" />
                {compressing ? "Compressing..." : "Upload Photo (Auto-220px)"}
                <input
                  type="file"
                  accept="image/*"
                  disabled={compressing}
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
              <input
                type="text"
                value={imageUrl.startsWith("data:") ? "" : imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="Or paste image URL / /players/..."
                className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-[11px] text-white placeholder:text-slate-600 focus:border-amber-500/60 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="text-[11px] font-semibold text-slate-300">
                Player Name *
              </label>
              <input
                type="text"
                required
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Corbin Bosch"
                className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500/60 focus:outline-none"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-300">
                Role
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as PlayerRole)}
                className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500/60 focus:outline-none"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-300">
                Country
              </label>
              <input
                type="text"
                value={country}
                onChange={(e) => {
                  const next = e.target.value;
                  setCountry(next);
                  setOverseas(next.trim().toLowerCase() !== "india");
                }}
                className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500/60 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-semibold text-slate-300">
                  Base Price (Lakhs) —{" "}
                  <span className="text-emerald-400">
                    {formatRupeesFromLakh(basePriceLakh)}
                  </span>
                </label>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {BASE_PRICE_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setBasePriceLakh(chip)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                      basePriceLakh === chip
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                        : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                    }`}
                  >
                    {formatRupeesFromLakh(chip)}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={0}
                value={basePriceLakh}
                onChange={(e) => setBasePriceLakh(Number(e.target.value))}
                className="mt-2 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500/60 focus:outline-none"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-300">
                Set Code
              </label>
              <input
                type="text"
                value={setCode}
                onChange={(e) => setSetCode(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500/60 focus:outline-none"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-300">
                Availability Tag
              </label>
              <select
                value={availabilityTag}
                onChange={(e) =>
                  setAvailabilityTag(e.target.value as AvailabilityTag)
                }
                className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500/60 focus:outline-none"
              >
                {AVAILABILITY_OPTIONS.map((tag) => (
                  <option key={tag} value={tag}>
                    {tag}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="text-[11px] font-semibold text-slate-300">
                Availability Note (Optional)
              </label>
              <input
                type="text"
                value={availabilityNote}
                onChange={(e) => setAvailabilityNote(e.target.value)}
                placeholder="e.g. Surprise late addition to accelerated list"
                className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500/60 focus:outline-none"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={overseas}
              onChange={(e) => setOverseas(e.target.checked)}
              className="h-4 w-4 rounded border-slate-700 bg-slate-950 accent-sky-500"
            />
            Overseas Player
          </label>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-800 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || compressing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {saving ? "Adding..." : "Add to Live Pool"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
