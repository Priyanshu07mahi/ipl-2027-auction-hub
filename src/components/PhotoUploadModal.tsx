"use client";

import React, { useState } from "react";
import { Camera, Link2, Sparkles, Trash2, Upload, X } from "lucide-react";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import {
  compressImageFileToDataUrl,
  compressImageUrlToDataUrl,
  extractImageFromDataTransfer,
  ImageCorsBlockedError,
} from "@/lib/imageCompressor";
import { PlayerRole, TeamDoc } from "@/types/ipl";
import { PlayerAvatar } from "@/components/PlayerAvatar";

export interface PhotoUploadTarget {
  kind: "pool" | "squad" | "staff";
  playerId: string;
  playerName: string;
  currentImageUrl?: string | null;
  teamCode?: string;
  role?: PlayerRole | null;
  overseas?: boolean;
}

interface PhotoUploadModalProps {
  isOpen: boolean;
  target: PhotoUploadTarget | null;
  onClose: () => void;
  onSaved?: (newUrl: string) => void;
}

function estimateDataUrlKb(url: string): number | null {
  if (!url.startsWith("data:")) return null;
  const base64Part = url.split(",")[1] ?? "";
  return Math.max(1, Math.round((base64Part.length * 3) / 4 / 1024));
}

export function PhotoUploadModal({
  isOpen,
  target,
  onClose,
  onSaved,
}: PhotoUploadModalProps) {
  if (!isOpen || !target) return null;
  return (
    <PhotoUploadDialog
      key={`${target.kind}-${target.playerId}-${target.teamCode ?? ""}`}
      target={target}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

function PhotoUploadDialog({
  target,
  onClose,
  onSaved,
}: {
  target: PhotoUploadTarget;
  onClose: () => void;
  onSaved?: (newUrl: string) => void;
}) {
  const [imageUrl, setImageUrl] = useState(target.currentImageUrl ?? "");
  const [compressing, setCompressing] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [dragNotice, setDragNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const estimatedKb = estimateDataUrlKb(imageUrl);

  async function processFile(file: File) {
    setCompressing(true);
    setError(null);
    setDragNotice(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 220, 0.82);
      setImageUrl(dataUrl);
      setDragNotice("Image compressed to 220×220 and ready to save.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to compress image."
      );
    } finally {
      setCompressing(false);
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await processFile(file);
  }

  function handleDragEnter(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  }

  function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragOver) setIsDragOver(true);
  }

  function handleDragLeave(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDragOver(false);
  }

  async function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    setError(null);
    setDragNotice(null);

    const extracted = extractImageFromDataTransfer(e.dataTransfer);
    if (!extracted) {
      setError(
        "No image file or image URL found in the dropped content. Try dragging an image thumbnail directly or pasting its URL."
      );
      return;
    }

    if (extracted.kind === "file") {
      await processFile(extracted.file);
      return;
    }

    setCompressing(true);
    try {
      const compressed = await compressImageUrlToDataUrl(
        extracted.url,
        220,
        0.82
      );
      setImageUrl(compressed);
      setDragNotice(
        "Chrome image captured & compressed to 220×220 for Firestore!"
      );
    } catch (err) {
      if (err instanceof ImageCorsBlockedError) {
        setImageUrl(extracted.url);
        setDragNotice(
          "Host blocked pixel compression (CORS) — linked the image URL directly. Verify the preview above and click Save Photo to Database."
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Could not process dragged image."
        );
      }
    } finally {
      setCompressing(false);
    }
  }

  async function handleSave() {
    if (!db || !target) return;
    setSaving(true);
    setError(null);
    const finalUrl = imageUrl.trim();

    try {
      if (target.kind === "pool") {
        const batch = writeBatch(db);
        batch.update(doc(db, "players", target.playerId), {
          imageUrl: finalUrl,
        });

        const teamsSnap = await getDocs(collection(db, "teams"));
        const normalizedTargetName = target.playerName.trim().toLowerCase();

        teamsSnap.forEach((teamDoc) => {
          const teamData = teamDoc.data() as TeamDoc;
          if (!Array.isArray(teamData.squad) || teamData.squad.length === 0) {
            return;
          }
          let changed = false;
          const updatedSquad = teamData.squad.map((sp) => {
            const matchesId = sp.id === target.playerId;
            const matchesName =
              sp.name.trim().toLowerCase() === normalizedTargetName;
            if (matchesId || matchesName) {
              changed = true;
              return { ...sp, imageUrl: finalUrl };
            }
            return sp;
          });
          if (changed) {
            batch.update(teamDoc.ref, { squad: updatedSquad });
          }
        });

        await batch.commit();
      } else if (target.kind === "squad" && target.teamCode) {
        const teamRef = doc(db, "teams", target.teamCode);
        const snap = await getDoc(teamRef);
        if (!snap.exists()) {
          throw new Error(`Team ${target.teamCode} was not found.`);
        }
        const teamData = snap.data() as TeamDoc;
        const updatedSquad = teamData.squad.map((sp) =>
          sp.id === target.playerId ? { ...sp, imageUrl: finalUrl } : sp
        );
        await updateDoc(teamRef, { squad: updatedSquad });
      } else if (target.kind === "staff" && target.teamCode) {
        const teamRef = doc(db, "teams", target.teamCode);
        const snap = await getDoc(teamRef);
        if (!snap.exists()) {
          throw new Error(`Team ${target.teamCode} was not found.`);
        }
        const teamData = snap.data() as TeamDoc;
        const staffList = Array.isArray(teamData.supportStaff)
          ? teamData.supportStaff
          : [];
        const updatedStaff = staffList.map((st) =>
          st.id === target.playerId ? { ...st, photoUrl: finalUrl } : st
        );
        await updateDoc(teamRef, { supportStaff: updatedStaff });
      }

      onSaved?.(finalUrl);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save photo to database."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="photo-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div className="max-h-[92dvh] w-full max-w-[94vw] overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl sm:max-w-md">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
              <Camera className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="photo-modal-title"
                className="text-sm font-bold text-white"
              >
                Player Photo — {target.playerName}
              </h2>
              <p className="text-[11px] text-slate-400">
                {target.kind === "squad" && target.teamCode
                  ? `${target.teamCode} Squad`
                  : "Auction Player Pool"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close photo modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Live Preview */}
          <div className="flex items-center gap-4 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <PlayerAvatar
              name={target.playerName}
              imageUrl={imageUrl}
              role={target.role}
              overseas={target.overseas}
              size="lg"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-white">Live Preview</div>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {imageUrl
                  ? estimatedKb !== null
                    ? `Compressed Data URL (~${estimatedKb} KB, 220×220)`
                    : "Using linked image URL / path"
                  : "No photo set — styled initials fallback active"}
              </p>
              {imageUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setImageUrl("");
                    setDragNotice(null);
                  }}
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-rose-400 hover:text-rose-300"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear Photo
                </button>
              )}
            </div>
          </div>

          {/* Option 1: Direct Chrome Drag-and-Drop + File Upload */}
          <div
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`rounded-2xl border-2 border-dashed p-4 text-center transition ${
              isDragOver
                ? "border-amber-400 bg-amber-500/15 shadow-[0_0_24px_rgba(245,158,11,0.25)]"
                : "border-sky-500/40 bg-sky-500/10 hover:border-sky-400/70"
            }`}
          >
            <div className="flex flex-col items-center gap-2">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-full ${
                  isDragOver
                    ? "bg-amber-400/20 text-amber-300"
                    : "bg-sky-500/20 text-sky-300"
                }`}
              >
                {isDragOver ? (
                  <Sparkles className="h-5 w-5 animate-pulse" />
                ) : (
                  <Upload className="h-5 w-5" />
                )}
              </div>
              <div className="text-xs font-bold text-white">
                {compressing
                  ? "Processing & compressing image..."
                  : isDragOver
                    ? "Drop image here!"
                    : "Drag & Drop Image Directly from Google Chrome"}
              </div>
              <p className="text-[11px] text-slate-400">
                Drag any photo from Chrome / Google Images, or choose a file
                from your device.
              </p>
              <label className="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/40 bg-slate-950/70 px-3 py-1.5 text-[11px] font-bold text-sky-300 transition hover:bg-slate-900">
                <Upload className="h-3.5 w-3.5" />
                <span>Choose File from Device</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={compressing}
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {dragNotice && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
              {dragNotice}
            </div>
          )}

          {/* Option 2: Paste Image URL */}
          <div>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <Link2 className="h-3.5 w-3.5 text-slate-400" />
              2. Or Paste Image URL / Local Path
            </label>
            <input
              type="text"
              value={imageUrl.startsWith("data:") ? "" : imageUrl}
              onChange={(e) => {
                setDragNotice(null);
                setImageUrl(e.target.value);
              }}
              placeholder="/players/player-name.jpg or https://..."
              className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:border-amber-500/60 focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-800 bg-slate-950/60 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 sm:min-h-0"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || compressing}
            onClick={handleSave}
            className="min-h-[44px] rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50 sm:min-h-0"
          >
            {saving ? "Saving..." : "Save Photo to Database"}
          </button>
        </div>
      </div>
    </div>
  );
}
