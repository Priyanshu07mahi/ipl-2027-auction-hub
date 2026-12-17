import {
  collection,
  deleteDoc,
  doc,
  Firestore,
  runTransaction,
} from "firebase/firestore";
import {
  AcquiredType,
  AuctionPlayer,
  NewsItem,
  PlayerRole,
  RosterTransaction,
  SquadPlayer,
  TeamDoc,
  TradeBannerDoc,
  TradedPlayerSnapshot,
} from "@/types/ipl";
import { formatRupeesFromLakh } from "@/lib/formatters";
import { sanitizeTeamLeadership } from "@/lib/auctionEngine";

const MAX_ACTIVE_SQUAD = 25;
const MAX_ACTIVE_OVERSEAS = 8;
export const TRADE_BANNER_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function isTradeBannerActive(
  banner: TradeBannerDoc | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!banner) return false;
  if (nowMs - banner.createdAt >= TRADE_BANNER_TTL_MS) return false;
  if (nowMs >= banner.expiresAt) return false;
  return true;
}

export async function deleteTradeBanner(db: Firestore): Promise<void> {
  await deleteDoc(doc(db, "trade_banner", "active"));
}

/**
 * Deletes a single trade or injury replacement log document from
 * `roster_transactions` cleanly without modifying team squads or purses.
 */
export async function deleteRosterTransactionLog(
  db: Firestore,
  transactionId: string
): Promise<void> {
  const cleanId = typeof transactionId === "string" ? transactionId.trim() : "";
  if (!cleanId) {
    throw new Error("Missing transaction log ID.");
  }
  await deleteDoc(doc(db, "roster_transactions", cleanId));
}

export interface TradeParams {
  teamACode: string;
  teamBCode: string;
  teamAPlayerIds: string[];
  teamBPlayerIds: string[];
  /** Optional custom price (in Lakhs) each outgoing player receives in their new team */
  playerNewPricesLakh?: Record<string, number>;
  /** Positive = Team A pays cash to Team B; Negative = Team B pays cash to Team A */
  cashFromAToBLakh: number;
}

export interface TeamTradeProjection {
  code: string;
  currentPurseLakh: number;
  newPurseLakh: number;
  purseDeltaLakh: number;
  currentActiveCount: number;
  newActiveCount: number;
  newSlotsRemaining: number;
  currentActiveOverseas: number;
  newActiveOverseas: number;
  newOverseasSlotsRemaining: number;
}

export interface TradePreviewResult {
  valid: boolean;
  errors: string[];
  isOneSidedCashDeal: boolean;
  teamA: TeamTradeProjection;
  teamB: TeamTradeProjection;
  outgoingA: SquadPlayer[];
  outgoingB: SquadPlayer[];
  resolvedNewPricesLakh: Record<string, number>;
}

function resolvePlayerNewPrice(
  player: SquadPlayer,
  playerNewPricesLakh?: Record<string, number>
): number {
  const custom = playerNewPricesLakh?.[player.id];
  if (typeof custom === "number" && Number.isFinite(custom)) {
    return Math.max(0, Math.round(custom));
  }
  return Math.max(0, Math.round(player.priceLakh || 0));
}

