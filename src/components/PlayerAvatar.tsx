"use client";

import React, { useState } from "react";
import { Globe } from "lucide-react";
import { PlayerRole } from "@/types/ipl";

interface PlayerAvatarProps {
  name: string;
  imageUrl?: string | null;
  role?: PlayerRole | null;
  overseas?: boolean;
  size?: "sm" | "md" | "lg";
}

const SIZE_CLASSES: Record<"sm" | "md" | "lg", string> = {
  sm: "h-10 w-10 text-xs",
  md: "h-12 w-12 text-sm",
  lg: "h-16 w-16 text-lg",
};

const ROLE_SHORT: Record<PlayerRole, { label: string; badgeClass: string }> = {
  Batter: {
    label: "BAT",
    badgeClass: "bg-sky-500/20 text-sky-300 border-sky-500/40",
  },
  "All-Rounder": {
    label: "AR",
    badgeClass: "bg-amber-500/20 text-amber-300 border-amber-500/40",
  },
  Wicketkeeper: {
    label: "WK",
    badgeClass: "bg-purple-500/20 text-purple-300 border-purple-500/40",
  },
  "Fast Bowler": {
    label: "PACE",
    badgeClass: "bg-rose-500/20 text-rose-300 border-rose-500/40",
  },
  Spinner: {
    label: "SPIN",
    badgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
  },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function PlayerAvatar({
  name,
  imageUrl,
  role,
  overseas = false,
  size = "md",
}: PlayerAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const trimmedUrl = imageUrl?.trim() ?? "";
  const showImage = Boolean(trimmedUrl) && failedUrl !== trimmedUrl;
  const roleInfo = role ? ROLE_SHORT[role] : null;

  return (
    <div className="relative inline-flex shrink-0 items-center justify-center">
      <div
        className={`${SIZE_CLASSES[size]} relative flex items-center justify-center overflow-hidden rounded-full border border-slate-700 bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 font-bold tracking-wide text-slate-100 shadow-inner`}
      >
        {showImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={trimmedUrl}
            alt={name}
            className="h-full w-full object-cover"
            onError={() => setFailedUrl(trimmedUrl)}
          />
        ) : (
          <span>{getInitials(name)}</span>
        )}
      </div>

      {overseas && (
        <span
          title="Overseas Player"
          className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full border border-slate-950 bg-sky-500 text-slate-950 shadow"
        >
          <Globe className="h-2.5 w-2.5" />
        </span>
      )}

      {roleInfo && (
        <span
          className={`absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded border px-1 py-0 text-[9px] font-bold leading-tight tracking-wider uppercase backdrop-blur-sm ${roleInfo.badgeClass}`}
        >
          {roleInfo.label}
        </span>
      )}
    </div>
  );
}
