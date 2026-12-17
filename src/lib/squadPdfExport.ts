import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  formatRupeesFromLakh,
  getSquadPlayerTradeInfo,
  resolveSquadPlayerPriceLakh,
} from "@/lib/formatters";
import { sanitizeTeamLeadership } from "@/lib/auctionEngine";
import { LiveAuctionDoc, SquadPlayer, TeamDoc } from "@/types/ipl";

function formatFileTimestamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function hexToRgb(hex?: string): [number, number, number] {
  const clean = (hex || "#F59E0B").replace("#", "");
  if (clean.length !== 6) return [245, 158, 11];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((v) => Number.isNaN(v))) return [245, 158, 11];
  return [r, g, b];
}

/**
 * Loads an image URL or Data URL onto a square canvas and exports a clean
 * JPEG/PNG Data URL with a 3.5s timeout so jsPDF never hangs or throws on CORS/WebP.
 */
async function loadImageAsCanvasDataUrl(
  src?: string | null,
  options?: { size?: number; format?: "image/jpeg" | "image/png"; timeoutMs?: number }
): Promise<string | null> {
  const cleaned = src?.trim();
  if (!cleaned || typeof window === "undefined") return null;

  const size = options?.size ?? 80;
  const format = options?.format ?? "image/jpeg";
  const timeoutMs = options?.timeoutMs ?? 3500;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(val);
    };

    const timer = window.setTimeout(() => finish(null), timeoutMs);
    const img = new Image();

    if (!cleaned.startsWith("data:") && !cleaned.startsWith("/")) {
      img.crossOrigin = "anonymous";
    }

    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          finish(null);
          return;
        }

        if (format === "image/jpeg") {
          ctx.fillStyle = "#0F172A";
          ctx.fillRect(0, 0, size, size);
        } else {
          ctx.clearRect(0, 0, size, size);
        }

        const sw = img.naturalWidth || img.width || size;
        const sh = img.naturalHeight || img.height || size;
        const scale =
          format === "image/png"
            ? Math.min(size / sw, size / sh)
            : Math.max(size / sw, size / sh);
        const dw = sw * scale;
        const dh = sh * scale;
        const dx = (size - dw) / 2;
        const dy = (size - dh) / 2;
        ctx.drawImage(img, dx, dy, dw, dh);

        finish(canvas.toDataURL(format, 0.85));
      } catch {
        finish(null);
      }
    };

    img.onerror = () => finish(null);
    img.src = cleaned;
  });
}

function getStatusAcquisitionLabel(player: SquadPlayer): string {
  const parts: string[] = [];
  const tradeInfo = getSquadPlayerTradeInfo(player);
  const resolvedPrice = resolveSquadPlayerPriceLakh(player);

  if (player.status === "INJURED") {
    parts.push("Ruled Out (Injured)");
  } else if (player.status === "TRADED_OUT") {
    parts.push("Traded Out");
  }

  if (tradeInfo.isTraded) {
    parts.push(tradeInfo.label);
  } else if (player.acquiredType === "REPLACEMENT") {
    parts.push(
      player.replacedPlayerName
        ? `Replaced — In for ${player.replacedPlayerName}`
        : "Replaced"
    );
  } else if (player.acquiredType === "AUCTION" && resolvedPrice > 0) {
    parts.push(`Bought this season for ${formatRupeesFromLakh(resolvedPrice)}`);
  } else if (player.acquiredType === "RETAINED" || player.isRetained) {
    parts.push(
      resolvedPrice > 0
        ? `Retained (${formatRupeesFromLakh(resolvedPrice)})`
        : "Retained"
    );
  }

  if (player.availabilityTag && player.availabilityTag !== "AVAILABLE") {
    parts.push(player.availabilityTag.replace("_", " "));
  }

  return parts.join(" • ") || "Active";
}

function getPriceDisplay(player: SquadPlayer): string {
  const resolvedPrice = resolveSquadPlayerPriceLakh(player);
  if (resolvedPrice > 0) {
    return formatRupeesFromLakh(resolvedPrice);
  }
  if (player.acquiredType === "RETAINED" || player.isRetained) {
    return "Retained";
  }
  return "—";
}

