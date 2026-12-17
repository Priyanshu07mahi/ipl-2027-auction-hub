"use client";

import React, { useState } from "react";
import {
  Briefcase,
  Camera,
  Check,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { db } from "@/lib/firebase";
import { saveTeamSupportStaff } from "@/lib/auctionEngine";
import { INITIAL_IPL_2027_TEAMS } from "@/lib/seedData";
import { SupportStaffMember, TeamDoc } from "@/types/ipl";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { TeamLogoBadge } from "@/components/TeamLogoBadge";
import {
  PhotoUploadModal,
  PhotoUploadTarget,
} from "@/components/PhotoUploadModal";

interface AdminSupportStaffPanelProps {
  teams: TeamDoc[];
  selectedTeamCode?: string;
  onSelectTeamCode?: (code: string) => void;
  showTeamSelector?: boolean;
  onNotice?: (notice: { kind: "success" | "error"; text: string }) => void;
}

export function AdminSupportStaffPanel({
  teams,
  selectedTeamCode,
  onSelectTeamCode,
  showTeamSelector = true,
  onNotice,
}: AdminSupportStaffPanelProps) {
  const [internalTeamCode, setInternalTeamCode] = useState<string>("CSK");
  const activeCode = selectedTeamCode ?? internalTeamCode;
  const team = teams.find((t) => t.code === activeCode) ?? teams[0] ?? null;

  const resolvedStaff = React.useMemo<SupportStaffMember[]>(() => {
    if (!team) return [];
    if (Array.isArray(team.supportStaff)) return team.supportStaff;
    return (
      INITIAL_IPL_2027_TEAMS.find((t) => t.code === team.code)?.supportStaff ??
      []
    );
  }, [team]);

  const [draftByTeam, setDraftByTeam] = useState<
    Record<string, SupportStaffMember[]>
  >({});
  const [saving, setSaving] = useState(false);
  const [newRole, setNewRole] = useState("");
  const [newName, setNewName] = useState("");
  const [newPhotoUrl, setNewPhotoUrl] = useState("");
  const [photoTarget, setPhotoTarget] = useState<PhotoUploadTarget | null>(
    null
  );

  const staffRows: SupportStaffMember[] = team
    ? draftByTeam[team.code] ?? resolvedStaff
    : [];

  if (!team) return null;

  const activeTeam = team;
  const hasUnsavedChanges = activeTeam.code in draftByTeam;

  function setTeamCode(code: string) {
    if (onSelectTeamCode) {
      onSelectTeamCode(code);
    } else {
      setInternalTeamCode(code);
    }
  }

  function updateRow(
    staffId: string,
    patch: Partial<Pick<SupportStaffMember, "role" | "name" | "photoUrl">>
  ) {
    setDraftByTeam((prev) => {
      const base = prev[activeTeam.code] ?? resolvedStaff;
      return {
        ...prev,
        [activeTeam.code]: base.map((item) =>
          item.id === staffId ? { ...item, ...patch } : item
        ),
      };
    });
  }

  async function persistStaffList(
    nextList: SupportStaffMember[],
    successMessage: string
  ) {
    if (!db) return;
    setSaving(true);
    try {
      await saveTeamSupportStaff(db, activeTeam.code, nextList);
      setDraftByTeam((prev) => {
        const next = { ...prev };
        delete next[activeTeam.code];
        return next;
      });
      onNotice?.({ kind: "success", text: successMessage });
    } catch (err) {
      onNotice?.({
        kind: "error",
        text:
          err instanceof Error ? err.message : "Failed to save support staff.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveAll() {
    await persistStaffList(
      staffRows,
      `Saved ${activeTeam.shortName} support staff (${staffRows.length} posts).`
    );
  }

  async function handleAddPost(e: React.FormEvent) {
    e.preventDefault();
    const roleTrimmed = newRole.trim();
    if (!roleTrimmed) {
      onNotice?.({
        kind: "error",
        text: "Enter a support staff post/role (e.g., Batting Coach).",
      });
      return;
    }

    const newItem: SupportStaffMember = {
      id: `staff-${activeTeam.code.toLowerCase()}-${Date.now()}`,
      role: roleTrimmed,
      name: newName.trim(),
      photoUrl: newPhotoUrl.trim(),
    };

    const nextList = [...staffRows, newItem];
    setNewRole("");
    setNewName("");
    setNewPhotoUrl("");
    await persistStaffList(
      nextList,
      `Added "${roleTrimmed}" to ${activeTeam.shortName} support staff.`
    );
  }

  async function handleDeletePost(staff: SupportStaffMember) {
    const nextList = staffRows.filter((s) => s.id !== staff.id);
    await persistStaffList(
      nextList,
      `Removed "${staff.role}" from ${activeTeam.shortName} support staff.`
    );
  }

  async function handleLoadDefaultStaff() {
    const seedList =
      INITIAL_IPL_2027_TEAMS.find((t) => t.code === activeTeam.code)
        ?.supportStaff ?? [];
    await persistStaffList(
      seedList,
      `Loaded default IPL 2027 support staff for ${activeTeam.shortName}.`
    );
  }

  return (
    <div className="rounded-2xl border border-amber-500/25 bg-slate-900/65 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md sm:p-5">
      <div className="flex flex-col gap-3 border-b border-slate-800 pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <Briefcase className="h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <h2 className="text-sm font-bold text-white sm:text-base">
              Support Staff Manager — {activeTeam.name} ({staffRows.length})
            </h2>
            <p className="text-[11px] text-slate-400">
              Edit posts, assign/clear names, add new roles, or upload staff
              photos. Changes update public squad cards live.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {staffRows.length === 0 && (
            <button
              type="button"
              disabled={saving}
              onClick={handleLoadDefaultStaff}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-bold text-sky-200 transition hover:bg-sky-500/25 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Load Default Staff
            </button>
          )}
          <button
            type="button"
            disabled={saving || !hasUnsavedChanges}
            onClick={handleSaveAll}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-1.5 text-xs font-black text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Check className="h-3.5 w-3.5" />
            {saving
              ? "Saving..."
              : hasUnsavedChanges
                ? "Save Staff Changes"
                : "All Saved"}
          </button>
        </div>
      </div>

      {showTeamSelector && (
        <div className="mt-3 flex flex-wrap gap-2">
          {teams.map((t) => {
            const active = t.code === activeTeam.code;
            return (
              <button
                key={t.code}
                type="button"
                onClick={() => setTeamCode(t.code)}
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs font-extrabold transition sm:min-h-0 ${
                  active
                    ? "border-amber-400 bg-amber-500/20 text-white"
                    : "border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                }`}
              >
                <TeamLogoBadge
                  code={t.shortName}
                  name={t.name}
                  logoUrl={t.logoUrl}
                  primaryColor={t.primaryColor}
                  secondaryColor={t.secondaryColor}
                  size="xs"
                />
                <span>{t.shortName}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Existing Support Staff Rows */}
      <div className="mt-4 space-y-2.5">
        {staffRows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-800 py-6 text-center text-xs text-slate-500">
            No support staff posts configured for {activeTeam.shortName}. Add a
            post below or click &ldquo;Load Default Staff&rdquo;.
          </p>
        ) : (
          staffRows.map((staff) => (
            <div
              key={staff.id}
              className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-950/75 p-3 lg:flex-row lg:items-center"
            >
              <div className="flex items-center gap-3">
                <PlayerAvatar
                  name={staff.name?.trim() || staff.role || "Staff"}
                  imageUrl={staff.photoUrl}
                  size="sm"
                />
                <span
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                    staff.photoUrl?.trim()
                      ? "border-sky-500/40 bg-sky-500/10 text-sky-300"
                      : "border-slate-700 bg-slate-900 text-slate-400"
                  }`}
                >
                  {staff.photoUrl?.trim() ? "Photo" : "No Photo"}
                </span>
              </div>

              <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Post / Role
                  </label>
                  <input
                    type="text"
                    value={staff.role}
                    onChange={(e) =>
                      updateRow(staff.id, { role: e.target.value })
                    }
                    placeholder="e.g. Head Coach"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-amber-200 focus:border-amber-500/60 focus:outline-none sm:min-h-0"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Staff Name (leave blank if vacant)
                  </label>
                  <input
                    type="text"
                    value={staff.name}
                    onChange={(e) =>
                      updateRow(staff.id, { name: e.target.value })
                    }
                    placeholder="Not assigned yet"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white placeholder:text-slate-600 focus:border-amber-500/60 focus:outline-none sm:min-h-0"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    const ensureSyncedAndOpen = async () => {
                      if (!Array.isArray(activeTeam.supportStaff) && db) {
                        await saveTeamSupportStaff(
                          db,
                          activeTeam.code,
                          staffRows
                        );
                      }
                      setPhotoTarget({
                        kind: "staff",
                        playerId: staff.id,
                        playerName: staff.name?.trim() || staff.role,
                        currentImageUrl: staff.photoUrl ?? "",
                        teamCode: activeTeam.code,
                      });
                    };
                    void ensureSyncedAndOpen();
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1.5 text-[11px] font-bold text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-40 sm:min-h-0"
                >
                  <Camera className="h-3 w-3" />
                  {staff.photoUrl?.trim() ? "Change Photo" : "Add Photo"}
                </button>

                {hasUnsavedChanges && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveAll}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1.5 text-[11px] font-black text-slate-950 transition hover:bg-emerald-400 disabled:opacity-40 sm:min-h-0"
                  >
                    <Check className="h-3 w-3" />
                    Save
                  </button>
                )}

                <button
                  type="button"
                  disabled={saving}
                  aria-label={`Remove ${staff.role}`}
                  onClick={() => handleDeletePost(staff)}
                  className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 transition hover:border-rose-500/50 hover:text-rose-300 disabled:opacity-40 sm:min-h-0 sm:min-w-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Add New Support Staff Post Form */}
      <form
        onSubmit={handleAddPost}
        className="mt-4 rounded-xl border border-slate-800/90 bg-slate-950/60 p-3.5"
      >
        <div className="mb-2 text-xs font-bold text-slate-200">
          Add New Support Staff Post to {activeTeam.shortName}
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
          <input
            type="text"
            required
            value={newRole}
            onChange={(e) => setNewRole(e.target.value)}
            placeholder="Post (e.g. Batting Coach)"
            className="min-h-[40px] rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-500/60 focus:outline-none sm:min-h-0"
          />
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Staff name (optional)"
            className="min-h-[40px] rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-500/60 focus:outline-none sm:min-h-0"
          />
          <input
            type="text"
            value={newPhotoUrl}
            onChange={(e) => setNewPhotoUrl(e.target.value)}
            placeholder="Photo URL (optional)"
            className="min-h-[40px] rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-500/60 focus:outline-none sm:min-h-0"
          />
          <button
            type="submit"
            disabled={saving || !newRole.trim()}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-black text-slate-950 transition hover:bg-emerald-400 disabled:opacity-40 sm:min-h-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Post
          </button>
        </div>
      </form>

      <PhotoUploadModal
        isOpen={Boolean(photoTarget)}
        target={photoTarget}
        onClose={() => setPhotoTarget(null)}
        onSaved={(newUrl) => {
          if (photoTarget?.teamCode) {
            const code = photoTarget.teamCode;
            const targetId = photoTarget.playerId;
            setDraftByTeam((prev) => {
              if (!(code in prev)) return prev;
              return {
                ...prev,
                [code]: prev[code].map((s) =>
                  s.id === targetId ? { ...s, photoUrl: newUrl } : s
                ),
              };
            });
          }
          onNotice?.({
            kind: "success",
            text: `Saved photo for ${photoTarget?.playerName ?? "support staff"} to Firestore.`,
          });
        }}
      />
    </div>
  );
}
