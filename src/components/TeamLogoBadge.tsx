"use client";

import React, { useState } from "react";

interface TeamLogoBadgeProps {
  code: string;
  name?: string;
  logoUrl?: string | null;
  primaryColor?: string;
  secondaryColor?: string;
  size?: "xs" | "sm" | "md" | "lg";
}

const SIZE_CLASSES: Record<"xs" | "sm" | "md" | "lg", string> = {
  xs: "h-6 w-8 text-[9px] rounded",
  sm: "h-7 w-10 text-[10px] rounded-md",
  md: "h-10 w-11 text-xs rounded-xl",
  lg: "h-14 w-14 text-sm rounded-2xl",
};

export function TeamLogoBadge({
  code,
  name,
  logoUrl,
  primaryColor = "#334155",
  secondaryColor = "#1E293B",
  size = "sm",
}: TeamLogoBadgeProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const trimmedUrl = logoUrl?.trim() ?? "";
  const showImage = Boolean(trimmedUrl) && failedUrl !== trimmedUrl;

  return (
    <div
      className={`${SIZE_CLASSES[size]} relative flex shrink-0 items-center justify-center overflow-hidden border border-white/15 font-black tracking-wider text-white shadow`}
      style={
        showImage
          ? {
              background: `linear-gradient(135deg, ${primaryColor}33, rgba(2,6,23,0.92))`,
              borderColor: `${primaryColor}66`,
            }
          : {
              background: `linear-gradient(135deg, ${primaryColor}, ${secondaryColor})`,
            }
      }
      title={name ?? code}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={trimmedUrl}
          alt={name ?? code}
          className="h-full w-full object-contain p-0.5"
          onError={() => setFailedUrl(trimmedUrl)}
        />
      ) : (
        <span>{code}</span>
      )}
    </div>
  );
}