async function preloadSquadImages(
  teams: TeamDoc[]
): Promise<{
  iplLogo: string | null;
  teamLogos: Map<string, string | null>;
  playerPhotos: Map<string, string | null>;
}> {
  const iplLogoPromise = loadImageAsCanvasDataUrl("/IPL-logo.png", {
    size: 120,
    format: "image/png",
    timeoutMs: 3500,
  });

  const teamLogoEntries = await Promise.all(
    teams.map(async (t) => {
      const dataUrl = await loadImageAsCanvasDataUrl(t.logoUrl, {
        size: 96,
        format: "image/png",
        timeoutMs: 3500,
      });
      return [t.code, dataUrl] as const;
    })
  );

  const uniquePhotoUrls = new Map<string, string>();
  for (const team of teams) {
    for (const sp of team.squad) {
      if (sp.imageUrl?.trim()) {
        uniquePhotoUrls.set(`${team.code}:${sp.id}`, sp.imageUrl.trim());
      }
    }
  }

  const photoPairs = await Promise.all(
    Array.from(uniquePhotoUrls.entries()).map(async ([key, url]) => {
      const dataUrl = await loadImageAsCanvasDataUrl(url, {
        size: 72,
        format: "image/jpeg",
        timeoutMs: 3500,
      });
      return [key, dataUrl] as const;
    })
  );

  return {
    iplLogo: await iplLogoPromise,
    teamLogos: new Map(teamLogoEntries),
    playerPhotos: new Map(photoPairs),
  };
}

function renderBroadcastHeader(
  doc: jsPDF,
  title: string,
  subtitle: string,
  iplLogo: string | null,
  auctionState?: LiveAuctionDoc | null
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(5, 8, 17);
  doc.rect(0, 0, pageWidth, 30, "F");

  doc.setFillColor(245, 158, 11);
  doc.rect(0, 29, pageWidth, 1.2, "F");

  if (iplLogo) {
    try {
      doc.addImage(iplLogo, "PNG", 12, 4, 21, 21);
    } catch {
      // Ignore logo draw failure
    }
  }

  const textX = iplLogo ? 37 : 14;
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(title, textX, 12.5);

  doc.setTextColor(203, 213, 225);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(subtitle, textX, 19);

  const phase =
    auctionState?.auctionPhase === "ACCELERATED"
      ? "Phase: ACCELERATED"
      : "Phase: NORMAL";
  const stage = `Stage: ${auctionState?.status ?? "LIVE SNAPSHOT"}`;
  const generated = `Generated: ${new Date().toLocaleString()}`;
  doc.setTextColor(251, 191, 36);
  doc.setFontSize(8);
  doc.text(`${phase}  •  ${stage}  •  ${generated}`, textX, 25);

  return 36;
}

function renderTeamSquadSection(
  doc: jsPDF,
  team: TeamDoc,
  startY: number,
  teamLogo: string | null,
  playerPhotos: Map<string, string | null>
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  let y = startY;

  if (y > pageHeight - 52) {
    doc.addPage();
    y = 14;
  }

  const [r, g, b] = hexToRgb(team.primaryColor);

  // Team Header Banner
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(14, y, pageWidth - 28, 15, 2, 2, "F");
  doc.setFillColor(r, g, b);
  doc.rect(14, y, 3, 15, "F");

  let headerTextX = 20;
  if (teamLogo) {
    try {
      doc.addImage(teamLogo, "PNG", 19, y + 2, 11, 11);
      headerTextX = 33;
    } catch {
      // fallback without logo
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(`${team.name} (${team.shortName})`, headerTextX, y + 6.5);

  const activeCount = team.squad.filter((p) => p.status === "ACTIVE").length;
  const activeOS = team.squad.filter(
    (p) => p.status === "ACTIVE" && p.overseas
  ).length;
  const committedSpendLakh = team.squad
    .filter((p) => p.status === "ACTIVE")
    .reduce((sum, p) => sum + resolveSquadPlayerPriceLakh(p), 0);
  doc.setTextColor(148, 163, 184);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(
    `Purse Left: ${formatRupeesFromLakh(team.purseRemainingLakh)}   •   Active Squad: ${activeCount}/25 (${team.slotsRemaining} open)   •   Overseas: ${activeOS}/8${
      committedSpendLakh > 0
        ? `   •   Listed Spend: ${formatRupeesFromLakh(committedSpendLakh)}`
        : ""
    }`,
    headerTextX,
    y + 12
  );

  y += 18;

  if (team.squad.length === 0) {
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(9);
    doc.text("No players in squad yet.", 16, y + 4);
    return y + 12;
  }

  const leadership = sanitizeTeamLeadership(
    team.squad,
    team.captainId,
    team.viceCaptainId
  );

  const rows = team.squad.map((sp) => {
    const roleTag =
      leadership.captainId === sp.id
        ? " (C)"
        : leadership.viceCaptainId === sp.id
          ? " (VC)"
          : "";
    const tradeInfo = getSquadPlayerTradeInfo(sp);
    const nameCell = `${sp.name}${roleTag}${sp.overseas ? " (OS)" : ""}${
      tradeInfo.isTraded ? `\n${tradeInfo.label}` : ""
    }`;
    return [
      "",
      nameCell,
      `${sp.role}\n${sp.country}`,
      getStatusAcquisitionLabel(sp),
      getPriceDisplay(sp),
    ];
  });

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [["Photo", "Player Name", "Role", "Status / Acquisition", "Price"]],
    body: rows,
    theme: "grid",
    styles: {
      fontSize: 8.5,
      cellPadding: 2.2,
      valign: "middle",
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [248, 250, 252],
      fontStyle: "bold",
      fontSize: 8.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 14, minCellHeight: 12, halign: "center" },
      1: { cellWidth: 42, fontStyle: "bold" },
      2: { cellWidth: 32 },
      3: { cellWidth: "auto" },
      4: { cellWidth: 26, halign: "right", fontStyle: "bold" },
    },
    didDrawCell: (data) => {
      if (data.section === "body" && data.column.index === 0) {
        const player = team.squad[data.row.index];
        if (!player) return;

        const photoDataUrl = playerPhotos.get(`${team.code}:${player.id}`);
        const cellX = data.cell.x;
        const cellY = data.cell.y;
        const imgSize = 9.5;
        const imgX = cellX + (data.cell.width - imgSize) / 2;
        const imgY = cellY + (data.cell.height - imgSize) / 2;

        if (photoDataUrl) {
          try {
            doc.addImage(photoDataUrl, "JPEG", imgX, imgY, imgSize, imgSize);
            return;
          } catch {
            // Fall through to initials badge
          }
        }

        const cx = cellX + data.cell.width / 2;
        const cy = cellY + data.cell.height / 2;
        doc.setFillColor(r, g, b);
        doc.circle(cx, cy, 4.3, "F");
        doc.setTextColor(255, 255, 255);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(6.5);
        doc.text(getInitials(player.name), cx, cy + 1.1, { align: "center" });
      }
    },
  });

  const finalY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY ?? y + 20;
  return finalY + 8;
}