export function previewTrade(
  teamA: TeamDoc,
  teamB: TeamDoc,
  teamAPlayerIds: string[],
  teamBPlayerIds: string[],
  cashFromAToBLakh: number,
  playerNewPricesLakh?: Record<string, number>
): TradePreviewResult {
  const errors: string[] = [];
  const cleanCash = Math.round(Number(cashFromAToBLakh) || 0);

  if (teamA.code === teamB.code) {
    errors.push("Select two different franchises to execute a trade.");
  }

  const outASet = new Set(teamAPlayerIds);
  const outBSet = new Set(teamBPlayerIds);

  const outgoingA = teamA.squad.filter((p) => outASet.has(p.id));
  const outgoingB = teamB.squad.filter((p) => outBSet.has(p.id));

  if (outgoingA.length !== outASet.size) {
    errors.push(`One or more selected players were not found in ${teamA.code}.`);
  }
  if (outgoingB.length !== outBSet.size) {
    errors.push(`One or more selected players were not found in ${teamB.code}.`);
  }

  if (outgoingA.length + outgoingB.length === 0) {
    errors.push("Select at least one player to trade.");
  }

  const inactiveA = outgoingA.filter((p) => p.status !== "ACTIVE");
  if (inactiveA.length > 0) {
    errors.push(
      `${inactiveA.map((p) => p.name).join(", ")} in ${teamA.code} is not ACTIVE.`
    );
  }
  const inactiveB = outgoingB.filter((p) => p.status !== "ACTIVE");
  if (inactiveB.length > 0) {
    errors.push(
      `${inactiveB.map((p) => p.name).join(", ")} in ${teamB.code} is not ACTIVE.`
    );
  }

  const resolvedNewPricesLakh: Record<string, number> = {};
  for (const p of [...outgoingA, ...outgoingB]) {
    resolvedNewPricesLakh[p.id] = resolvePlayerNewPrice(p, playerNewPricesLakh);
  }

  const isOneSidedCashDeal =
    (outgoingA.length === 0 && outgoingB.length > 0) ||
    (outgoingB.length === 0 && outgoingA.length > 0);

  if (isOneSidedCashDeal && cleanCash === 0) {
    errors.push(
      "One-sided all-cash trade requires a non-zero cash transfer amount."
    );
  }
  if (outgoingA.length > 0 && outgoingB.length === 0 && cleanCash >= 0) {
    errors.push(
      `${teamB.shortName} is receiving player(s) with 0 outgoing players — enter a negative cash adjustment so ${teamB.shortName} pays cash to ${teamA.shortName}.`
    );
  }
  if (outgoingB.length > 0 && outgoingA.length === 0 && cleanCash <= 0) {
    errors.push(
      `${teamA.shortName} is receiving player(s) with 0 outgoing players — enter a positive cash amount so ${teamA.shortName} pays cash to ${teamB.shortName}.`
    );
  }

  const sumOldA = outgoingA.reduce((s, p) => s + (p.priceLakh || 0), 0);
  const sumOldB = outgoingB.reduce((s, p) => s + (p.priceLakh || 0), 0);

  const activeA = teamA.squad.filter((p) => p.status === "ACTIVE");
  const activeB = teamB.squad.filter((p) => p.status === "ACTIVE");
  const activeOSA = activeA.filter((p) => p.overseas).length;
  const activeOSB = activeB.filter((p) => p.overseas).length;

  const outAOS = outgoingA.filter((p) => p.overseas).length;
  const outBOS = outgoingB.filter((p) => p.overseas).length;

  // In a pure all-cash trade (one side sends 0 players), cashFromAToBLakh is the direct purse delta:
  // Team A pays cashFromAToBLakh (-cleanCash) and Team B receives (+cleanCash).
  // In a two-sided swap, existing auction cap values balance plus any cash adjustment.
  const purseDeltaA = isOneSidedCashDeal
    ? -cleanCash
    : sumOldA - sumOldB - cleanCash;
  const purseDeltaB = isOneSidedCashDeal
    ? cleanCash
    : sumOldB - sumOldA + cleanCash;

  const newPurseA = teamA.purseRemainingLakh + purseDeltaA;
  const newPurseB = teamB.purseRemainingLakh + purseDeltaB;

  const newActiveCountA = activeA.length - outgoingA.length + outgoingB.length;
  const newActiveCountB = activeB.length - outgoingB.length + outgoingA.length;

  const newSlotsA =
    teamA.slotsRemaining + outgoingA.length - outgoingB.length;
  const newSlotsB =
    teamB.slotsRemaining + outgoingB.length - outgoingA.length;

  const newActiveOSA = activeOSA - outAOS + outBOS;
  const newActiveOSB = activeOSB - outBOS + outAOS;

  const newOSSlotsA = teamA.overseasSlotsRemaining + outAOS - outBOS;
  const newOSSlotsB = teamB.overseasSlotsRemaining + outBOS - outAOS;

  if (newPurseA < 0) {
    errors.push(
      `${teamA.code} purse would drop below ₹0 (${formatRupeesFromLakh(newPurseA)}).`
    );
  }
  if (newPurseB < 0) {
    errors.push(
      `${teamB.code} purse would drop below ₹0 (${formatRupeesFromLakh(newPurseB)}).`
    );
  }
  if (newActiveCountA > MAX_ACTIVE_SQUAD || newSlotsA < 0) {
    errors.push(
      `${teamA.code} would exceed squad cap (${newActiveCountA}/${MAX_ACTIVE_SQUAD} active, ${newSlotsA} slots).`
    );
  }
  if (newActiveCountB > MAX_ACTIVE_SQUAD || newSlotsB < 0) {
    errors.push(
      `${teamB.code} would exceed squad cap (${newActiveCountB}/${MAX_ACTIVE_SQUAD} active, ${newSlotsB} slots).`
    );
  }
  if (newActiveOSA > MAX_ACTIVE_OVERSEAS || newOSSlotsA < 0) {
    errors.push(
      `${teamA.code} would exceed overseas limit (${newActiveOSA}/${MAX_ACTIVE_OVERSEAS} OS, ${newOSSlotsA} OS slots).`
    );
  }
  if (newActiveOSB > MAX_ACTIVE_OVERSEAS || newOSSlotsB < 0) {
    errors.push(
      `${teamB.code} would exceed overseas limit (${newActiveOSB}/${MAX_ACTIVE_OVERSEAS} OS, ${newOSSlotsB} OS slots).`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    isOneSidedCashDeal,
    outgoingA,
    outgoingB,
    resolvedNewPricesLakh,
    teamA: {
      code: teamA.code,
      currentPurseLakh: teamA.purseRemainingLakh,
      newPurseLakh: newPurseA,
      purseDeltaLakh: purseDeltaA,
      currentActiveCount: activeA.length,
      newActiveCount: newActiveCountA,
      newSlotsRemaining: newSlotsA,
      currentActiveOverseas: activeOSA,
      newActiveOverseas: newActiveOSA,
      newOverseasSlotsRemaining: newOSSlotsA,
    },
    teamB: {
      code: teamB.code,
      currentPurseLakh: teamB.purseRemainingLakh,
      newPurseLakh: newPurseB,
      purseDeltaLakh: purseDeltaB,
      currentActiveCount: activeB.length,
      newActiveCount: newActiveCountB,
      newSlotsRemaining: newSlotsB,
      currentActiveOverseas: activeOSB,
      newActiveOverseas: newActiveOSB,
      newOverseasSlotsRemaining: newOSSlotsB,
    },
  };
}

export async function validateAndExecuteTrade(
  db: Firestore,
  params: TradeParams
): Promise<RosterTransaction> {
  const cleanCash = Math.round(Number(params.cashFromAToBLakh) || 0);

  return runTransaction(db, async (tx) => {
    const teamARef = doc(db, "teams", params.teamACode);
    const teamBRef = doc(db, "teams", params.teamBCode);

    const [teamASnap, teamBSnap] = await Promise.all([
      tx.get(teamARef),
      tx.get(teamBRef),
    ]);

    if (!teamASnap.exists()) {
      throw new Error(`Franchise ${params.teamACode} not found.`);
    }
    if (!teamBSnap.exists()) {
      throw new Error(`Franchise ${params.teamBCode} not found.`);
    }

    const teamA = teamASnap.data() as TeamDoc;
    const teamB = teamBSnap.data() as TeamDoc;

    const preview = previewTrade(
      teamA,
      teamB,
      params.teamAPlayerIds,
      params.teamBPlayerIds,
      cleanCash,
      params.playerNewPricesLakh
    );

    if (!preview.valid) {
      throw new Error(preview.errors[0] ?? "Invalid trade parameters.");
    }

    const outASet = new Set(params.teamAPlayerIds);
    const outBSet = new Set(params.teamBPlayerIds);

    const movedToB: SquadPlayer[] = preview.outgoingA.map((p) => ({
      ...p,
      priceLakh: preview.resolvedNewPricesLakh[p.id] ?? p.priceLakh,
      acquiredType: "TRADED",
      isTraded: true,
      status: "ACTIVE",
      tradedFromTeam: teamA.shortName,
      replacementNote: `Traded from ${teamA.shortName}`,
    }));

    const movedToA: SquadPlayer[] = preview.outgoingB.map((p) => ({
      ...p,
      priceLakh: preview.resolvedNewPricesLakh[p.id] ?? p.priceLakh,
      acquiredType: "TRADED",
      isTraded: true,
      status: "ACTIVE",
      tradedFromTeam: teamB.shortName,
      replacementNote: `Traded from ${teamB.shortName}`,
    }));

    const tradeSnapshots: TradedPlayerSnapshot[] = [
      ...preview.outgoingA.map((p) => ({
        id: p.id,
        name: p.name,
        originalTeam: teamA.code,
        targetTeam: teamB.code,
        previousAcquiredType: p.acquiredType,
        previousPriceLakh: p.priceLakh || 0,
        newPriceLakh: preview.resolvedNewPricesLakh[p.id] ?? p.priceLakh ?? 0,
        ...(p.replacementNote ? { previousReplacementNote: p.replacementNote } : {}),
        ...(p.replacedPlayerName
          ? { previousReplacedPlayerName: p.replacedPlayerName }
          : {}),
        ...(p.tradedFromTeam ? { previousTradedFromTeam: p.tradedFromTeam } : {}),
        priceLakh: p.priceLakh || 0,
        overseas: Boolean(p.overseas),
      })),
      ...preview.outgoingB.map((p) => ({
        id: p.id,
        name: p.name,
        originalTeam: teamB.code,
        targetTeam: teamA.code,
        previousAcquiredType: p.acquiredType,
        previousPriceLakh: p.priceLakh || 0,
        newPriceLakh: preview.resolvedNewPricesLakh[p.id] ?? p.priceLakh ?? 0,
        ...(p.replacementNote ? { previousReplacementNote: p.replacementNote } : {}),
        ...(p.replacedPlayerName
          ? { previousReplacedPlayerName: p.replacedPlayerName }
          : {}),
        ...(p.tradedFromTeam ? { previousTradedFromTeam: p.tradedFromTeam } : {}),
        priceLakh: p.priceLakh || 0,
        overseas: Boolean(p.overseas),
      })),
    ];

    const nextSquadA = [
      ...teamA.squad.filter((p) => !outASet.has(p.id)),
      ...movedToA,
    ];
    const nextSquadB = [
      ...teamB.squad.filter((p) => !outBSet.has(p.id)),
      ...movedToB,
    ];

    const leadA = sanitizeTeamLeadership(
      nextSquadA,
      teamA.captainId,
      teamA.viceCaptainId
    );
    const leadB = sanitizeTeamLeadership(
      nextSquadB,
      teamB.captainId,
      teamB.viceCaptainId
    );

    tx.update(teamARef, {
      squad: nextSquadA,
      purseRemainingLakh: preview.teamA.newPurseLakh,
      slotsRemaining: preview.teamA.newSlotsRemaining,
      overseasSlotsRemaining: preview.teamA.newOverseasSlotsRemaining,
      captainId: leadA.captainId,
      captainName: leadA.captainName,
      viceCaptainId: leadA.viceCaptainId,
      viceCaptainName: leadA.viceCaptainName,
    });

    tx.update(teamBRef, {
      squad: nextSquadB,
      purseRemainingLakh: preview.teamB.newPurseLakh,
      slotsRemaining: preview.teamB.newSlotsRemaining,
      overseasSlotsRemaining: preview.teamB.newOverseasSlotsRemaining,
      captainId: leadB.captainId,
      captainName: leadB.captainName,
      viceCaptainId: leadB.viceCaptainId,
      viceCaptainName: leadB.viceCaptainName,
    });

    const aDescriptions = movedToB.map(
      (p) =>
        `${p.name} traded from ${teamA.shortName} to ${teamB.shortName} for ${formatRupeesFromLakh(p.priceLakh)}`
    );
    const bDescriptions = movedToA.map(
      (p) =>
        `${p.name} traded from ${teamB.shortName} to ${teamA.shortName} for ${formatRupeesFromLakh(p.priceLakh)}`
    );
    const moveClauses = [...aDescriptions, ...bDescriptions];
    const cashClause =
      cleanCash > 0
        ? `${teamA.shortName} pays ${formatRupeesFromLakh(cleanCash)} cash to ${teamB.shortName}`
        : cleanCash < 0
          ? `${teamB.shortName} pays ${formatRupeesFromLakh(Math.abs(cleanCash))} cash to ${teamA.shortName}`
          : "";

    const detailedSummary = [
      moveClauses.join(" and "),
      cashClause ? `(${preview.isOneSidedCashDeal ? "All-Cash Deal: " : ""}${cashClause})` : "",
    ]
      .filter(Boolean)
      .join(" ");

    const now = Date.now();
    const txRef = doc(collection(db, "roster_transactions"));
    const record: RosterTransaction = {
      id: txRef.id,
      type: "TRADE",
      summary: `OFFICIAL TRADE: ${detailedSummary}`,
      fromTeam: teamA.code,
      toTeam: teamB.code,
      playersInvolved: [
        ...preview.outgoingA.map((p) => p.name),
        ...preview.outgoingB.map((p) => p.name),
      ],
      cashDeltaLakh: cleanCash,
      purseDeltaA: preview.teamA.purseDeltaLakh,
      purseDeltaB: preview.teamB.purseDeltaLakh,
      tradePlayers: tradeSnapshots,
      revoked: false,
      createdAt: now,
    };
    tx.set(txRef, record);

    const newsRef = doc(db, "news_feed", `trade-${txRef.id}`);
    const newsItem: NewsItem = {
      id: newsRef.id,
      category: "TRADE_ALERT",
      title: preview.isOneSidedCashDeal
        ? `All-Cash Trade Alert: ${record.playersInvolved.join(", ")} (${teamA.shortName} ↔ ${teamB.shortName})`
        : `Trade Alert: ${teamA.shortName} ↔ ${teamB.shortName} (${record.playersInvolved.join(", ")})`,
      body: detailedSummary,
      createdAt: now,
      sourceRefId: txRef.id,
      isManual: false,
    };
    tx.set(newsRef, newsItem);

    const bannerRef = doc(db, "trade_banner", "active");
    const bannerDoc: TradeBannerDoc = {
      id: "active",
      transactionId: txRef.id,
      headline: preview.isOneSidedCashDeal
        ? `ALL-CASH TRADE: ${record.playersInvolved.join(", ")}`
        : `OFFICIAL TRADE: ${teamA.shortName} ⇄ ${teamB.shortName}`,
      summary: detailedSummary,
      isOneSidedCashDeal: preview.isOneSidedCashDeal,
      cashFromAToBLakh: cleanCash,
      sideA: {
        teamCode: teamA.code,
        teamName: teamA.name,
        teamShortName: teamA.shortName,
        teamLogoUrl: teamA.logoUrl ?? null,
        primaryColor: teamA.primaryColor,
        secondaryColor: teamA.secondaryColor,
        players: movedToB.map((p) => ({
          id: p.id,
          name: p.name,
          role: p.role,
          country: p.country,
          overseas: Boolean(p.overseas),
          imageUrl: p.imageUrl ?? "",
          priceLakh: p.priceLakh || 0,
          fromTeamCode: teamA.code,
          fromTeamShortName: teamA.shortName,
          toTeamCode: teamB.code,
          toTeamShortName: teamB.shortName,
        })),
      },
      sideB: {
        teamCode: teamB.code,
        teamName: teamB.name,
        teamShortName: teamB.shortName,
        teamLogoUrl: teamB.logoUrl ?? null,
        primaryColor: teamB.primaryColor,
        secondaryColor: teamB.secondaryColor,
        players: movedToA.map((p) => ({
          id: p.id,
          name: p.name,
          role: p.role,
          country: p.country,
          overseas: Boolean(p.overseas),
          imageUrl: p.imageUrl ?? "",
          priceLakh: p.priceLakh || 0,
          fromTeamCode: teamB.code,
          fromTeamShortName: teamB.shortName,
          toTeamCode: teamA.code,
          toTeamShortName: teamA.shortName,
        })),
      },
      createdAt: now,
      expiresAt: now + TRADE_BANNER_TTL_MS,
    };
    tx.set(bannerRef, bannerDoc);

    return record;
  });
}

function restoreSquadPlayerFromSnapshot(
  current: SquadPlayer,
  snapshot?: TradedPlayerSnapshot
): SquadPlayer {
  const fallbackAcquiredType: AcquiredType =
    snapshot?.previousAcquiredType ??
    (current.priceLakh > 0 ? "AUCTION" : "RETAINED");

  const restoredPrice =
    typeof snapshot?.previousPriceLakh === "number"
      ? snapshot.previousPriceLakh
      : snapshot?.priceLakh ?? current.priceLakh;

  const next: SquadPlayer = {
    ...current,
    acquiredType: fallbackAcquiredType,
    priceLakh: restoredPrice,
    status: "ACTIVE",
  };

  if (snapshot?.previousReplacementNote) {
    next.replacementNote = snapshot.previousReplacementNote;
  } else {
    delete next.replacementNote;
  }

  if (snapshot?.previousReplacedPlayerName) {
    next.replacedPlayerName = snapshot.previousReplacedPlayerName;
  } else {
    delete next.replacedPlayerName;
  }

  if (snapshot?.previousTradedFromTeam) {
    next.tradedFromTeam = snapshot.previousTradedFromTeam;
  } else {
    delete next.tradedFromTeam;
  }

  if (fallbackAcquiredType === "TRADED") {
    next.isTraded = true;
  } else {
    delete next.isTraded;
  }

  return next;
}

export async function undoTradeTransaction(
  db: Firestore,
  transactionId: string
): Promise<RosterTransaction> {
  return runTransaction(db, async (tx) => {
    const txRef = doc(db, "roster_transactions", transactionId);
    const newsRef = doc(db, "news_feed", `trade-${transactionId}`);
    const bannerRef = doc(db, "trade_banner", "active");
    const [txSnap, newsSnap, bannerSnap] = await Promise.all([
      tx.get(txRef),
      tx.get(newsRef),
      tx.get(bannerRef),
    ]);

    if (!txSnap.exists()) {
      throw new Error("Trade transaction record was not found.");
    }

    const record = txSnap.data() as RosterTransaction;
    if (record.type !== "TRADE") {
      throw new Error("Only TRADE transactions can be undone here.");
    }
    if (record.revoked) {
      throw new Error("This trade has already been undone/revoked.");
    }
    if (!record.fromTeam || !record.toTeam) {
      throw new Error("Trade record is missing franchise identifiers.");
    }

    const teamARef = doc(db, "teams", record.fromTeam);
    const teamBRef = doc(db, "teams", record.toTeam);
    const [teamASnap, teamBSnap] = await Promise.all([
      tx.get(teamARef),
      tx.get(teamBRef),
    ]);

    if (!teamASnap.exists() || !teamBSnap.exists()) {
      throw new Error("One or both franchises in this trade were not found.");
    }

    const teamA = teamASnap.data() as TeamDoc;
    const teamB = teamBSnap.data() as TeamDoc;

    const snapshots = Array.isArray(record.tradePlayers)
      ? record.tradePlayers
      : [];

    let returningToA: SquadPlayer[] = [];
    let returningToB: SquadPlayer[] = [];
    const removeFromBIds = new Set<string>();
    const removeFromAIds = new Set<string>();

    if (snapshots.length > 0) {
      for (const snap of snapshots) {
        if (snap.originalTeam === teamA.code) {
          const found = teamB.squad.find((p) => p.id === snap.id);
          if (!found || found.status !== "ACTIVE") {
            throw new Error(
              `Cannot undo trade: ${snap.name} is no longer ACTIVE in ${teamB.shortName}.`
            );
          }
          removeFromBIds.add(found.id);
          returningToA.push(restoreSquadPlayerFromSnapshot(found, snap));
        } else if (snap.originalTeam === teamB.code) {
          const found = teamA.squad.find((p) => p.id === snap.id);
          if (!found || found.status !== "ACTIVE") {
            throw new Error(
              `Cannot undo trade: ${snap.name} is no longer ACTIVE in ${teamA.shortName}.`
            );
          }
          removeFromAIds.add(found.id);
          returningToB.push(restoreSquadPlayerFromSnapshot(found, snap));
        }
      }
    } else {
      const involvedSet = new Set(record.playersInvolved ?? []);
      returningToA = teamB.squad
        .filter(
          (p) =>
            involvedSet.has(p.name) &&
            p.acquiredType === "TRADED" &&
            p.status === "ACTIVE"
        )
        .map((p) => {
          removeFromBIds.add(p.id);
          return restoreSquadPlayerFromSnapshot(p);
        });
      returningToB = teamA.squad
        .filter(
          (p) =>
            involvedSet.has(p.name) &&
            p.acquiredType === "TRADED" &&
            p.status === "ACTIVE"
        )
        .map((p) => {
          removeFromAIds.add(p.id);
          return restoreSquadPlayerFromSnapshot(p);
        });
    }

    const cashDelta = Math.round(Number(record.cashDeltaLakh) || 0);
    const sumReturningToAOld = returningToA.reduce(
      (sum, p) => sum + (p.priceLakh || 0),
      0
    );
    const sumReturningToBOld = returningToB.reduce(
      (sum, p) => sum + (p.priceLakh || 0),
      0
    );

    const outAOS = returningToA.filter((p) => p.overseas).length;
    const outBOS = returningToB.filter((p) => p.overseas).length;

    const revertedPurseA =
      typeof record.purseDeltaA === "number"
        ? teamA.purseRemainingLakh - record.purseDeltaA
        : teamA.purseRemainingLakh - sumReturningToAOld + sumReturningToBOld + cashDelta;
    const revertedPurseB =
      typeof record.purseDeltaB === "number"
        ? teamB.purseRemainingLakh - record.purseDeltaB
        : teamB.purseRemainingLakh - sumReturningToBOld + sumReturningToAOld - cashDelta;

    const revertedSlotsA =
      teamA.slotsRemaining - returningToA.length + returningToB.length;
    const revertedSlotsB =
      teamB.slotsRemaining - returningToB.length + returningToA.length;

    const revertedOSSlotsA = teamA.overseasSlotsRemaining - outAOS + outBOS;
    const revertedOSSlotsB = teamB.overseasSlotsRemaining - outBOS + outAOS;

    const nextSquadA = [
      ...teamA.squad.filter((p) => !removeFromAIds.has(p.id)),
      ...returningToA,
    ];
    const nextSquadB = [
      ...teamB.squad.filter((p) => !removeFromBIds.has(p.id)),
      ...returningToB,
    ];

    const activeCountA = nextSquadA.filter((p) => p.status === "ACTIVE").length;
    const activeCountB = nextSquadB.filter((p) => p.status === "ACTIVE").length;
    const activeOSA = nextSquadA.filter(
      (p) => p.status === "ACTIVE" && p.overseas
    ).length;
    const activeOSB = nextSquadB.filter(
      (p) => p.status === "ACTIVE" && p.overseas
    ).length;

    if (revertedPurseA < 0 || revertedPurseB < 0) {
      throw new Error(
        "Cannot undo trade: reversing cash/player values would drop a franchise purse below ₹0."
      );
    }
    if (
      activeCountA > MAX_ACTIVE_SQUAD ||
      revertedSlotsA < 0 ||
      activeCountB > MAX_ACTIVE_SQUAD ||
      revertedSlotsB < 0
    ) {
      throw new Error(
        "Cannot undo trade: reverting players would exceed a franchise's 25-player limit."
      );
    }
    if (
      activeOSA > MAX_ACTIVE_OVERSEAS ||
      revertedOSSlotsA < 0 ||
      activeOSB > MAX_ACTIVE_OVERSEAS ||
      revertedOSSlotsB < 0
    ) {
      throw new Error(
        "Cannot undo trade: reverting players would exceed a franchise's 8 overseas limit."
      );
    }

    const leadUndoA = sanitizeTeamLeadership(
      nextSquadA,
      teamA.captainId,
      teamA.viceCaptainId
    );
    const leadUndoB = sanitizeTeamLeadership(
      nextSquadB,
      teamB.captainId,
      teamB.viceCaptainId
    );

    const revokedAt = Date.now();
    tx.update(teamARef, {
      squad: nextSquadA,
      purseRemainingLakh: revertedPurseA,
      slotsRemaining: revertedSlotsA,
      overseasSlotsRemaining: revertedOSSlotsA,
      captainId: leadUndoA.captainId,
      captainName: leadUndoA.captainName,
      viceCaptainId: leadUndoA.viceCaptainId,
      viceCaptainName: leadUndoA.viceCaptainName,
    });
    tx.update(teamBRef, {
      squad: nextSquadB,
      purseRemainingLakh: revertedPurseB,
      slotsRemaining: revertedSlotsB,
      overseasSlotsRemaining: revertedOSSlotsB,
      captainId: leadUndoB.captainId,
      captainName: leadUndoB.captainName,
      viceCaptainId: leadUndoB.viceCaptainId,
      viceCaptainName: leadUndoB.viceCaptainName,
    });
    tx.update(txRef, {
      revoked: true,
      revokedAt,
    });
    if (newsSnap.exists()) {
      tx.delete(newsRef);
    }
    if (
      bannerSnap.exists() &&
      (bannerSnap.data() as TradeBannerDoc).transactionId === transactionId
    ) {
      tx.delete(bannerRef);
    }

    return {
      ...record,
      revoked: true,
      revokedAt,
    };
  });
}

export interface InjuryReplacementParams {
  teamCode: string;
  injuredPlayerId: string;
  replacementSource: "UNSOLD_POOL" | "CUSTOM";
  unsoldPlayerId?: string;
  customPlayer?: {
    name: string;
    country: string;
    role: PlayerRole;
    overseas: boolean;
    feeLakh: number;
    imageUrl?: string;
  };
  agreedFeeLakh: number;
}

export interface InjuryReplacementPreview {
  valid: boolean;
  errors: string[];
  newPurseLakh: number;
  newOverseasSlotsRemaining: number;
  newActiveOverseas: number;
}

export function previewInjuryReplacement(
  team: TeamDoc,
  injuredPlayer: SquadPlayer | null,
  replacementCandidate: {
    name: string;
    overseas: boolean;
  } | null,
  agreedFeeLakh: number
): InjuryReplacementPreview {
  const errors: string[] = [];
  const fee = Math.round(Number(agreedFeeLakh) || 0);

  if (!injuredPlayer) {
    errors.push("Select an active squad player to mark as injured.");
  } else if (injuredPlayer.status !== "ACTIVE") {
    errors.push(`${injuredPlayer.name} is not currently ACTIVE.`);
  }

  if (!replacementCandidate || !replacementCandidate.name.trim()) {
    errors.push("Select an eligible replacement player.");
  }

  if (
    injuredPlayer &&
    replacementCandidate &&
    !injuredPlayer.overseas &&
    replacementCandidate.overseas
  ) {
    errors.push(
      `Indian player (${injuredPlayer.name}) can only be replaced by an Indian player.`
    );
  }

  if (fee < 0) {
    errors.push("Replacement fee cannot be negative.");
  }

  if (injuredPlayer && injuredPlayer.priceLakh > 0 && fee > injuredPlayer.priceLakh) {
    errors.push(
      `Fee (${formatRupeesFromLakh(fee)}) cannot exceed ${injuredPlayer.name}'s price (${formatRupeesFromLakh(injuredPlayer.priceLakh)}).`
    );
  }

  if (injuredPlayer && injuredPlayer.priceLakh === 0 && fee > team.purseRemainingLakh) {
    errors.push(
      `Fee (${formatRupeesFromLakh(fee)}) exceeds ${team.shortName}'s remaining purse (${formatRupeesFromLakh(team.purseRemainingLakh)}).`
    );
  }

  const activeOSBefore = team.squad.filter(
    (p) => p.status === "ACTIVE" && p.overseas
  ).length;
  const vacatedOS = injuredPlayer?.overseas ? 1 : 0;
  const addedOS = replacementCandidate?.overseas ? 1 : 0;

  const newActiveOS = activeOSBefore - vacatedOS + addedOS;
  const newOSSlots = team.overseasSlotsRemaining + vacatedOS - addedOS;

  if (newActiveOS > MAX_ACTIVE_OVERSEAS || newOSSlots < 0) {
    errors.push(
      `${team.shortName} would exceed overseas squad limit (${newActiveOS}/${MAX_ACTIVE_OVERSEAS}).`
    );
  }

  const newPurseLakh =
    injuredPlayer && injuredPlayer.priceLakh === 0
      ? team.purseRemainingLakh - fee
      : team.purseRemainingLakh;

  return {
    valid: errors.length === 0,
    errors,
    newPurseLakh,
    newOverseasSlotsRemaining: newOSSlots,
    newActiveOverseas: newActiveOS,
  };
}

export async function validateAndExecuteInjuryReplacement(
  db: Firestore,
  params: InjuryReplacementParams
): Promise<RosterTransaction> {
  const agreedFeeLakh = Math.max(0, Math.round(Number(params.agreedFeeLakh) || 0));

  return runTransaction(db, async (tx) => {
    const teamRef = doc(db, "teams", params.teamCode);
    const teamSnap = await tx.get(teamRef);
    if (!teamSnap.exists()) {
      throw new Error(`Franchise ${params.teamCode} was not found.`);
    }
    const team = teamSnap.data() as TeamDoc;

    const injuredPlayer =
      team.squad.find((p) => p.id === params.injuredPlayerId) ?? null;

    let poolPlayer: AuctionPlayer | null = null;
    let poolRef = null;

    if (params.replacementSource === "UNSOLD_POOL") {
      if (!params.unsoldPlayerId) {
        throw new Error("Select a player from the eligible pool.");
      }
      poolRef = doc(db, "players", params.unsoldPlayerId);
      const poolSnap = await tx.get(poolRef);
      if (!poolSnap.exists()) {
        throw new Error("Selected replacement player was not found in pool.");
      }
      poolPlayer = poolSnap.data() as AuctionPlayer;
      if (
        poolPlayer.status !== "UNSOLD" &&
        poolPlayer.status !== "UPCOMING"
      ) {
        throw new Error(
          `${poolPlayer.name} has status ${poolPlayer.status} and is not eligible.`
        );
      }
    }

    const candidate =
      params.replacementSource === "UNSOLD_POOL" && poolPlayer
        ? {
            id: poolPlayer.id,
            name: poolPlayer.name,
            country: poolPlayer.country,
            role: poolPlayer.role,
            overseas: poolPlayer.overseas,
            imageUrl: poolPlayer.imageUrl ?? "",
          }
        : params.customPlayer
          ? {
              id: `rep-${team.code.toLowerCase()}-${Date.now()}`,
              name: params.customPlayer.name.trim(),
              country: params.customPlayer.country.trim() || "India",
              role: params.customPlayer.role,
              overseas: Boolean(params.customPlayer.overseas),
              imageUrl: params.customPlayer.imageUrl?.trim() ?? "",
            }
          : null;

    const preview = previewInjuryReplacement(
      team,
      injuredPlayer,
      candidate,
      agreedFeeLakh
    );

    if (!preview.valid || !injuredPlayer || !candidate) {
      throw new Error(
        preview.errors[0] ?? "Invalid injury replacement details."
      );
    }

    const updatedSquad: SquadPlayer[] = team.squad.map((p) =>
      p.id === injuredPlayer.id
        ? {
            ...p,
            status: "INJURED",
            replacementNote: `Replaced by ${candidate.name}`,
          }
        : p
    );

    const replacementEntry: SquadPlayer = {
      id: candidate.id,
      name: candidate.name,
      role: candidate.role,
      country: candidate.country,
      overseas: candidate.overseas,
      priceLakh: agreedFeeLakh,
      acquiredType: "REPLACEMENT",
      imageUrl: candidate.imageUrl,
      status: "ACTIVE",
      availabilityTag: "AVAILABLE",
      replacedPlayerName: injuredPlayer.name,
      replacementNote: `In for ${injuredPlayer.name}`,
    };

    updatedSquad.push(replacementEntry);

    const leadAfterInjury = sanitizeTeamLeadership(
      updatedSquad,
      team.captainId,
      team.viceCaptainId
    );

    tx.update(teamRef, {
      squad: updatedSquad,
      purseRemainingLakh: preview.newPurseLakh,
      overseasSlotsRemaining: preview.newOverseasSlotsRemaining,
      captainId: leadAfterInjury.captainId,
      captainName: leadAfterInjury.captainName,
      viceCaptainId: leadAfterInjury.viceCaptainId,
      viceCaptainName: leadAfterInjury.viceCaptainName,
    });

    if (params.replacementSource === "UNSOLD_POOL" && poolRef) {
      tx.update(poolRef, {
        status: "SOLD",
        soldTo: team.code,
        soldPriceLakh: agreedFeeLakh,
      });
    }

    const now = Date.now();
    const txRef = doc(collection(db, "roster_transactions"));
    const record: RosterTransaction = {
      id: txRef.id,
      type: "INJURY_REPLACEMENT",
      summary: `INJURY REPLACEMENT (${team.shortName}): ${candidate.name} replaces ${injuredPlayer.name} (${formatRupeesFromLakh(agreedFeeLakh)})`,
      teamCode: team.code,
      playersInvolved: [injuredPlayer.name, candidate.name],
      createdAt: now,
    };
    tx.set(txRef, record);

    const newsRef = doc(db, "news_feed", `replacement-${txRef.id}`);
    const newsItem: NewsItem = {
      id: newsRef.id,
      category: "REPLACEMENT_ALERT",
      title: `Replacement Alert: ${candidate.name} joins ${team.shortName}`,
      body: `${candidate.name} joins ${team.name} (${team.shortName}) for ${formatRupeesFromLakh(agreedFeeLakh)} as an official injury replacement for ${injuredPlayer.name} (Ruled Out).`,
      createdAt: now,
      sourceRefId: txRef.id,
      isManual: false,
    };
    tx.set(newsRef, newsItem);

    return record;
  });
}
