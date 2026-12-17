import { SquadPlayer } from "@/types/ipl";

/**
 * Currency and display formatting helpers.
 * All monetary amounts are stored as integer Lakhs (100 Lakhs = 1 Crore).
 */
export function formatRupeesFromLakh(lakhs: number): string {
  const safeLakhs = Number.isFinite(lakhs) ? Math.round(lakhs) : 0;
  const sign = safeLakhs < 0 ? "-" : "";
  const absLakhs = Math.abs(safeLakhs);

  if (absLakhs >= 100) {
    const crores = (absLakhs / 100).toFixed(2);
    return `${sign}₹${crores} Cr`;
  }

  return `${sign}₹${absLakhs} L`;
}

const SET_DESCRIPTIONS: Record<string, string> = {
  M1: "Marquee Batters",
  BA1: "Capped Batters",
  AL1: "Capped All-Rounders",
  WK1: "Capped Wicketkeepers",
  FA1: "Capped Fast Bowlers",
  SP1: "Capped Spinners",
  UBA1: "Uncapped Batters 1",
  UAL1: "Uncapped All-Rounders 1",
  UWK1: "Uncapped Wicketkeepers 1",
  UFA1: "Uncapped Fast Bowlers 1",
  USP1: "Uncapped Spinners 1",
  AL2: "Capped All-Rounders 2",
  FA2: "Capped Fast Bowlers 2",
  UBA2: "Uncapped Batters 2",
  UAL2: "Uncapped All-Rounders 2",
  UWK2: "Uncapped Wicketkeepers 2",
  UFA2: "Uncapped Fast Bowlers 2",
  USP2: "Uncapped Spinners 2",
  AL3: "Capped All-Rounders 3",
  FA3: "Capped Fast Bowlers 3",
  UBA3: "Uncapped Batters 3",
  UAL3: "Uncapped All-Rounders 3",
  UWK3: "Uncapped Wicketkeepers 3",
  UFA3: "Uncapped Fast Bowlers 3",
  USP3: "Uncapped Spinners 3",
  AL4: "Capped All-Rounders 4",
  FA4: "Capped Fast Bowlers 4",
  UBA4: "Uncapped Batters 4",
  UAL4: "Uncapped All-Rounders 4",
  UFA4: "Uncapped Fast Bowlers 4",
  FA5: "Capped Fast Bowlers 5",
  UBA5: "Uncapped Batters 5",
  UAL5: "Uncapped All-Rounders 5",
  UFA5: "Uncapped Fast Bowlers 5",
  UBA6: "Uncapped Batters 6",
  UAL6: "Uncapped All-Rounders 6",
  UFA6: "Uncapped Fast Bowlers 6",
  UAL7: "Uncapped All-Rounders 7",
  UAL8: "Uncapped All-Rounders 8",
  UAL9: "Uncapped All-Rounders 9",
  ACC: "Accelerated Auction",
  "LATE-ADD": "Late Additions",
  "LIVE-ADD": "Live Additions",
};

function inferSetTitle(setCode: string): string {
  const upper = setCode.trim().toUpperCase();
  if (SET_DESCRIPTIONS[upper]) return SET_DESCRIPTIONS[upper];
  const match = upper.match(/^([A-Z]+)(\d*)$/);
  if (!match) return upper;
  const [, prefix, num] = match;
  const suffix = num ? ` ${num}` : "";
  switch (prefix) {
    case "BA":
      return `Capped Batters${suffix}`;
    case "AL":
      return `Capped All-Rounders${suffix}`;
    case "WK":
      return `Capped Wicketkeepers${suffix}`;
    case "FA":
      return `Capped Fast Bowlers${suffix}`;
    case "SP":
      return `Capped Spinners${suffix}`;
    case "UBA":
      return `Uncapped Batters${suffix}`;
    case "UAL":
      return `Uncapped All-Rounders${suffix}`;
    case "UWK":
      return `Uncapped Wicketkeepers${suffix}`;
    case "UFA":
      return `Uncapped Fast Bowlers${suffix}`;
    case "USP":
      return `Uncapped Spinners${suffix}`;
    default:
      return upper;
  }
}

export function getSetDisplayLabel(setNo: number, setCode: string): string {
  const cleanCode = setCode.trim() || `SET-${setNo}`;
  return `Set ${setNo} • ${cleanCode} — ${inferSetTitle(cleanCode)}`;
}

/**
 * Resolves a squad player's monetary price (in Lakhs) across `priceLakh`,
 * `retainedPriceLakh`, `amountLakh`, and `bidLakh`.
 */
export function resolveSquadPlayerPriceLakh(
  player: Partial<SquadPlayer> | null | undefined
): number {
  if (!player) return 0;
  const candidates = [
    player.priceLakh,
    player.retainedPriceLakh,
    player.amountLakh,
    player.bidLakh,
  ];
  for (const val of candidates) {
    if (typeof val === "number" && Number.isFinite(val) && val > 0) {
      return Math.round(val);
    }
  }
  return 0;
}

/**
 * Resolves whether a squad player was acquired via trade and extracts
 * their source franchise label without mislabeling retained/auction players.
 */
export function getSquadPlayerTradeInfo(
  player: Partial<SquadPlayer> | null | undefined
): { isTraded: boolean; fromTeam: string; label: string } {
  if (!player) {
    return { isTraded: false, fromTeam: "", label: "" };
  }

  const explicitlyTraded =
    player.acquiredType === "TRADED" ||
    player.isTraded === true ||
    player.acquiredVia === "TRADE" ||
    player.acquiredVia === "TRADED" ||
    Boolean(player.tradedFromTeam?.trim());

  if (!explicitlyTraded) {
    return { isTraded: false, fromTeam: "", label: "" };
  }

  const rawNote = player.replacementNote?.trim() ?? "";
  const noteMatch = rawNote.match(/^Traded from\s+['"]?(.+?)['"]?$/i);
  const fromTeam =
    player.tradedFromTeam?.trim() || (noteMatch ? noteMatch[1].trim() : "");

  return {
    isTraded: true,
    fromTeam,
    label: fromTeam ? `Traded from '${fromTeam}'` : "Traded",
  };
}
