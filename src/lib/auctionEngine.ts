import {
  collection,
  deleteDoc,
  doc,
  Firestore,
  getDoc,
  getDocs,
  runTransaction,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import {
  ActivityItem,
  AuctionPlayer,
  BidEntry,
  LiveAuctionDoc,
  PlayerRole,
  SquadPlayer,
  SupportStaffMember,
  TeamDoc,
} from "@/types/ipl";
import { formatRupeesFromLakh } from "@/lib/formatters";
import { seedInitialTeamsAndState } from "@/lib/seedData";

/**
 * Official IPL bid increment ladder (in Lakhs):
 * - < 100L (< ₹1 Cr): +5L
 * - 100L..199L (₹1 Cr to < ₹2 Cr): +10L
 * - 200L..999L (₹2 Cr to < ₹10 Cr): +20L
 * - >= 1000L (₹10 Cr+): +25L
 */
export function getBidIncrementLakh(currentBidLakh: number): number {
  const bid = Math.round(Number(currentBidLakh) || 0);
  if (bid < 100) {
    return 5;
  }
  if (bid >= 100 && bid < 200) {
    return 10;
  }
  if (bid >= 200 && bid < 1000) {
    return 20;
  }
  return 25;
}

/**
 * Computes the next valid IPL auction bid in Lakhs.
 */
export function getNextBidLakh(
  currentBidLakh: number,
  basePriceLakh: number,
  hasAnyBidYet: boolean
): number {
  const safeBase = Math.round(Number(basePriceLakh) || 0);
  const safeCurrent = Math.round(Number(currentBidLakh) || 0);
  if (!hasAnyBidYet) {
    return safeBase;
  }
  return safeCurrent + getBidIncrementLakh(safeCurrent);
}

/**
 * Checks whether a franchise has the remaining slots, overseas slots, and purse
 * required to place a bid of `requiredBidLakh`.
 */
export function canTeamBid(
  team: TeamDoc,
  player: { overseas: boolean },
  requiredBidLakh: number
): { allowed: boolean; reason?: string } {
  if (team.slotsRemaining <= 0) {
    return { allowed: false, reason: "No open slots left" };
  }
  if (player.overseas && team.overseasSlotsRemaining <= 0) {
    return { allowed: false, reason: "No overseas slots left" };
  }
  if (team.purseRemainingLakh < requiredBidLakh) {
    return {
      allowed: false,
      reason: `Needs ${formatRupeesFromLakh(requiredBidLakh)}`,
    };
  }
  return { allowed: true };
}

export async function putPlayerUnderHammer(
  db: Firestore,
  player: AuctionPlayer
): Promise<void> {
  if (!player.optedIn || player.status === "OPTED_OUT") {
    throw new Error(`${player.name} is opted out and cannot be auctioned.`);
  }
  if (player.status === "SOLD") {
    throw new Error(`${player.name} is already SOLD.`);
  }

  await runTransaction(db, async (tx) => {
    const liveRef = doc(db, "auction_state", "live");
    const playerRef = doc(db, "players", player.id);

    const liveSnap = await tx.get(liveRef);
    const liveData = liveSnap.exists()
      ? (liveSnap.data() as LiveAuctionDoc)
      : null;

    if (liveData?.status === "ENDED") {
      throw new Error(
        "Auction has ENDED. Use Restart Auction for Next Year before putting players on the block."
      );
    }

    if (
      liveData?.status === "LIVE" &&
      liveData.playerId &&
      liveData.playerId !== player.id
    ) {
      if ((liveData.bidHistory?.length ?? 0) > 0) {
        throw new Error(
          `${liveData.playerName ?? "Current player"} has active bids. Resolve SOLD/UNSOLD or undo bids first.`
        );
      }
      const prevPlayerRef = doc(db, "players", liveData.playerId);
      tx.update(prevPlayerRef, { status: "UPCOMING" });
    }

    const nextLiveState: LiveAuctionDoc = {
      status: "LIVE",
      playerId: player.id,
      playerName: player.name,
      role: player.role,
      country: player.country,
      overseas: player.overseas,
      imageUrl: player.imageUrl ?? "",
      basePriceLakh: player.basePriceLakh,
      currentBidLakh: player.basePriceLakh,
      leadingTeam: null,
      bidHistory: [],
      breakInfo: null,
      auctionPhase: liveData?.auctionPhase ?? "NORMAL",
      acceleratedStartedAt: liveData?.acceleratedStartedAt ?? null,
      auctionStartedAt: liveData?.auctionStartedAt ?? null,
      trumpetCue: liveData?.trumpetCue ?? null,
      updatedAt: Date.now(),
    };

    tx.set(liveRef, nextLiveState);
    tx.update(playerRef, { status: "LIVE" });
  });
}

export async function placeTeamBid(
  db: Firestore,
  teamCode: string,
  overrideIncrementLakh?: number
): Promise<void> {
  await runTransaction(db, async (tx) => {
    const liveRef = doc(db, "auction_state", "live");
    const teamRef = doc(db, "teams", teamCode);

    const [liveSnap, teamSnap] = await Promise.all([
      tx.get(liveRef),
      tx.get(teamRef),
    ]);

    if (!liveSnap.exists()) {
      throw new Error("Auction stage is not initialized.");
    }
    if (!teamSnap.exists()) {
      throw new Error(`Franchise ${teamCode} was not found.`);
    }

    const live = liveSnap.data() as LiveAuctionDoc;
    const team = teamSnap.data() as TeamDoc;

    if (live.status !== "LIVE" || !live.playerId) {
      throw new Error("No player is currently LIVE under the hammer.");
    }

    const history = Array.isArray(live.bidHistory) ? live.bidHistory : [];
    const hasAnyBidYet = Boolean(live.leadingTeam) || history.length > 0;

    if (
      live.leadingTeam === teamCode &&
      (!overrideIncrementLakh || overrideIncrementLakh <= 0)
    ) {
      throw new Error(`${teamCode} already holds the highest bid.`);
    }

    const isOverride =
      typeof overrideIncrementLakh === "number" && overrideIncrementLakh > 0;
    const safeCurrentBid = Math.round(Number(live.currentBidLakh) || 0);

    const nextBidLakh = isOverride
      ? safeCurrentBid + Math.round(overrideIncrementLakh)
      : getNextBidLakh(safeCurrentBid, live.basePriceLakh, hasAnyBidYet);

    const eligibility = canTeamBid(
      team,
      { overseas: live.overseas },
      nextBidLakh
    );
    if (!eligibility.allowed) {
      throw new Error(`${teamCode} cannot bid: ${eligibility.reason}`);
    }

    const now = Date.now();
    const newEntry: BidEntry = {
      id: `${now}-${teamCode}-${history.length + 1}`,
      teamCode,
      amountLakh: nextBidLakh,
      timestamp: now,
      ...(isOverride ? { isOverride: true } : {}),
    };

    tx.update(liveRef, {
      currentBidLakh: nextBidLakh,
      leadingTeam: teamCode,
      bidHistory: [...history, newEntry],
      updatedAt: now,
    });
  });
}

export async function undoLastBid(db: Firestore): Promise<void> {
  await runTransaction(db, async (tx) => {
    const liveRef = doc(db, "auction_state", "live");
    const liveSnap = await tx.get(liveRef);
    if (!liveSnap.exists()) {
      throw new Error("Auction stage is not initialized.");
    }
    const live = liveSnap.data() as LiveAuctionDoc;
    if (live.status !== "LIVE") {
      throw new Error("Undo is only available while a player is LIVE.");
    }

    const history = Array.isArray(live.bidHistory) ? live.bidHistory : [];
    if (history.length === 0) {
      throw new Error("No bids to undo.");
    }

    const nextHistory = history.slice(0, -1);
    const previousBid = nextHistory[nextHistory.length - 1] ?? null;

    tx.update(liveRef, {
      leadingTeam: previousBid ? previousBid.teamCode : null,
      currentBidLakh: previousBid ? previousBid.amountLakh : live.basePriceLakh,
      bidHistory: nextHistory,
      updatedAt: Date.now(),
    });
  });
}

export async function resolveHammerSold(db: Firestore): Promise<void> {
  await runTransaction(db, async (tx) => {
    const liveRef = doc(db, "auction_state", "live");
    const liveSnap = await tx.get(liveRef);
    if (!liveSnap.exists()) {
      throw new Error("Auction stage is not initialized.");
    }

    const live = liveSnap.data() as LiveAuctionDoc;
    if (live.status !== "LIVE" || !live.playerId || !live.leadingTeam) {
      throw new Error(
        "A LIVE player with a leading franchise is required to mark SOLD."
      );
    }

    const playerRef = doc(db, "players", live.playerId);
    const teamRef = doc(db, "teams", live.leadingTeam);

    const [playerSnap, teamSnap] = await Promise.all([
      tx.get(playerRef),
      tx.get(teamRef),
    ]);

    if (!playerSnap.exists()) {
      throw new Error("Player document was not found.");
    }
    if (!teamSnap.exists()) {
      throw new Error(`Team ${live.leadingTeam} was not found.`);
    }

    const player = playerSnap.data() as AuctionPlayer;
    const team = teamSnap.data() as TeamDoc;

    const eligibility = canTeamBid(
      team,
      { overseas: player.overseas },
      live.currentBidLakh
    );
    if (!eligibility.allowed) {
      throw new Error(
        `Cannot complete sale to ${team.code}: ${eligibility.reason}`
      );
    }

    const soldSquadEntry: SquadPlayer = {
      id: player.id,
      name: player.name,
      role: player.role,
      country: player.country,
      overseas: player.overseas,
      priceLakh: live.currentBidLakh,
      acquiredType: "AUCTION",
      imageUrl: player.imageUrl ?? "",
      status: "ACTIVE",
      availabilityTag: player.availabilityTag ?? "AVAILABLE",
      ...(player.availabilityNote
        ? { availabilityNote: player.availabilityNote }
        : {}),
    };

    const existingIndex = team.squad.findIndex((sp) => sp.id === player.id);
    const nextSquad =
      existingIndex >= 0
        ? team.squad.map((sp, i) => (i === existingIndex ? soldSquadEntry : sp))
        : [...team.squad, soldSquadEntry];

    const now = Date.now();

    tx.update(playerRef, {
      status: "SOLD",
      soldTo: team.code,
      soldPriceLakh: live.currentBidLakh,
    });

    tx.update(teamRef, {
      purseRemainingLakh: team.purseRemainingLakh - live.currentBidLakh,
      slotsRemaining: Math.max(0, team.slotsRemaining - 1),
      overseasSlotsRemaining: player.overseas
        ? Math.max(0, team.overseasSlotsRemaining - 1)
        : team.overseasSlotsRemaining,
      squad: nextSquad,
    });

    tx.update(liveRef, {
      status: "SOLD",
      updatedAt: now,
    });

    const activityRef = doc(collection(db, "activity_feed"));
    const activityItem: ActivityItem = {
      id: activityRef.id,
      type: "SOLD",
      title: `${player.name} sold to ${team.name} for ${formatRupeesFromLakh(live.currentBidLakh)}`,
      description: `${player.role} (${player.country}) acquired by ${team.shortName} for ${formatRupeesFromLakh(live.currentBidLakh)}.`,
      teamCode: team.code,
      amountLakh: live.currentBidLakh,
      createdAt: now,
    };
    tx.set(activityRef, activityItem);
  });
}

export async function resolveHammerUnsold(db: Firestore): Promise<void> {
  await runTransaction(db, async (tx) => {
    const liveRef = doc(db, "auction_state", "live");
    const liveSnap = await tx.get(liveRef);
    if (!liveSnap.exists()) {
      throw new Error("Auction stage is not initialized.");
    }

    const live = liveSnap.data() as LiveAuctionDoc;
    if (live.status !== "LIVE" || !live.playerId) {
      throw new Error("No player is currently LIVE under the hammer.");
    }

    const playerRef = doc(db, "players", live.playerId);
    const playerSnap = await tx.get(playerRef);
    const playerName = playerSnap.exists()
      ? (playerSnap.data() as AuctionPlayer).name
      : live.playerName ?? "Player";

    const now = Date.now();

    tx.update(playerRef, {
      status: "UNSOLD",
      soldTo: null,
      soldPriceLakh: null,
    });

    tx.update(liveRef, {
      status: "UNSOLD",
      leadingTeam: null,
      updatedAt: now,
    });

    const activityRef = doc(collection(db, "activity_feed"));
    const activityItem: ActivityItem = {
      id: activityRef.id,
      type: "UNSOLD",
      title: `${playerName} went unsold (Base: ${formatRupeesFromLakh(live.basePriceLakh)})`,
      description: `${playerName} received no bids at ${formatRupeesFromLakh(live.basePriceLakh)} and moves to the Accelerated pool.`,
      amountLakh: live.basePriceLakh,
      createdAt: now,
    };
    tx.set(activityRef, activityItem);
  });
}

export async function reAuctionUnsoldPlayer(
  db: Firestore,
  player: AuctionPlayer
): Promise<void> {
  await runTransaction(db, async (tx) => {
    const liveRef = doc(db, "auction_state", "live");
    const playerRef = doc(db, "players", player.id);

    const liveSnap = await tx.get(liveRef);
    const liveData = liveSnap.exists()
      ? (liveSnap.data() as LiveAuctionDoc)
      : null;

    if (liveData?.status === "ENDED") {
      throw new Error(
        "Auction has ENDED. Use Restart Auction for Next Year before putting players on the block."
      );
    }

    if (
      liveData?.status === "LIVE" &&
      liveData.playerId &&
      liveData.playerId !== player.id
    ) {
      if ((liveData.bidHistory?.length ?? 0) > 0) {
        throw new Error(
          `${liveData.playerName ?? "Current player"} has active bids. Resolve SOLD/UNSOLD first.`
        );
      }
      const prevRef = doc(db, "players", liveData.playerId);
      tx.update(prevRef, { status: "UPCOMING" });
    }

    const now = Date.now();

    tx.update(playerRef, {
      status: "LIVE",
      soldTo: null,
      soldPriceLakh: null,
    });

    const nextLiveState: LiveAuctionDoc = {
      status: "LIVE",
      playerId: player.id,
      playerName: player.name,
      role: player.role,
      country: player.country,
      overseas: player.overseas,
      imageUrl: player.imageUrl ?? "",
      basePriceLakh: player.basePriceLakh,
      currentBidLakh: player.basePriceLakh,
      leadingTeam: null,
      bidHistory: [],
      breakInfo: null,
      auctionPhase: liveData?.auctionPhase ?? "NORMAL",
      acceleratedStartedAt: liveData?.acceleratedStartedAt ?? null,
      auctionStartedAt: liveData?.auctionStartedAt ?? null,
      trumpetCue: liveData?.trumpetCue ?? null,
      updatedAt: now,
    };
    tx.set(liveRef, nextLiveState);
  });
}

/**
 * Aborts an active or accidental live lot and returns that player to UPCOMING.
 */
export async function cancelLiveLot(db: Firestore): Promise<void> {
  await runTransaction(db, async (tx) => {
    const liveRef = doc(db, "auction_state", "live");
    const liveSnap = await tx.get(liveRef);
    if (!liveSnap.exists()) {
      throw new Error("Auction stage is not initialized.");
    }

    const live = liveSnap.data() as LiveAuctionDoc;
    const now = Date.now();

    if (live.playerId) {
      const playerRef = doc(db, "players", live.playerId);
      const playerSnap = await tx.get(playerRef);
      if (playerSnap.exists()) {
        const currentPlayer = playerSnap.data() as AuctionPlayer;
        if (currentPlayer.status !== "OPTED_OUT" && currentPlayer.optedIn) {
          tx.update(playerRef, {
            status: "UPCOMING",
            soldTo: null,
            soldPriceLakh: null,
          });
        }
      }
    }

    const waitingState: LiveAuctionDoc = {
      status: "WAITING",
      playerId: null,
      playerName: null,
      role: null,
      country: null,
      overseas: false,
      imageUrl: null,
      basePriceLakh: 0,
      currentBidLakh: 0,
      leadingTeam: null,
      bidHistory: [],
      breakInfo: null,
      auctionPhase: live.auctionPhase ?? "NORMAL",
      acceleratedStartedAt: live.acceleratedStartedAt ?? null,
      auctionStartedAt: live.auctionStartedAt ?? null,
      trumpetCue: live.trumpetCue ?? null,
      updatedAt: now,
    };
    tx.set(liveRef, waitingState);
  });
}

/**
 * Starts a timed broadcast break (Tea / Lunch / Dinner / Strategy / custom)
 * on auction_state/live.
 */
export async function startAuctionBreak(
  db: Firestore,
  params: { label: string; durationMinutes: number }
): Promise<void> {
  const durationMinutes = Math.max(1, Math.round(params.durationMinutes));
  const label = params.label.trim() || "Auction Break";

  await runTransaction(db, async (tx) => {
    const liveRef = doc(db, "auction_state", "live");
    const liveSnap = await tx.get(liveRef);
    const now = Date.now();
    const endsAt = now + durationMinutes * 60 * 1000;

    const baseDoc: LiveAuctionDoc = liveSnap.exists()
      ? (liveSnap.data() as LiveAuctionDoc)
      : {
          status: "WAITING",
          playerId: null,
          playerName: null,
          role: null,
          country: null,
          overseas: false,
          imageUrl: null,
          basePriceLakh: 0,
          currentBidLakh: 0,
          leadingTeam: null,
          bidHistory: [],
          updatedAt: now,
        };

    tx.set(liveRef, {
      ...baseDoc,
      status: "BREAK",
      breakInfo: {
        active: true,
        label,
        durationMinutes,
        startedAt: now,
        endsAt,
      },
      updatedAt: now,
    });
  });
}

/**
 * Ends an active break and returns auction_state/live to LIVE (if a player is
 * currently on the block) or WAITING.
 */
export async function resumeAuctionFromBreak(db: Firestore): Promise<void> {
  await runTransaction(db, async (tx) => {
    const liveRef = doc(db, "auction_state", "live");
    const liveSnap = await tx.get(liveRef);
    if (!liveSnap.exists()) return;

    const live = liveSnap.data() as LiveAuctionDoc;
    let nextStatus: "WAITING" | "LIVE" = "WAITING";

    if (live.playerId) {
      const playerSnap = await tx.get(doc(db, "players", live.playerId));
      if (
        playerSnap.exists() &&
        (playerSnap.data() as AuctionPlayer).status === "LIVE"
      ) {
        nextStatus = "LIVE";
      }
    }

    const now = Date.now();
    tx.update(liveRef, {
      status: nextStatus,
      breakInfo: live.breakInfo
        ? { ...live.breakInfo, active: false }
        : {
            active: false,
            label: "",
            durationMinutes: 0,
            startedAt: 0,
            endsAt: 0,
          },
      updatedAt: now,
    });
  });
}

/**
 * Resets all test auction bids: re-seeds all 10 franchises, sets auction_state/live
 * to WAITING, and resets all non-opted-out players back to UPCOMING while
 * preserving existing player photos (imageUrl), without writing feed noise.
 */
export async function resetAllTestAuctionData(
  db: Firestore
): Promise<{ resetCount: number }> {
  const liveSnap = await getDoc(doc(db, "auction_state", "live"));
  if (liveSnap.exists() && (liveSnap.data() as LiveAuctionDoc).status === "ENDED") {
    throw new Error(
      "Cannot reset test bids while auction status is ENDED. Completed results are protected."
    );
  }

  const playersSnap = await getDocs(collection(db, "players"));
  const docsToReset = playersSnap.docs.filter((d) => {
    const p = d.data() as AuctionPlayer;
    return p.status !== "OPTED_OUT" && p.optedIn !== false;
  });

  await seedInitialTeamsAndState(db, { skipActivityLog: true });

  const CHUNK_SIZE = 450;
  for (let i = 0; i < docsToReset.length; i += CHUNK_SIZE) {
    const chunk = docsToReset.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const playerDoc of chunk) {
      batch.update(playerDoc.ref, {
        status: "UPCOMING",
        soldTo: null,
        soldPriceLakh: null,
      });
    }
    await batch.commit();
  }

  return { resetCount: docsToReset.length };
}