/**
 * Generates and downloads a live PDF snapshot of all 10 IPL 2027 franchises
 * with player pictures, purses, slots, and acquisition statuses.
 */
export async function exportAllTeamsSquadsPdf(
  teams: TeamDoc[],
  auctionState?: LiveAuctionDoc | null
): Promise<void> {
  if (teams.length === 0) {
    throw new Error("No franchise squads available to export yet.");
  }

  const ordered = [...teams].sort(
    (a, b) => b.purseRemainingLakh - a.purseRemainingLakh
  );

  const { iplLogo, teamLogos, playerPhotos } = await preloadSquadImages(ordered);
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  let y = renderBroadcastHeader(
    doc,
    "IPL 2027 LIVE AUCTION & SEASON HUB",
    "Official All-10 Franchises Live Squad Report",
    iplLogo,
    auctionState
  );

  // 10-Team Purse & Squad Summary Table
  const summaryRows = ordered.map((t, idx) => {
    const active = t.squad.filter((p) => p.status === "ACTIVE").length;
    const os = t.squad.filter((p) => p.status === "ACTIVE" && p.overseas).length;
    return [
      String(idx + 1),
      `${t.name} (${t.shortName})`,
      formatRupeesFromLakh(t.purseRemainingLakh),
      `${active}/25`,
      String(t.slotsRemaining),
      `${os}/8`,
      String(t.overseasSlotsRemaining),
    ];
  });

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [
      [
        "#",
        "Franchise",
        "Purse Left",
        "Squad",
        "Open Slots",
        "Overseas",
        "OS Open",
      ],
    ],
    body: summaryRows,
    theme: "striped",
    styles: { fontSize: 8.5, cellPadding: 2.2 },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [251, 191, 36],
      fontStyle: "bold",
    },
    columnStyles: {
      0: { cellWidth: 9, halign: "center" },
      2: { halign: "right", fontStyle: "bold" },
      3: { halign: "center" },
      4: { halign: "center" },
      5: { halign: "center" },
      6: { halign: "center" },
    },
  });

  y =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY ?? y + 40) + 10;

  for (let i = 0; i < ordered.length; i++) {
    const team = ordered[i];
    if (i > 0) {
      doc.addPage();
      y = 14;
    }
    y = renderTeamSquadSection(
      doc,
      team,
      y,
      teamLogos.get(team.code) ?? null,
      playerPhotos
    );
  }

  doc.save(`IPL-2027-All-Teams-Squads-${formatFileTimestamp()}.pdf`);
}

/**
 * Generates and downloads a live PDF report for a single IPL 2027 franchise
 * including player pictures and acquisition details.
 */
export async function exportSingleTeamSquadPdf(
  team: TeamDoc,
  auctionState?: LiveAuctionDoc | null
): Promise<void> {
  const { iplLogo, teamLogos, playerPhotos } = await preloadSquadImages([team]);
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  const y = renderBroadcastHeader(
    doc,
    `${team.name} — Live Squad Report`,
    `IPL 2027 Live Auction & Season Hub (${team.shortName})`,
    iplLogo,
    auctionState
  );

  renderTeamSquadSection(
    doc,
    team,
    y,
    teamLogos.get(team.code) ?? null,
    playerPhotos
  );

  doc.save(`IPL-2027-${team.code}-Squad-${formatFileTimestamp()}.pdf`);
}