function createCueId(now: number): string {
  return `${now}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Triggers the official IPL trumpet cue across all connected / and /admin screens
 * without polluting the public chronological auction feed.
 */
export async function triggerIplTrumpet(
  db: Firestore,
  customId?: string
): Promise<{ id: string }> {
  const now = Date.now();
  const id = customId ?? createCueId(now);

  await setDoc(
    doc(db, "auction_state", "live"),
    {
      trumpetCue: {
        id,
        triggeredAt: now,
      },
      updatedAt: now,
    },
    { merge: true }
  );

  return { id };
}

/**
 * Starts the official live auction:
 * 1. Deletes every existing document in activity_feed (wiping test/rehearsal logs).
 * 2. Updates auction_state/live with auctionStartedAt, trumpetCue, WAITING, and cleared breakInfo.
 * 3. Writes the two official pinned WELCOME entries into activity_feed.
 */
export async function startOfficialLiveAuction(
  db: Firestore,
  customTrumpetId?: string
): Promise<{ trumpetCueId: string }> {
  const feedSnap = await getDocs(collection(db, "activity_feed"));
  const feedDocs = feedSnap.docs;

  const CHUNK_SIZE = 450;
  for (let i = 0; i < feedDocs.length; i += CHUNK_SIZE) {
    const chunk = feedDocs.slice(i, i + CHUNK_SIZE);
    const deleteBatch = writeBatch(db);
    for (const d of chunk) {
      deleteBatch.delete(d.ref);
    }
    await deleteBatch.commit();
  }

  const now = Date.now();
  const trumpetCueId = customTrumpetId ?? createCueId(now);

  await setDoc(
    doc(db, "auction_state", "live"),
    {
      auctionStartedAt: now,
      status: "WAITING",
      breakInfo: {
        active: false,
        label: "",
        durationMinutes: 0,
        startedAt: 0,
        endsAt: 0,
      },
      trumpetCue: {
        id: trumpetCueId,
        triggeredAt: now,
      },
      updatedAt: now,
    },
    { merge: true }
  );

  const welcomeBatch = writeBatch(db);

  const welcomeRef1 = doc(collection(db, "activity_feed"));
  const welcomeItem1: ActivityItem = {
    id: welcomeRef1.id,
    type: "WELCOME",
    title: "Welcome to the live auction, powered by Priyanshu Aryan Panda.",
    description: "IPL 2027 Auction",
    createdAt: now + 1,
  };

  const welcomeRef2 = doc(collection(db, "activity_feed"));
  const welcomeItem2: ActivityItem = {
    id: welcomeRef2.id,
    type: "WELCOME",
    title:
      "It's a live auction, which is in live with the live IPL auction going on. Do enjoy it.",
    description: "Live auction feed",
    createdAt: now,
  };

  welcomeBatch.set(welcomeRef1, welcomeItem1);
  welcomeBatch.set(welcomeRef2, welcomeItem2);
  await welcomeBatch.commit();

  return { trumpetCueId };
}

/**
 * Updates a franchise's logoUrl in teams/{teamCode} while preserving its
 * purse, open slots, overseas slots, and squad array.
 */
export async function updateTeamLogo(
  db: Firestore,
  teamCode: string,
  logoUrl: string | null
): Promise<void> {
  const cleaned = logoUrl?.trim() ? logoUrl.trim() : null;
  await setDoc(
    doc(db, "teams", teamCode),
    {
      logoUrl: cleaned,
    },
    { merge: true }
  );
}

/**
 * Transitions the auction into the ACCELERATED phase and triggers the
 * live viewer announcement overlay without polluting the chronological hammer feed.
 */
export async function startAcceleratedAuction(db: Firestore): Promise<void> {
  const now = Date.now();
  await setDoc(
    doc(db, "auction_state", "live"),
    {
      auctionPhase: "ACCELERATED",
      acceleratedStartedAt: now,
      status: "WAITING",
      breakInfo: {
        active: false,
        label: "",
        durationMinutes: 0,
        startedAt: 0,
        endsAt: 0,
      },
      updatedAt: now,
    },
    { merge: true }
  );
}

export interface CustomOrAcceleratedPlayerParams {
  name: string;
  role: PlayerRole;
  country: string;
  overseas: boolean;
  basePriceLakh: number;
  imageUrl?: string;
  srNo: number;
  setNo?: number;
  setCode?: string;
  setName?: string;
  isAccelerated?: boolean;
  putOnBlockNow?: boolean;
}

/**
 * Creates a custom or accelerated-round player in the `players` collection,
 * and optionally puts them straight onto the live auction block in one atomic transaction.
 */
export async function addCustomOrAcceleratedPlayer(
  db: Firestore,
  params: CustomOrAcceleratedPlayerParams
): Promise<AuctionPlayer> {
  const cleanName = params.name.trim();
  if (!cleanName) {
    throw new Error("Player name is required.");
  }

  const basePriceLakh = Math.max(0, Math.round(Number(params.basePriceLakh) || 0));
  const cleanCountry = params.overseas
    ? params.country.trim() || "Overseas"
    : "India";
  const setNo = params.setNo ?? 40;
  const setCode = params.setCode?.trim() || "ACC";
  const setName = params.setName?.trim() || "Accelerated Auction";
  const isAccelerated = params.isAccelerated ?? true;
  const cleanImageUrl = params.imageUrl?.trim() ?? "";

  return runTransaction(db, async (tx) => {
    const liveRef = doc(db, "auction_state", "live");
    const liveSnap = await tx.get(liveRef);
    const liveData = liveSnap.exists()
      ? (liveSnap.data() as LiveAuctionDoc)
      : null;

    if (liveData?.status === "ENDED") {
      throw new Error(
        "Auction has ENDED. Use Restart Auction for Next Year before putting players on the block."
      );
    }

    if (params.putOnBlockNow && liveData?.status === "LIVE" && liveData.playerId) {
      if ((liveData.bidHistory?.length ?? 0) > 0) {
        throw new Error(
          `${liveData.playerName ?? "Current player"} has active bids. Resolve SOLD/UNSOLD first.`
        );
      }
      tx.update(doc(db, "players", liveData.playerId), { status: "UPCOMING" });
    }

    const playerRef = doc(collection(db, "players"));
    const now = Date.now();
    const newPlayer: AuctionPlayer = {
      id: playerRef.id,
      srNo: params.srNo,
      setNo,
      setCode,
      setName,
      isAccelerated,
      name: cleanName,
      country: cleanCountry,
      overseas: params.overseas,
      role: params.role,
      basePriceLakh,
      status: params.putOnBlockNow ? "LIVE" : "UPCOMING",
      optedIn: true,
      availabilityTag: "LATE_ADDITION",
      availabilityNote: isAccelerated ? "Accelerated Round Addition" : "Live Addition",
      isOnTheSpotAddition: true,
      soldTo: null,
      soldPriceLakh: null,
      imageUrl: cleanImageUrl,
    };

    tx.set(playerRef, newPlayer);

    if (params.putOnBlockNow) {
      const nextLiveState: LiveAuctionDoc = {
        status: "LIVE",
        playerId: newPlayer.id,
        playerName: newPlayer.name,
        role: newPlayer.role,
        country: newPlayer.country,
        overseas: newPlayer.overseas,
        imageUrl: newPlayer.imageUrl,
        basePriceLakh: newPlayer.basePriceLakh,
        currentBidLakh: newPlayer.basePriceLakh,
        leadingTeam: null,
        bidHistory: [],
        breakInfo: null,
        auctionPhase: liveData?.auctionPhase ?? "ACCELERATED",
        acceleratedStartedAt: liveData?.acceleratedStartedAt ?? null,
        auctionStartedAt: liveData?.auctionStartedAt ?? null,
        trumpetCue: liveData?.trumpetCue ?? null,
        updatedAt: now,
      };
      tx.set(liveRef, nextLiveState);
    }

    return newPlayer;
  });
}

/**
 * Marks all remaining players with status === "UPCOMING" as "UNSOLD"
 * and clears any active LIVE lot without modifying already SOLD players or squads.
 */
export async function markRemainingUpcomingAsUnsold(
  db: Firestore
): Promise<{ updatedCount: number }> {
  await runTransaction(db, async (tx) => {
    const liveRef = doc(db, "auction_state", "live");
    const liveSnap = await tx.get(liveRef);
    if (!liveSnap.exists()) return;
    const live = liveSnap.data() as LiveAuctionDoc;

    if (live.playerId) {
      const playerRef = doc(db, "players", live.playerId);
      const playerSnap = await tx.get(playerRef);
      if (playerSnap.exists()) {
        const pData = playerSnap.data() as AuctionPlayer;
        if (pData.status === "LIVE") {
          tx.update(playerRef, {
            status: "UNSOLD",
            soldTo: null,
            soldPriceLakh: null,
          });
        }
      }
    }

    if (live.status === "LIVE" || live.playerId) {
      tx.set(liveRef, {
        ...live,
        status: live.status === "ENDED" ? "ENDED" : "WAITING",
        playerId: null,
        playerName: null,
        role: null,
        country: null,
        overseas: false,
        imageUrl: null,
        basePriceLakh: 0,
        currentBidLakh: 0,
        leadingTeam: null,
        bidHistory: [],
        updatedAt: Date.now(),
      });
    }
  });

  const playersSnap = await getDocs(collection(db, "players"));
  const upcomingDocs = playersSnap.docs.filter(
    (d) => (d.data() as AuctionPlayer).status === "UPCOMING"
  );

  const CHUNK_SIZE = 450;
  for (let i = 0; i < upcomingDocs.length; i += CHUNK_SIZE) {
    const chunk = upcomingDocs.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const playerDoc of chunk) {
      batch.update(playerDoc.ref, {
        status: "UNSOLD",
        soldTo: null,
        soldPriceLakh: null,
      });
    }
    await batch.commit();
  }

  return { updatedCount: upcomingDocs.length };
}

/**
 * Transitions the auction lifecycle to ENDED.
 * Clears active bidding state without deleting finalized team squads, player
 * assignments, or match schedule records. Optionally marks all remaining
 * UPCOMING (and active LIVE) players as UNSOLD.
 */
export async function endAuctionLifecycle(
  db: Firestore,
  options?: { markRemainingUnsold?: boolean }
): Promise<{ markedUnsoldCount: number }> {
  const shouldMarkUnsold = Boolean(options?.markRemainingUnsold);
  let liveMarkedUnsold = false;

  await runTransaction(db, async (tx) => {
    const liveRef = doc(db, "auction_state", "live");
    const liveSnap = await tx.get(liveRef);
    const live = liveSnap.exists()
      ? (liveSnap.data() as LiveAuctionDoc)
      : null;

    if (live?.playerId) {
      const playerRef = doc(db, "players", live.playerId);
      const playerSnap = await tx.get(playerRef);
      if (playerSnap.exists()) {
        const pData = playerSnap.data() as AuctionPlayer;
        if (pData.status === "LIVE") {
          if (shouldMarkUnsold) {
            tx.update(playerRef, {
              status: "UNSOLD",
              soldTo: null,
              soldPriceLakh: null,
            });
            liveMarkedUnsold = true;
          } else if (pData.optedIn) {
            tx.update(playerRef, {
              status: "UPCOMING",
              soldTo: null,
              soldPriceLakh: null,
            });
          }
        }
      }
    }

    const now = Date.now();
    const endedState: LiveAuctionDoc = {
      status: "ENDED",
      playerId: null,
      playerName: null,
      role: null,
      country: null,
      overseas: false,
      imageUrl: null,
      basePriceLakh: 0,
      currentBidLakh: 0,
      leadingTeam: null,
      bidHistory: [],
      breakInfo: null,
      auctionPhase: live?.auctionPhase ?? "NORMAL",
      acceleratedStartedAt: live?.acceleratedStartedAt ?? null,
      auctionStartedAt: live?.auctionStartedAt ?? null,
      trumpetCue: live?.trumpetCue ?? null,
      updatedAt: now,
    };

    tx.set(liveRef, endedState);
  });

  if (shouldMarkUnsold) {
    const { updatedCount } = await markRemainingUpcomingAsUnsold(db);
    return { markedUnsoldCount: updatedCount + (liveMarkedUnsold ? 1 : 0) };
  }

  return { markedUnsoldCount: 0 };
}

/**
 * Restarts the auction lifecycle for a fresh upcoming season cycle:
 * exits ENDED status back to WAITING (NORMAL phase), re-enabling the
 * live auction stage and auction widgets on /.
 */
export async function restartAuctionForNextYear(db: Firestore): Promise<void> {
  await runTransaction(db, async (tx) => {
    const liveRef = doc(db, "auction_state", "live");
    const liveSnap = await tx.get(liveRef);
    const live = liveSnap.exists()
      ? (liveSnap.data() as LiveAuctionDoc)
      : null;

    const now = Date.now();
    const nextState: LiveAuctionDoc = {
      status: "WAITING",
      playerId: null,
      playerName: null,
      role: null,
      country: null,
      overseas: false,
      imageUrl: null,
      basePriceLakh: 0,
      currentBidLakh: 0,
      leadingTeam: null,
      bidHistory: [],
      breakInfo: null,
      auctionPhase: "NORMAL",
      acceleratedStartedAt: null,
      auctionStartedAt: null,
      trumpetCue: live?.trumpetCue ?? null,
      updatedAt: now,
    };

    tx.set(liveRef, nextState);
  });
}

export interface ResolvedTeamLeadership {
  captainId: string | null;
  captainName: string | null;
  viceCaptainId: string | null;
  viceCaptainName: string | null;
  captainPlayer: SquadPlayer | null;
  viceCaptainPlayer: SquadPlayer | null;
}

/**
 * Resolves valid ACTIVE Captain & Vice-Captain from a team's squad and
 * strips any stale, inactive, or duplicate leadership IDs.
 */
export function sanitizeTeamLeadership(
  squad: SquadPlayer[],
  rawCaptainId?: string | null,
  rawViceCaptainId?: string | null
): ResolvedTeamLeadership {
  const activeById = new Map(
    squad.filter((p) => p.status === "ACTIVE").map((p) => [p.id, p])
  );

  const cId = rawCaptainId?.trim() || null;
  const captainPlayer = cId ? activeById.get(cId) ?? null : null;

  const vcId = rawViceCaptainId?.trim() || null;
  const viceCaptainPlayer =
    vcId && vcId !== captainPlayer?.id ? activeById.get(vcId) ?? null : null;

  return {
    captainId: captainPlayer ? captainPlayer.id : null,
    captainName: captainPlayer ? captainPlayer.name : null,
    viceCaptainId: viceCaptainPlayer ? viceCaptainPlayer.id : null,
    viceCaptainName: viceCaptainPlayer ? viceCaptainPlayer.name : null,
    captainPlayer,
    viceCaptainPlayer,
  };
}

/**
 * Updates Captain and/or Vice-Captain on a franchise document in Firestore.
 * Supports setting, editing, or clearing either role independently while
 * preventing the same player from holding both roles simultaneously.
 */
export async function updateTeamLeadership(
  db: Firestore,
  params: {
    teamCode: string;
    captainId?: string | null;
    viceCaptainId?: string | null;
  }
): Promise<ResolvedTeamLeadership> {
  return runTransaction(db, async (tx) => {
    const teamRef = doc(db, "teams", params.teamCode);
    const teamSnap = await tx.get(teamRef);
    if (!teamSnap.exists()) {
      throw new Error(`Franchise ${params.teamCode} not found.`);
    }

    const team = teamSnap.data() as TeamDoc;
    const activeById = new Map(
      team.squad.filter((p) => p.status === "ACTIVE").map((p) => [p.id, p])
    );

    const captainExplicit = params.captainId !== undefined;
    const vcExplicit = params.viceCaptainId !== undefined;

    let nextCaptainId = captainExplicit
      ? params.captainId?.trim() || null
      : team.captainId?.trim() || null;
    let nextVcId = vcExplicit
      ? params.viceCaptainId?.trim() || null
      : team.viceCaptainId?.trim() || null;

    if (nextCaptainId && nextVcId && nextCaptainId === nextVcId) {
      if (captainExplicit && vcExplicit) {
        throw new Error(
          "The same player cannot be assigned as both Captain and Vice-Captain."
        );
      }
      if (captainExplicit) {
        nextVcId = null;
      } else if (vcExplicit) {
        nextCaptainId = null;
      }
    }

    const captainPlayer = nextCaptainId
      ? activeById.get(nextCaptainId) ?? null
      : null;
    if (nextCaptainId && !captainPlayer) {
      throw new Error(
        `Selected Captain is not an active player in ${team.shortName}.`
      );
    }

    const viceCaptainPlayer = nextVcId ? activeById.get(nextVcId) ?? null : null;
    if (nextVcId && !viceCaptainPlayer) {
      throw new Error(
        `Selected Vice-Captain is not an active player in ${team.shortName}.`
      );
    }

    const resolved: ResolvedTeamLeadership = {
      captainId: captainPlayer ? captainPlayer.id : null,
      captainName: captainPlayer ? captainPlayer.name : null,
      viceCaptainId: viceCaptainPlayer ? viceCaptainPlayer.id : null,
      viceCaptainName: viceCaptainPlayer ? viceCaptainPlayer.name : null,
      captainPlayer,
      viceCaptainPlayer,
    };

    tx.update(teamRef, {
      captainId: resolved.captainId,
      captainName: resolved.captainName,
      viceCaptainId: resolved.viceCaptainId,
      viceCaptainName: resolved.viceCaptainName,
    });

    return resolved;
  });
}

/**
 * Persists a franchise's full Support Staff roster to `teams/{teamCode}`
 * while cleaning whitespace and preserving valid photos.
 */
export async function saveTeamSupportStaff(
  db: Firestore,
  teamCode: string,
  supportStaff: SupportStaffMember[]
): Promise<SupportStaffMember[]> {
  const sanitized: SupportStaffMember[] = supportStaff.map((member, idx) => ({
    id:
      member.id?.trim() ||
      `staff-${teamCode.toLowerCase()}-${Date.now()}-${idx}`,
    role: member.role.trim() || "Support Staff",
    name: member.name.trim(),
    photoUrl: member.photoUrl?.trim() ?? "",
  }));

  await runTransaction(db, async (tx) => {
    const teamRef = doc(db, "teams", teamCode);
    const snap = await tx.get(teamRef);
    if (!snap.exists()) {
      throw new Error(`Franchise ${teamCode} not found.`);
    }
    tx.update(teamRef, { supportStaff: sanitized });
  });

  return sanitized;
}

/**
 * Deletes a single document from `activity_feed` cleanly without modifying
 * squads, players, or auction state.
 */
export async function deleteActivityFeedItem(
  db: Firestore,
  activityId: string
): Promise<void> {
  const cleanId = typeof activityId === "string" ? activityId.trim() : "";
  if (!cleanId) {
    throw new Error("Missing activity entry ID.");
  }
  await deleteDoc(doc(db, "activity_feed", cleanId));
}
