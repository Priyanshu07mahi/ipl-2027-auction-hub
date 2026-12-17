"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  Calendar,
  Camera,
  CheckCircle2,
  Database,
  Edit3,
  FileJson,
  Gavel,
  Lock,
  LogOut,
  Newspaper,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
  Zap,
} from "lucide-react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  User,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { auth, db, isFirebaseConfigured } from "@/lib/firebase";
import {
  formatRupeesFromLakh,
  getSquadPlayerTradeInfo,
  resolveSquadPlayerPriceLakh,
} from "@/lib/formatters";
import { sanitizeTeamLeadership } from "@/lib/auctionEngine";
import { playIplTrumpetCue } from "@/lib/soundEffects";
import {
  importPlayersFromJson,
  seedInitialTeamsAndState,
  syncCskLivingstoneRetirement,
  syncIpl2027TradedPlayers,
  syncMissingSupportStaff,
} from "@/lib/seedData";
import ipl2027Players from "@/data/ipl2027Players.json";
import {
  AcquiredType,
  ActivityItem,
  AuctionPlayer,
  AvailabilityTag,
  LiveAuctionDoc,
  MatchDoc,
  NewsItem,
  PlayerRole,
  RosterTransaction,
  SquadPlayer,
  TeamDoc,
  TradeBannerDoc,
} from "@/types/ipl";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import {
  PhotoUploadModal,
  PhotoUploadTarget,
} from "@/components/PhotoUploadModal";
import { LiveAddPlayerModal } from "@/components/LiveAddPlayerModal";
import { AdminAuctionConsole } from "@/components/AdminAuctionConsole";
import { AdminNewsDesk } from "@/components/AdminNewsDesk";
import { AdminRosterOps } from "@/components/AdminRosterOps";
import { AdminSeasonCenter } from "@/components/AdminSeasonCenter";
import { AdminTeamLogosPanel } from "@/components/AdminTeamLogosPanel";
import { AdminSupportStaffPanel } from "@/components/AdminSupportStaffPanel";
import { TeamLogoBadge } from "@/components/TeamLogoBadge";

type AdminSection =
  | "live"
  | "seed"
  | "players"
  | "squads"
  | "roster_ops"
  | "season"
  | "news"
  | "logos";

const PLAYER_ROLES: PlayerRole[] = [
  "Batter",
  "All-Rounder",
  "Wicketkeeper",
  "Fast Bowler",
  "Spinner",
];

const AVAILABILITY_TAGS: AvailabilityTag[] = [
  "AVAILABLE",
  "PARTIAL",
  "UNCERTAIN",
  "LATE_ADDITION",
];

const ACQUIRED_TYPES: AcquiredType[] = [
  "RETAINED",
  "AUCTION",
  "TRADED",
  "REPLACEMENT",
];

const SAMPLE_PLAYER_JSON = JSON.stringify(
  [
    {
      srNo: 1,
      setNo: 1,
      setCode: "M1",
      name: "Josh Inglis",
      country: "Australia",
      overseas: true,
      role: "Wicketkeeper",
      basePriceLakh: 200,
      availabilityTag: "PARTIAL",
      availabilityNote: "Expected available after early bilateral window",
      imageUrl: "",
    },
    {
      srNo: 2,
      setNo: 1,
      setCode: "M1",
      name: "Prithvi Shaw",
      country: "India",
      overseas: false,
      role: "Batter",
      basePriceLakh: 75,
      availabilityTag: "AVAILABLE",
      imageUrl: "",
    },
  ],
  null,
  2
);

interface PlayerFormState {
  id: string;
  srNo: number;
  setNo: number;
  setCode: string;
  name: string;
  country: string;
  overseas: boolean;
  role: PlayerRole;
  basePriceLakh: number;
  optedIn: boolean;
  availabilityTag: AvailabilityTag;
  availabilityNote: string;
  imageUrl: string;
}

function emptyPlayerForm(nextSrNo: number): PlayerFormState {
  return {
    id: "",
    srNo: nextSrNo,
    setNo: 1,
    setCode: "SET-1",
    name: "",
    country: "India",
    overseas: false,
    role: "Batter",
    basePriceLakh: 30,
    optedIn: true,
    availabilityTag: "AVAILABLE",
    availabilityNote: "",
    imageUrl: "",
  };
}

interface SquadFormState {
  id: string;
  name: string;
  role: PlayerRole;
  country: string;
  overseas: boolean;
  priceLakh: number;
  acquiredType: AcquiredType;
  imageUrl: string;
  status: "ACTIVE" | "INJURED" | "TRADED_OUT";
  availabilityTag: AvailabilityTag;
  availabilityNote: string;
  replacementNote: string;
  tradedFromTeam: string;
}

function emptySquadForm(): SquadFormState {
  return {
    id: "",
    name: "",
    role: "Batter",
    country: "India",
    overseas: false,
    priceLakh: 100,
    acquiredType: "RETAINED",
    imageUrl: "",
    status: "ACTIVE",
    availabilityTag: "AVAILABLE",
    availabilityNote: "",
    replacementNote: "",
    tradedFromTeam: "",
  };
}

async function logAdminActivity(
  type: ActivityItem["type"],
  title: string,
  description: string,
  extra?: { teamCode?: string; amountLakh?: number }
) {
  if (!db) return;
  const ref = doc(collection(db, "activity_feed"));
  const payload: ActivityItem = {
    id: ref.id,
    type,
    title,
    description,
    createdAt: Date.now(),
    ...(extra?.teamCode ? { teamCode: extra.teamCode } : {}),
    ...(typeof extra?.amountLakh === "number"
      ? { amountLakh: extra.amountLakh }
      : {}),
  };
  await setDoc(ref, payload);
}

export default function AdminPage() {
  const configured = isFirebaseConfigured();

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(() =>
    Boolean(configured && auth)
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [section, setSection] = useState<AdminSection>("live");
  const [liveState, setLiveState] = useState<LiveAuctionDoc | null>(null);
  const [teams, setTeams] = useState<TeamDoc[]>([]);
  const [players, setPlayers] = useState<AuctionPlayer[]>([]);
  const [rosterTransactions, setRosterTransactions] = useState<
    RosterTransaction[]
  >([]);
  const [activityItems, setActivityItems] = useState<ActivityItem[]>([]);
  const [newsItems, setNewsItems] = useState<NewsItem[]>([]);
  const [matches, setMatches] = useState<MatchDoc[]>([]);
  const [tradeBanner, setTradeBanner] = useState<TradeBannerDoc | null>(null);

  // Feedback banners
  const [banner, setBanner] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  // Seed confirmation
  const [confirmSeed, setConfirmSeed] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // Bulk JSON import
  const [rawJson, setRawJson] = useState("");
  const [importing, setImporting] = useState(false);

  // Single player add/edit
  const [playerForm, setPlayerForm] = useState<PlayerFormState>(() =>
    emptyPlayerForm(1)
  );
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [savingPlayer, setSavingPlayer] = useState(false);
  const [poolSearch, setPoolSearch] = useState("");
  const [missingPhotoOnly, setMissingPhotoOnly] = useState(false);

  // Team purse & squad editor
  const [selectedTeamCode, setSelectedTeamCode] = useState<string>("LSG");
  const [teamMetaDraft, setTeamMetaDraft] = useState<{
    code: string;
    purse: number;
    slots: number;
    osSlots: number;
  } | null>(null);
  const [savingTeamMeta, setSavingTeamMeta] = useState(false);

  const [squadForm, setSquadForm] = useState<SquadFormState>(emptySquadForm);
  const [editingSquadPlayerId, setEditingSquadPlayerId] = useState<
    string | null
  >(null);
  const [savingSquad, setSavingSquad] = useState(false);

  // Modals for Live Add Player & inline Photo Upload
  const [liveAddOpen, setLiveAddOpen] = useState(false);
  const [photoTarget, setPhotoTarget] = useState<PhotoUploadTarget | null>(
    null
  );
  const hasInitialAdminLiveRef = useRef(false);
  const lastAdminTrumpetIdRef = useRef<string | null>(null);
  const hasAutoSyncedCskRef = useRef(false);
  const hasAutoSyncedStaffRef = useRef(false);
  const hasAutoSyncedTradesRef = useRef(false);
  const handleLocalTrumpetTriggered = useCallback((cueId: string) => {
    lastAdminTrumpetIdRef.current = cueId;
  }, []);

  useEffect(() => {
    if (!configured || !auth) {
      return;
    }
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
    });
    return () => unsub();
  }, [configured]);

  useEffect(() => {
    if (!configured || !db || !user) return;

    const unsubLive = onSnapshot(doc(db, "auction_state", "live"), (snap) => {
      if (snap.exists()) {
        const data = snap.data() as LiveAuctionDoc;
        setLiveState(data);
        const incomingId = data.trumpetCue?.id ?? null;
        if (!hasInitialAdminLiveRef.current) {
          hasInitialAdminLiveRef.current = true;
          lastAdminTrumpetIdRef.current = incomingId;
        } else if (
          incomingId &&
          lastAdminTrumpetIdRef.current !== incomingId
        ) {
          lastAdminTrumpetIdRef.current = incomingId;
          playIplTrumpetCue();
        }
      } else {
        hasInitialAdminLiveRef.current = true;
        setLiveState(null);
      }
    });

    const unsubTeams = onSnapshot(collection(db, "teams"), (snap) => {
      const list = snap.docs.map((d) => d.data() as TeamDoc);
      list.sort((a, b) => b.purseRemainingLakh - a.purseRemainingLakh);
      setTeams(list);

      if (!hasAutoSyncedCskRef.current && db) {
        const cskTeam = list.find((t) => t.code === "CSK");
        if (cskTeam) {
          hasAutoSyncedCskRef.current = true;
          const hasLivingstone = cskTeam.squad.some(
            (sp) => sp.name.trim().toLowerCase() === "liam livingstone"
          );
          if (hasLivingstone && cskTeam.purseRemainingLakh === 2805) {
            void syncCskLivingstoneRetirement(db)
              .then((res) => {
                if (res.updated) {
                  setTeamMetaDraft(null);
                  setBanner({
                    kind: "success",
                    text: "Auto-synced CSK for Liam Livingstone's retirement: removed from squad & updated purse to ₹34.05 Cr (7 slots, 3 OS).",
                  });
                }
              })
              .catch(() => {
                // Manual Sync CSK Purse button remains available below
              });
          }
        }
      }

      if (!hasAutoSyncedStaffRef.current && db && list.length > 0) {
        const needsStaffSeed = list.some((t) => !Array.isArray(t.supportStaff));
        if (needsStaffSeed) {
          hasAutoSyncedStaffRef.current = true;
          void syncMissingSupportStaff(db).catch(() => {
            // Staff defaults remain editable manually in AdminSupportStaffPanel
          });
        } else {
          hasAutoSyncedStaffRef.current = true;
        }
      }

      if (!hasAutoSyncedTradesRef.current && db && list.length > 0) {
        hasAutoSyncedTradesRef.current = true;
        void syncIpl2027TradedPlayers(db).catch(() => {
          // Non-fatal: manual squad edits remain available
        });
      }
    });

    const unsubPlayers = onSnapshot(collection(db, "players"), (snap) => {
      const list = snap.docs.map((d) => ({
        ...(d.data() as AuctionPlayer),
        id: d.id,
      }));
      list.sort((a, b) => a.srNo - b.srNo || a.name.localeCompare(b.name));
      setPlayers(list);
    });

    const rosterTxQuery = query(
      collection(db, "roster_transactions"),
      orderBy("createdAt", "desc"),
      limit(50)
    );
    const unsubRoster = onSnapshot(rosterTxQuery, (snap) => {
      const list = snap.docs.map((d) => ({
        ...(d.data() as RosterTransaction),
        id: d.id,
      }));
      setRosterTransactions(list);
    });

    const activityQuery = query(
      collection(db, "activity_feed"),
      orderBy("createdAt", "desc"),
      limit(50)
    );
    const unsubActivity = onSnapshot(activityQuery, (snap) => {
      const list = snap.docs.map((d) => ({
        ...(d.data() as ActivityItem),
        id: d.id,
      }));
      setActivityItems(list);
    });

    const newsQuery = query(
      collection(db, "news_feed"),
      orderBy("createdAt", "desc"),
      limit(60)
    );
    const unsubNews = onSnapshot(newsQuery, (snap) => {
      const list = snap.docs.map((d) => ({
        ...(d.data() as NewsItem),
        id: d.id,
      }));
      setNewsItems(list);
    });

    const matchesQuery = query(
      collection(db, "matches"),
      orderBy("matchNo", "asc")
    );
    const unsubMatches = onSnapshot(matchesQuery, (snap) => {
      const list = snap.docs.map((d) => ({
        ...(d.data() as MatchDoc),
        id: d.id,
      }));
      setMatches(list);
    });

    const unsubTradeBanner = onSnapshot(
      doc(db, "trade_banner", "active"),
      (snap) => {
        setTradeBanner(snap.exists() ? (snap.data() as TradeBannerDoc) : null);
      }
    );

    return () => {
      unsubLive();
      unsubTeams();
      unsubPlayers();
      unsubRoster();
      unsubActivity();
      unsubNews();
      unsubMatches();
      unsubTradeBanner();
    };
  }, [configured, user]);

  const selectedTeam = useMemo(
    () => teams.find((t) => t.code === selectedTeamCode) ?? teams[0] ?? null,
    [teams, selectedTeamCode]
  );

  const purseInput =
    selectedTeam && teamMetaDraft?.code === selectedTeam.code
      ? teamMetaDraft.purse
      : selectedTeam?.purseRemainingLakh ?? 0;
  const slotsInput =
    selectedTeam && teamMetaDraft?.code === selectedTeam.code
      ? teamMetaDraft.slots
      : selectedTeam?.slotsRemaining ?? 0;
  const osSlotsInput =
    selectedTeam && teamMetaDraft?.code === selectedTeam.code
      ? teamMetaDraft.osSlots
      : selectedTeam?.overseasSlotsRemaining ?? 0;

  const filteredPool = useMemo(() => {
    const q = poolSearch.trim().toLowerCase();
    return players.filter((p) => {
      if (missingPhotoOnly && Boolean(p.imageUrl?.trim())) return false;
      if (!q) return true;
      const hay = `${p.name} ${p.country} ${p.setCode} ${p.role} ${p.availabilityTag}`.toLowerCase();
      return hay.includes(q);
    });
  }, [players, poolSearch, missingPhotoOnly]);

  const photoProgress = useMemo(() => {
    const withPhoto = players.filter((p) => Boolean(p.imageUrl?.trim())).length;
    return { withPhoto, total: players.length };
  }, [players]);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    if (!auth) return;
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      setPassword("");
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : "Failed to sign in."
      );
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSignOut() {
    if (!auth) return;
    await signOut(auth);
  }

  async function handleSeedFranchises() {
    if (!db) return;
    setSeeding(true);
    setBanner(null);
    try {
      await seedInitialTeamsAndState(db);
      setConfirmSeed(false);
      setBanner({
        kind: "success",
        text: "Seeded all 10 IPL 2027 franchises and reset auction_state/live to WAITING.",
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Seeding failed.",
      });
    } finally {
      setSeeding(false);
    }
  }

  async function handleJsonFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawJson(text);
    e.target.value = "";
  }

  async function handleBulkImport() {
    if (!db) return;
    setImporting(true);
    setBanner(null);
    try {
      const { importedCount } = await importPlayersFromJson(db, rawJson);
      setBanner({
        kind: "success",
        text: `Imported ${importedCount} player${importedCount === 1 ? "" : "s"} into Firestore.`,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Bulk import failed.",
      });
    } finally {
      setImporting(false);
    }
  }

  async function handleSavePlayer(e: React.FormEvent) {
    e.preventDefault();
    if (!db) return;
    if (!playerForm.name.trim()) {
      setBanner({ kind: "error", text: "Player name is required." });
      return;
    }

    setSavingPlayer(true);
    setBanner(null);
    try {
      const targetId =
        editingPlayerId ||
        playerForm.id.trim() ||
        doc(collection(db, "players")).id;

      const existing = players.find((p) => p.id === targetId);
      const nextStatus = playerForm.optedIn
        ? existing?.status === "OPTED_OUT" || !existing
          ? "UPCOMING"
          : existing.status
        : "OPTED_OUT";

      const payload: AuctionPlayer = {
        id: targetId,
        srNo: Number(playerForm.srNo) || 1,
        setNo: Number(playerForm.setNo) || 1,
        setCode: playerForm.setCode.trim() || "SET-1",
        name: playerForm.name.trim(),
        country: playerForm.country.trim() || "India",
        overseas: Boolean(playerForm.overseas),
        role: playerForm.role,
        basePriceLakh: Math.max(0, Math.round(Number(playerForm.basePriceLakh) || 0)),
        status: nextStatus,
        optedIn: Boolean(playerForm.optedIn),
        availabilityTag: playerForm.availabilityTag,
        soldTo: existing?.soldTo ?? null,
        soldPriceLakh: existing?.soldPriceLakh ?? null,
        imageUrl: playerForm.imageUrl.trim(),
        ...(playerForm.availabilityNote.trim()
          ? { availabilityNote: playerForm.availabilityNote.trim() }
          : {}),
      };

      await setDoc(doc(db, "players", targetId), payload);
      await logAdminActivity(
        "SYSTEM",
        editingPlayerId ? "Player Updated" : "Player Added",
        `${payload.name} (${payload.role}, ${payload.country}) — ${payload.availabilityTag}.`
      );

      setEditingPlayerId(null);
      setPlayerForm(emptyPlayerForm(players.length + 2));
      setBanner({
        kind: "success",
        text: `${editingPlayerId ? "Updated" : "Added"} ${payload.name}.`,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to save player.",
      });
    } finally {
      setSavingPlayer(false);
    }
  }

  function startEditPlayer(player: AuctionPlayer) {
    setEditingPlayerId(player.id);
    setPlayerForm({
      id: player.id,
      srNo: player.srNo,
      setNo: player.setNo,
      setCode: player.setCode,
      name: player.name,
      country: player.country,
      overseas: player.overseas,
      role: player.role,
      basePriceLakh: player.basePriceLakh,
      optedIn: player.optedIn && player.status !== "OPTED_OUT",
      availabilityTag: player.availabilityTag,
      availabilityNote: player.availabilityNote ?? "",
      imageUrl: player.imageUrl ?? "",
    });
    setSection("players");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleToggleOptIn(player: AuctionPlayer) {
    if (!db) return;
    const currentlyOptedOut =
      !player.optedIn || player.status === "OPTED_OUT";
    const nextOptedIn = currentlyOptedOut;
    const nextStatus = nextOptedIn ? "UPCOMING" : "OPTED_OUT";

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, "players", player.id), {
        optedIn: nextOptedIn,
        status: nextStatus,
      });

      const actRef = doc(collection(db, "activity_feed"));
      const event: ActivityItem = {
        id: actRef.id,
        type: nextOptedIn ? "OPTED_IN" : "OPTED_OUT",
        title: `${player.name} ${nextOptedIn ? "Opted In" : "Opted Out"}`,
        description: `${player.name} (${player.setCode}, ${player.role}) marked as ${nextStatus}.`,
        createdAt: Date.now(),
      };
      batch.set(actRef, event);
      await batch.commit();
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to toggle Opt-In/Opt-Out.",
      });
    }
  }

  async function handlePlayerAvailabilityChange(
    player: AuctionPlayer,
    nextTag: AvailabilityTag
  ) {
    if (!db) return;
    try {
      await updateDoc(doc(db, "players", player.id), {
        availabilityTag: nextTag,
      });
      await logAdminActivity(
        "SYSTEM",
        "Availability Tag Updated",
        `${player.name} availability set to ${nextTag}.`
      );
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to update availability tag.",
      });
    }
  }

  async function handleDeletePlayer(player: AuctionPlayer) {
    if (!db) return;
    try {
      await deleteDoc(doc(db, "players", player.id));
      setBanner({
        kind: "success",
        text: `Removed ${player.name} from the player pool.`,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to delete player.",
      });
    }
  }

  async function handleSaveTeamMeta(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !selectedTeam) return;
    setSavingTeamMeta(true);
    setBanner(null);
    try {
      await updateDoc(doc(db, "teams", selectedTeam.code), {
        purseRemainingLakh: Math.max(0, Math.round(Number(purseInput) || 0)),
        slotsRemaining: Math.max(0, Math.round(Number(slotsInput) || 0)),
        overseasSlotsRemaining: Math.max(
          0,
          Math.round(Number(osSlotsInput) || 0)
        ),
      });
      await logAdminActivity(
        "SYSTEM",
        `${selectedTeam.code} Purse & Slots Updated`,
        `Purse set to ${formatRupeesFromLakh(purseInput)} (${slotsInput} open slots, ${osSlotsInput} OS slots).`,
        { teamCode: selectedTeam.code, amountLakh: purseInput }
      );
      setTeamMetaDraft(null);
      setBanner({
        kind: "success",
        text: `Updated ${selectedTeam.name} purse & slots.`,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to update team.",
      });
    } finally {
      setSavingTeamMeta(false);
    }
  }

  async function handleSaveSquadPlayer(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !selectedTeam) return;
    if (!squadForm.name.trim()) {
      setBanner({ kind: "error", text: "Squad player name is required." });
      return;
    }

    setSavingSquad(true);
    setBanner(null);
    try {
      const id =
        editingSquadPlayerId ||
        squadForm.id.trim() ||
        `sq-${selectedTeam.code.toLowerCase()}-${Date.now()}`;

      const nextEntry: SquadPlayer = {
        id,
        name: squadForm.name.trim(),
        role: squadForm.role,
        country: squadForm.country.trim() || "India",
        overseas: Boolean(squadForm.overseas),
        priceLakh: Math.max(0, Math.round(Number(squadForm.priceLakh) || 0)),
        acquiredType: squadForm.acquiredType,
        ...(squadForm.acquiredType === "TRADED" ? { isTraded: true } : {}),
        imageUrl: squadForm.imageUrl.trim(),
        status: squadForm.status,
        availabilityTag: squadForm.availabilityTag,
        ...(squadForm.availabilityNote.trim()
          ? { availabilityNote: squadForm.availabilityNote.trim() }
          : {}),
        ...(squadForm.replacementNote.trim()
          ? { replacementNote: squadForm.replacementNote.trim() }
          : {}),
        ...(squadForm.acquiredType === "TRADED" &&
        squadForm.tradedFromTeam.trim()
          ? { tradedFromTeam: squadForm.tradedFromTeam.trim() }
          : {}),
      };

      const nextSquad = editingSquadPlayerId
        ? selectedTeam.squad.map((p) =>
            p.id === editingSquadPlayerId ? nextEntry : p
          )
        : [...selectedTeam.squad, nextEntry];

      const lead = sanitizeTeamLeadership(
        nextSquad,
        selectedTeam.captainId,
        selectedTeam.viceCaptainId
      );

      await updateDoc(doc(db, "teams", selectedTeam.code), {
        squad: nextSquad,
        captainId: lead.captainId,
        captainName: lead.captainName,
        viceCaptainId: lead.viceCaptainId,
        viceCaptainName: lead.viceCaptainName,
      });

      await logAdminActivity(
        "SYSTEM",
        `${selectedTeam.code} Squad ${editingSquadPlayerId ? "Updated" : "Added"}`,
        `${nextEntry.name} (${nextEntry.acquiredType}, ${formatRupeesFromLakh(nextEntry.priceLakh)}).`,
        { teamCode: selectedTeam.code, amountLakh: nextEntry.priceLakh }
      );

      setEditingSquadPlayerId(null);
      setSquadForm(emptySquadForm());
      setBanner({
        kind: "success",
        text: `${editingSquadPlayerId ? "Updated" : "Added"} ${nextEntry.name} in ${selectedTeam.code} squad.`,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof Error ? err.message : "Failed to update squad player.",
      });
    } finally {
      setSavingSquad(false);
    }
  }

  async function handleSquadAvailabilityChange(
    squadPlayer: SquadPlayer,
    nextTag: AvailabilityTag
  ) {
    if (!db || !selectedTeam) return;
    try {
      const nextSquad = selectedTeam.squad.map((p) =>
        p.id === squadPlayer.id ? { ...p, availabilityTag: nextTag } : p
      );
      await updateDoc(doc(db, "teams", selectedTeam.code), {
        squad: nextSquad,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to update squad player availability.",
      });
    }
  }

  async function handleRemoveSquadPlayer(squadPlayer: SquadPlayer) {
    if (!db || !selectedTeam) return;
    try {
      const nextSquad = selectedTeam.squad.filter(
        (p) => p.id !== squadPlayer.id
      );
      const lead = sanitizeTeamLeadership(
        nextSquad,
        selectedTeam.captainId,
        selectedTeam.viceCaptainId
      );
      await updateDoc(doc(db, "teams", selectedTeam.code), {
        squad: nextSquad,
        captainId: lead.captainId,
        captainName: lead.captainName,
        viceCaptainId: lead.viceCaptainId,
        viceCaptainName: lead.viceCaptainName,
      });
      setBanner({
        kind: "success",
        text: `Removed ${squadPlayer.name} from ${selectedTeam.code}.`,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof Error ? err.message : "Failed to remove squad player.",
      });
    }
  }

  if (!configured) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-amber-500/40 bg-slate-900/80 p-6">
          <div className="flex items-center gap-3 text-amber-300">
            <AlertTriangle className="h-5 w-5" />
            <h1 className="text-lg font-bold">Firebase Not Configured</h1>
          </div>
          <p className="mt-2 text-sm text-slate-300">
            Add your <code>NEXT_PUBLIC_FIREBASE_*</code> variables to{" "}
            <code>.env.local</code> (based on <code>.env.example</code>) and
            restart Next.js before signing into the Admin Console.
          </p>
        </div>
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center text-sm text-slate-400">
        Checking admin session...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-6 shadow-2xl sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">
                Admin Setup Console
              </h1>
              <p className="text-xs text-slate-400">
                Sign in with Firebase Email/Password to manage Phase 1 setup
              </p>
            </div>
          </div>

          <form onSubmit={handleSignIn} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300">
                Admin Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@ipl2027hub.com"
                className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-amber-500/60 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300">
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-amber-500/60 focus:outline-none"
              />
            </div>

            {authError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={signingIn}
              className="w-full rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
            >
              {signingIn ? "Signing In..." : "Sign In to Admin"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl overflow-x-hidden px-3 py-4 sm:px-6 sm:py-7">
      {/* Admin Top Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-amber-500/25 bg-slate-900/65 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.45)] backdrop-blur-md sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-black text-white">
              IPL 2027 Admin Desk
            </h1>
            <p className="text-xs text-slate-400">
              Signed in as <span className="text-slate-200">{user.email}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLiveAddOpen(true)}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 sm:min-h-0 sm:flex-none"
          >
            <Zap className="h-3.5 w-3.5" />
            + Live Add Player
          </button>

          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-semibold text-slate-300 transition hover:border-rose-500/50 hover:text-rose-300 sm:min-h-0 sm:flex-none"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`mt-4 flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
            banner.kind === "success"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
              : "border-rose-500/40 bg-rose-500/10 text-rose-200"
          }`}
        >
          {banner.kind === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Admin Section Switcher */}
      <div className="mt-5 flex flex-wrap gap-2 pb-1">
        {(
          [
            {
              id: "live",
              label: "0. Live Auction Console",
              icon: Gavel,
            },
            {
              id: "seed",
              label: "1. Seed & Bulk Import",
              icon: Database,
            },
            {
              id: "players",
              label: `2. Players & Photos (${players.length})`,
              icon: UserCheck,
            },
            {
              id: "squads",
              label: `3. Purses & Retained Squads (${teams.length})`,
              icon: Users,
            },
            {
              id: "roster_ops",
              label: `4. Trades & Injury Replacements`,
              icon: ArrowLeftRight,
            },
            {
              id: "season",
              label: `Season & Points Table (${matches.length})`,
              icon: Calendar,
            },
            {
              id: "news",
              label: `News & Alerts (${newsItems.length})`,
              icon: Newspaper,
            },
            {
              id: "logos",
              label: "5. Team Logos",
              icon: Shield,
            },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition sm:min-h-0 sm:px-3.5 sm:text-sm ${
                active
                  ? "border-amber-500/60 bg-amber-500/15 text-amber-300"
                  : "border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-700 hover:text-slate-200"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* SECTION 0: LIVE AUCTION CONSOLE */}
      {section === "live" && (
        <AdminAuctionConsole
          teams={teams}
          players={players}
          liveState={liveState}
          tradeBanner={tradeBanner}
          activityItems={activityItems}
          onNotice={setBanner}
          onLocalTrumpetTriggered={handleLocalTrumpetTriggered}
        />
      )}

      {/* SECTION 1: SEED & BULK JSON IMPORT */}
      {section === "seed" && (
        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Seed 10 Franchises */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-5 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md">
            <h2 className="text-base font-bold text-white">
              Seed 10 Franchises &amp; Reset Stage
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              Writes all 10 IPL 2027 franchises (LSG, KKR, SRH, DC, MI, CSK, RR,
              PBKS, RCB, GT) with exact starting purses &amp; slot limits, resets{" "}
              <code>auction_state/live</code> to <code>WAITING</code>, and logs a
              system event.
            </p>

            {!confirmSeed ? (
              <button
                type="button"
                onClick={() => setConfirmSeed(true)}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
              >
                <Database className="h-4 w-4" />
                Seed 10 Franchises &amp; Reset Stage
              </button>
            ) : (
              <div className="mt-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
                <p className="text-xs font-semibold text-amber-200">
                  Confirm reset? This overwrites the 10 team docs (including
                  squads) and sets the stage to WAITING.
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={handleSeedFranchises}
                    className="rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    {seeding ? "Seeding..." : "Confirm & Seed"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmSeed(false)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Bulk JSON Importer */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-5 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileJson className="h-4 w-4 text-sky-400" />
                <h2 className="text-base font-bold text-white">
                  Bulk Import Players (JSON or iplt20.com Table)
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setRawJson(JSON.stringify(ipl2027Players, null, 2))
                  }
                  className="rounded-lg border border-amber-500/50 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-300 transition hover:bg-amber-500/25"
                >
                  Load Full IPL 2027 Pool ({ipl2027Players.length} Players)
                </button>
                <button
                  type="button"
                  onClick={() => setRawJson(SAMPLE_PLAYER_JSON)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:border-slate-600"
                >
                  Load Sample
                </button>
                <label className="cursor-pointer rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/20">
                  Upload .json
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleJsonFileUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <p className="mt-1.5 text-xs text-slate-400">
              Load the 289-player seed JSON, paste a custom JSON array, or paste
              rows directly from <code>iplt20.com/auction/2027/to-be-auctioned</code>{" "}
              (Rank, Player Name, Role, ₹X Cr).
            </p>

            <textarea
              rows={8}
              value={rawJson}
              onChange={(e) => setRawJson(e.target.value)}
              placeholder='[{"srNo":1,"setNo":1,"setCode":"M1","name":"Player Name","country":"India","role":"Batter","basePriceLakh":200}]'
              className="mt-3 w-full rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-slate-200 placeholder:text-slate-600 focus:border-sky-500/60 focus:outline-none"
            />

            <button
              type="button"
              disabled={importing || !rawJson.trim()}
              onClick={handleBulkImport}
              className="mt-3 inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {importing ? "Importing..." : "Import Players to Firestore"}
            </button>
          </div>
        </div>
      )}

      {/* SECTION 2: SINGLE PLAYER ADD/EDIT + POOL OPT-IN / OPT-OUT */}
      {section === "players" && (
        <div className="mt-5 space-y-5">
          {/* Add / Edit Single Player Form */}
          <form
            onSubmit={handleSavePlayer}
            className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-5 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-white">
                {editingPlayerId
                  ? `Edit Player: ${playerForm.name}`
                  : "Quick Add Single Player"}
              </h2>
              {editingPlayerId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingPlayerId(null);
                    setPlayerForm(emptyPlayerForm(players.length + 1));
                  }}
                  className="text-xs font-semibold text-slate-400 hover:text-white"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="text-[11px] font-semibold text-slate-400">
                  Player Name *
                </label>
                <input
                  type="text"
                  required
                  value={playerForm.name}
                  onChange={(e) =>
                    setPlayerForm((p) => ({ ...p, name: e.target.value }))
                  }
                  placeholder="e.g. Ben Stokes"
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400">
                  Country
                </label>
                <input
                  type="text"
                  value={playerForm.country}
                  onChange={(e) => {
                    const country = e.target.value;
                    setPlayerForm((p) => ({
                      ...p,
                      country,
                      overseas: country.trim().toLowerCase() !== "india",
                    }));
                  }}
                  placeholder="India"
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400">
                  Role
                </label>
                <select
                  value={playerForm.role}
                  onChange={(e) =>
                    setPlayerForm((p) => ({
                      ...p,
                      role: e.target.value as PlayerRole,
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                >
                  {PLAYER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400">
                  Base Price (Lakhs) —{" "}
                  <span className="text-emerald-400">
                    {formatRupeesFromLakh(playerForm.basePriceLakh)}
                  </span>
                </label>
                <input
                  type="number"
                  min={0}
                  value={playerForm.basePriceLakh}
                  onChange={(e) =>
                    setPlayerForm((p) => ({
                      ...p,
                      basePriceLakh: Number(e.target.value),
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-slate-400">
                    Sr No
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={playerForm.srNo}
                    onChange={(e) =>
                      setPlayerForm((p) => ({
                        ...p,
                        srNo: Number(e.target.value),
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-400">
                    Set No
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={playerForm.setNo}
                    onChange={(e) =>
                      setPlayerForm((p) => ({
                        ...p,
                        setNo: Number(e.target.value),
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-400">
                    Set Code
                  </label>
                  <input
                    type="text"
                    value={playerForm.setCode}
                    onChange={(e) =>
                      setPlayerForm((p) => ({ ...p, setCode: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400">
                  Availability Tag
                </label>
                <select
                  value={playerForm.availabilityTag}
                  onChange={(e) =>
                    setPlayerForm((p) => ({
                      ...p,
                      availabilityTag: e.target.value as AvailabilityTag,
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                >
                  {AVAILABILITY_TAGS.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400">
                  Availability Note
                </label>
                <input
                  type="text"
                  value={playerForm.availabilityNote}
                  onChange={(e) =>
                    setPlayerForm((p) => ({
                      ...p,
                      availabilityNote: e.target.value,
                    }))
                  }
                  placeholder="e.g. Available from May 1"
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400">
                  Image URL (/players/... or https://...)
                </label>
                <input
                  type="text"
                  value={playerForm.imageUrl}
                  onChange={(e) =>
                    setPlayerForm((p) => ({ ...p, imageUrl: e.target.value }))
                  }
                  placeholder="/players/ben-stokes.jpg"
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={playerForm.overseas}
                    onChange={(e) =>
                      setPlayerForm((p) => ({
                        ...p,
                        overseas: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-700 bg-slate-950 accent-sky-500"
                  />
                  Overseas Player
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={playerForm.optedIn}
                    onChange={(e) =>
                      setPlayerForm((p) => ({
                        ...p,
                        optedIn: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-700 bg-slate-950 accent-emerald-500"
                  />
                  Opted-In for Auction
                </label>
              </div>

              <button
                type="submit"
                disabled={savingPlayer}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                {savingPlayer
                  ? "Saving..."
                  : editingPlayerId
                    ? "Save Player Changes"
                    : "Add Player"}
              </button>
            </div>
          </form>

          {/* Player Pool List with Quick Opt-In / Opt-Out & Availability Toggle */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-5 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-bold text-white">
                  Player Pool — Quick Opt-In / Opt-Out &amp; Availability
                </h2>
                <p className="text-xs text-slate-400">
                  Instantly updates Firestore status (<code>UPCOMING</code> /{" "}
                  <code>OPTED_OUT</code>) and logs an activity event.{" "}
                  <span className="font-semibold text-sky-300">
                    ({photoProgress.withPhoto}/{photoProgress.total} with photos)
                  </span>
                </p>
              </div>
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-slate-700">
                  <input
                    type="checkbox"
                    checked={missingPhotoOnly}
                    onChange={(e) => setMissingPhotoOnly(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-900 accent-amber-500"
                  />
                  <span>Missing Photo Only</span>
                </label>
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={poolSearch}
                    onChange={(e) => setPoolSearch(e.target.value)}
                    placeholder="Filter players..."
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 py-2 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-amber-500/60 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {filteredPool.length === 0 ? (
              <p className="mt-6 rounded-xl border border-dashed border-slate-800 py-8 text-center text-xs text-slate-500">
                No players found in pool.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {filteredPool.map((player) => {
                  const isOptedOut =
                    !player.optedIn || player.status === "OPTED_OUT";
                  return (
                    <div
                      key={player.id}
                      className={`flex flex-col gap-3 rounded-xl border p-3.5 lg:flex-row lg:items-center lg:justify-between ${
                        isOptedOut
                          ? "border-rose-500/30 bg-slate-950/50"
                          : "border-slate-800 bg-slate-950/80"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <PlayerAvatar
                          name={player.name}
                          imageUrl={player.imageUrl}
                          role={player.role}
                          overseas={player.overseas}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] text-slate-500">
                              #{player.srNo}
                            </span>
                            <span
                              className={`truncate text-sm font-bold ${
                                isOptedOut
                                  ? "text-slate-400 line-through"
                                  : "text-white"
                              }`}
                            >
                              {player.name}
                            </span>
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                isOptedOut
                                  ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                                  : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                              }`}
                            >
                              {player.status}
                            </span>
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                player.imageUrl?.trim()
                                  ? "border-sky-500/40 bg-sky-500/10 text-sky-300"
                                  : "border-amber-500/35 bg-amber-500/10 text-amber-300"
                              }`}
                            >
                              {player.imageUrl?.trim()
                                ? "Has Photo"
                                : "No Photo"}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-400">
                            {player.setCode} • {player.country} •{" "}
                            {formatRupeesFromLakh(player.basePriceLakh)}
                            {player.availabilityNote
                              ? ` • ${player.availabilityNote}`
                              : ""}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setPhotoTarget({
                              kind: "pool",
                              playerId: player.id,
                              playerName: player.name,
                              currentImageUrl: player.imageUrl,
                              role: player.role,
                              overseas: player.overseas,
                            })
                          }
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1.5 text-[11px] font-bold text-sky-300 transition hover:bg-sky-500/20 sm:min-h-0"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          {player.imageUrl ? "Change Photo" : "Add Photo"}
                        </button>

                        <select
                          aria-label={`Availability for ${player.name}`}
                          value={player.availabilityTag}
                          onChange={(e) =>
                            handlePlayerAvailabilityChange(
                              player,
                              e.target.value as AvailabilityTag
                            )
                          }
                          className="min-h-[44px] rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 focus:border-amber-500/60 focus:outline-none sm:min-h-0"
                        >
                          {AVAILABILITY_TAGS.map((tag) => (
                            <option key={tag} value={tag}>
                              {tag}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() => handleToggleOptIn(player)}
                          className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition sm:min-h-0 ${
                            isOptedOut
                              ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                              : "border-rose-500/50 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                          }`}
                        >
                          {isOptedOut ? (
                            <>
                              <UserCheck className="h-3.5 w-3.5" />
                              Opt-In
                            </>
                          ) : (
                            <>
                              <UserMinus className="h-3.5 w-3.5" />
                              Opt-Out
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => startEditPlayer(player)}
                          title="Edit Player"
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-300 hover:border-slate-700 hover:text-white sm:min-h-0 sm:min-w-0"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeletePlayer(player)}
                          title="Delete Player"
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:border-rose-500/50 hover:text-rose-300 sm:min-h-0 sm:min-w-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 3: TEAM PURSE & RETAINED SQUAD EDITOR */}
      {section === "squads" && (
        <div className="mt-5 space-y-5">
          {teams.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 p-10 text-center text-sm text-slate-400">
              No teams found. Seed all 10 franchises first in the &ldquo;1. Seed
              &amp; Bulk Import&rdquo; tab.
            </div>
          ) : (
            <>
              {/* Franchise Selector Pills */}
              <div className="flex flex-wrap gap-2">
                {teams.map((t) => {
                  const active = selectedTeam?.code === t.code;
                  return (
                    <button
                      key={t.code}
                      type="button"
                      onClick={() => {
                        setSelectedTeamCode(t.code);
                        setTeamMetaDraft(null);
                        setEditingSquadPlayerId(null);
                        setSquadForm(emptySquadForm());
                      }}
                      className={`rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                        active
                          ? "border-amber-400 bg-amber-500/20 text-white shadow"
                          : "border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                      }`}
                    >
                      {t.shortName} • {formatRupeesFromLakh(t.purseRemainingLakh)}
                    </button>
                  );
                })}
              </div>

              {teams.some(
                (t) =>
                  t.code === "CSK" &&
                  (t.squad.some(
                    (sp) => sp.name.trim().toLowerCase() === "liam livingstone"
                  ) ||
                    (t.purseRemainingLakh === 2805 && t.squad.length <= 19))
              ) && (
                <div className="flex flex-col gap-3 rounded-2xl border border-amber-400/50 bg-amber-500/15 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                      CSK Pre-Auction Retirement Update Ready
                    </div>
                    <p className="mt-0.5 text-xs text-slate-200">
                      Liam Livingstone retired from IPL ahead of the auction.
                      Remove him from CSK&apos;s live squad and set purse to
                      ₹34.05 Cr (7 open slots, 3 overseas slots) while keeping
                      logos and all other teams untouched.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!db) return;
                      try {
                        const res = await syncCskLivingstoneRetirement(db);
                        setTeamMetaDraft(null);
                        setBanner({
                          kind: "success",
                          text: res.updated
                            ? "Synced CSK: removed Liam Livingstone & set purse to ₹34.05 Cr (7 slots, 3 OS)."
                            : "CSK squad and purse are already up to date.",
                        });
                      } catch (err) {
                        setBanner({
                          kind: "error",
                          text:
                            err instanceof Error
                              ? err.message
                              : "Failed to sync CSK.",
                        });
                      }
                    }}
                    className="min-h-[44px] shrink-0 rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 transition hover:bg-amber-300 sm:min-h-0"
                  >
                    Sync CSK Purse (₹34.05 Cr)
                  </button>
                </div>
              )}

              {selectedTeam && (
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                  {/* Purse & Slots Editor */}
                  <form
                    onSubmit={handleSaveTeamMeta}
                    className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5"
                  >
                    <div className="flex items-center gap-3">
                      <TeamLogoBadge
                        code={selectedTeam.shortName}
                        name={selectedTeam.name}
                        logoUrl={selectedTeam.logoUrl}
                        primaryColor={selectedTeam.primaryColor}
                        secondaryColor={selectedTeam.secondaryColor}
                        size="md"
                      />
                      <div>
                        <h2 className="text-base font-bold text-white">
                          {selectedTeam.name}
                        </h2>
                        <p className="text-xs text-slate-400">
                          Purse &amp; Slot Limits
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 space-y-3">
                      <div>
                        <label className="text-[11px] font-semibold text-slate-400">
                          Purse Remaining (Lakhs) —{" "}
                          <span className="text-emerald-400">
                            {formatRupeesFromLakh(purseInput)}
                          </span>
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={purseInput}
                          onChange={(e) =>
                            setTeamMetaDraft({
                              code: selectedTeam.code,
                              purse: Number(e.target.value),
                              slots: slotsInput,
                              osSlots: osSlotsInput,
                            })
                          }
                          className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-400">
                          Open Slots Remaining
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={slotsInput}
                          onChange={(e) =>
                            setTeamMetaDraft({
                              code: selectedTeam.code,
                              purse: purseInput,
                              slots: Number(e.target.value),
                              osSlots: osSlotsInput,
                            })
                          }
                          className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-400">
                          Overseas Slots Remaining
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={osSlotsInput}
                          onChange={(e) =>
                            setTeamMetaDraft({
                              code: selectedTeam.code,
                              purse: purseInput,
                              slots: slotsInput,
                              osSlots: Number(e.target.value),
                            })
                          }
                          className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={savingTeamMeta}
                      className="mt-4 w-full rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
                    >
                      {savingTeamMeta ? "Saving..." : "Save Purse & Slots"}
                    </button>
                  </form>

                  {/* Retained Squad Add / Edit & List */}
                  <div className="space-y-5 lg:col-span-2">
                    <form
                      onSubmit={handleSaveSquadPlayer}
                      className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base font-bold text-white">
                          {editingSquadPlayerId
                            ? `Edit Squad Player: ${squadForm.name}`
                            : `Add Retained / Squad Player to ${selectedTeam.code}`}
                        </h3>
                        {editingSquadPlayerId && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSquadPlayerId(null);
                              setSquadForm(emptySquadForm());
                            }}
                            className="text-xs font-semibold text-slate-400 hover:text-white"
                          >
                            Cancel Edit
                          </button>
                        )}
                      </div>

                      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <label className="text-[11px] font-semibold text-slate-400">
                            Name *
                          </label>
                          <input
                            type="text"
                            required
                            value={squadForm.name}
                            onChange={(e) =>
                              setSquadForm((s) => ({
                                ...s,
                                name: e.target.value,
                              }))
                            }
                            placeholder="e.g. Rishabh Pant"
                            className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-slate-400">
                            Role
                          </label>
                          <select
                            value={squadForm.role}
                            onChange={(e) =>
                              setSquadForm((s) => ({
                                ...s,
                                role: e.target.value as PlayerRole,
                              }))
                            }
                            className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                          >
                            {PLAYER_ROLES.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-slate-400">
                            Country
                          </label>
                          <input
                            type="text"
                            value={squadForm.country}
                            onChange={(e) => {
                              const country = e.target.value;
                              setSquadForm((s) => ({
                                ...s,
                                country,
                                overseas:
                                  country.trim().toLowerCase() !== "india",
                              }));
                            }}
                            className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-slate-400">
                            Price (Lakhs) —{" "}
                            <span className="text-emerald-400">
                              {formatRupeesFromLakh(squadForm.priceLakh)}
                            </span>
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={squadForm.priceLakh}
                            onChange={(e) =>
                              setSquadForm((s) => ({
                                ...s,
                                priceLakh: Number(e.target.value),
                              }))
                            }
                            className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-slate-400">
                            Acquired Type
                          </label>
                          <select
                            value={squadForm.acquiredType}
                            onChange={(e) =>
                              setSquadForm((s) => ({
                                ...s,
                                acquiredType: e.target.value as AcquiredType,
                              }))
                            }
                            className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                          >
                            {ACQUIRED_TYPES.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-slate-400">
                            Availability Tag
                          </label>
                          <select
                            value={squadForm.availabilityTag}
                            onChange={(e) =>
                              setSquadForm((s) => ({
                                ...s,
                                availabilityTag: e.target
                                  .value as AvailabilityTag,
                              }))
                            }
                            className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                          >
                            {AVAILABILITY_TAGS.map((tag) => (
                              <option key={tag} value={tag}>
                                {tag}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-slate-400">
                            Squad Status
                          </label>
                          <select
                            value={squadForm.status}
                            onChange={(e) =>
                              setSquadForm((s) => ({
                                ...s,
                                status: e.target.value as
                                  | "ACTIVE"
                                  | "INJURED"
                                  | "TRADED_OUT",
                              }))
                            }
                            className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                          >
                            <option value="ACTIVE">ACTIVE</option>
                            <option value="INJURED">INJURED</option>
                            <option value="TRADED_OUT">TRADED_OUT</option>
                          </select>
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-slate-400">
                            Availability Note
                          </label>
                          <input
                            type="text"
                            value={squadForm.availabilityNote}
                            onChange={(e) =>
                              setSquadForm((s) => ({
                                ...s,
                                availabilityNote: e.target.value,
                              }))
                            }
                            placeholder="Optional note"
                            className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-slate-400">
                            Image URL
                          </label>
                          <input
                            type="text"
                            value={squadForm.imageUrl}
                            onChange={(e) =>
                              setSquadForm((s) => ({
                                ...s,
                                imageUrl: e.target.value,
                              }))
                            }
                            placeholder="/players/..."
                            className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                        <label className="inline-flex items-center gap-2 text-xs text-slate-300">
                          <input
                            type="checkbox"
                            checked={squadForm.overseas}
                            onChange={(e) =>
                              setSquadForm((s) => ({
                                ...s,
                                overseas: e.target.checked,
                              }))
                            }
                            className="h-4 w-4 rounded border-slate-700 bg-slate-950 accent-sky-500"
                          />
                          Overseas Player
                        </label>

                        <button
                          type="submit"
                          disabled={savingSquad}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                        >
                          <Plus className="h-4 w-4" />
                          {savingSquad
                            ? "Saving..."
                            : editingSquadPlayerId
                              ? "Save Squad Player"
                              : "Add to Squad"}
                        </button>
                      </div>
                    </form>

                    {/* Current Squad List */}
                    <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
                      <h3 className="text-sm font-bold text-white">
                        {selectedTeam.code} Current Squad (
                        {selectedTeam.squad.length})
                      </h3>

                      {selectedTeam.squad.length === 0 ? (
                        <p className="mt-3 rounded-xl border border-dashed border-slate-800 py-6 text-center text-xs text-slate-500">
                          No players in {selectedTeam.code} squad yet.
                        </p>
                      ) : (
                        <div className="mt-3 space-y-2">
                          {selectedTeam.squad.map((sp) => {
                            const tradeInfo = getSquadPlayerTradeInfo(sp);
                            const resolvedPriceLakh =
                              resolveSquadPlayerPriceLakh(sp);
                            return (
                              <div
                                key={sp.id}
                                className="flex flex-col gap-2.5 rounded-xl border border-slate-800 bg-slate-950/75 p-3 sm:flex-row sm:items-center sm:justify-between"
                              >
                                <div className="flex min-w-0 items-center gap-3">
                                  <PlayerAvatar
                                    name={sp.name}
                                    imageUrl={sp.imageUrl}
                                    role={sp.role}
                                    overseas={sp.overseas}
                                    size="sm"
                                  />
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="truncate text-sm font-bold text-white">
                                        {sp.name}
                                      </span>
                                      {selectedTeam.captainId === sp.id &&
                                        sp.status === "ACTIVE" && (
                                          <span className="rounded border border-amber-400/60 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-black uppercase text-amber-300">
                                            C
                                          </span>
                                        )}
                                      {selectedTeam.viceCaptainId === sp.id &&
                                        sp.status === "ACTIVE" && (
                                          <span className="rounded border border-sky-400/60 bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-black uppercase text-sky-300">
                                            VC
                                          </span>
                                        )}
                                      <span className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                                        {sp.acquiredType}
                                      </span>
                                      <span
                                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                          sp.imageUrl?.trim()
                                            ? "border-sky-500/40 bg-sky-500/10 text-sky-300"
                                            : "border-amber-500/35 bg-amber-500/10 text-amber-300"
                                        }`}
                                      >
                                        {sp.imageUrl?.trim()
                                          ? "Has Photo"
                                          : "No Photo"}
                                      </span>
                                    </div>

                                    {/* Unmistakable status / acquisition subtitle directly beneath player name */}
                                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                                      {sp.status === "INJURED" && (
                                        <span className="rounded border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                                          Ruled Out (Injured)
                                        </span>
                                      )}
                                      {sp.status === "TRADED_OUT" && (
                                        <span className="rounded border border-slate-600/60 bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                                          Traded Out
                                        </span>
                                      )}
                                      {tradeInfo.isTraded && (
                                        <span className="rounded border border-indigo-500/40 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-bold text-indigo-300">
                                          {tradeInfo.label}
                                        </span>
                                      )}
                                      {!tradeInfo.isTraded &&
                                        sp.acquiredType === "REPLACEMENT" && (
                                          <span className="rounded border border-cyan-500/40 bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-bold text-cyan-200">
                                            Replaced
                                            {sp.replacedPlayerName
                                              ? ` • In for ${sp.replacedPlayerName}`
                                              : ""}
                                          </span>
                                        )}
                                      {!tradeInfo.isTraded &&
                                        sp.acquiredType === "AUCTION" &&
                                        resolvedPriceLakh > 0 && (
                                          <span className="rounded border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                            Bought this season for{" "}
                                            {formatRupeesFromLakh(
                                              resolvedPriceLakh
                                            )}
                                          </span>
                                        )}
                                      {!tradeInfo.isTraded &&
                                        (sp.acquiredType === "RETAINED" ||
                                          sp.isRetained) &&
                                        sp.status === "ACTIVE" && (
                                          <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                                            Retained
                                          </span>
                                        )}
                                    </div>

                                    <div className="mt-0.5 text-[11px] text-slate-400">
                                      {sp.country} • {sp.role}
                                      {resolvedPriceLakh > 0
                                        ? ` • ${formatRupeesFromLakh(resolvedPriceLakh)}`
                                        : ""}
                                      {sp.availabilityNote
                                        ? ` • ${sp.availabilityNote}`
                                        : sp.replacementNote &&
                                            sp.acquiredType !== "REPLACEMENT" &&
                                            !tradeInfo.isTraded
                                          ? ` • ${sp.replacementNote}`
                                          : ""}
                                    </div>
                                  </div>
                                </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPhotoTarget({
                                      kind: "squad",
                                      playerId: sp.id,
                                      playerName: sp.name,
                                      currentImageUrl: sp.imageUrl,
                                      teamCode: selectedTeam.code,
                                      role: sp.role,
                                      overseas: sp.overseas,
                                    })
                                  }
                                  className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1.5 text-[11px] font-bold text-sky-300 transition hover:bg-sky-500/20 sm:min-h-0 sm:px-2 sm:py-1"
                                >
                                  <Camera className="h-3 w-3" />
                                  {sp.imageUrl ? "Change Photo" : "Add Photo"}
                                </button>

                                <select
                                  aria-label={`Availability for ${sp.name}`}
                                  value={sp.availabilityTag ?? "AVAILABLE"}
                                  onChange={(e) =>
                                    handleSquadAvailabilityChange(
                                      sp,
                                      e.target.value as AvailabilityTag
                                    )
                                  }
                                  className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-200 focus:border-amber-500/60 focus:outline-none"
                                >
                                  {AVAILABILITY_TAGS.map((tag) => (
                                    <option key={tag} value={tag}>
                                      {tag}
                                    </option>
                                  ))}
                                </select>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingSquadPlayerId(sp.id);
                                    setSquadForm({
                                      id: sp.id,
                                      name: sp.name,
                                      role: sp.role,
                                      country: sp.country,
                                      overseas: sp.overseas,
                                      priceLakh: sp.priceLakh,
                                      acquiredType: sp.acquiredType,
                                      imageUrl: sp.imageUrl ?? "",
                                      status: sp.status,
                                      availabilityTag:
                                        sp.availabilityTag ?? "AVAILABLE",
                                      availabilityNote:
                                        sp.availabilityNote ?? "",
                                      replacementNote: sp.replacementNote ?? "",
                                      tradedFromTeam: sp.tradedFromTeam ?? "",
                                    });
                                  }}
                                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-300 hover:border-slate-700 hover:text-white sm:min-h-0 sm:min-w-0"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleRemoveSquadPlayer(sp)}
                                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:border-rose-500/50 hover:text-rose-300 sm:min-h-0 sm:min-w-0"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {selectedTeam && (
                <AdminSupportStaffPanel
                  teams={teams}
                  selectedTeamCode={selectedTeam.code}
                  showTeamSelector={false}
                  onNotice={setBanner}
                />
              )}
            </>
          )}
        </div>
      )}

      {/* SECTION 4: TRADES & INJURY REPLACEMENTS */}
      {section === "roster_ops" && (
        <AdminRosterOps
          teams={teams}
          players={players}
          transactions={rosterTransactions}
          tradeBanner={tradeBanner}
          onNotice={setBanner}
        />
      )}

      {/* SECTION: SEASON SCHEDULE, SCORES & POINTS TABLE */}
      {section === "season" && (
        <AdminSeasonCenter
          teams={teams}
          matches={matches}
          onNotice={setBanner}
        />
      )}

      {/* SECTION: NEWS & ALERTS DESK */}
      {section === "news" && (
        <AdminNewsDesk newsItems={newsItems} onNotice={setBanner} />
      )}

      {/* SECTION 5: TEAM LOGOS MANAGER */}
      {section === "logos" && (
        <AdminTeamLogosPanel teams={teams} onNotice={setBanner} />
      )}

      <LiveAddPlayerModal
        isOpen={liveAddOpen}
        nextSrNo={
          players.length > 0
            ? Math.max(...players.map((p) => p.srNo || 0)) + 1
            : 1
        }
        onClose={() => setLiveAddOpen(false)}
        onAdded={(added) =>
          setBanner({
            kind: "success",
            text: `Added ${added.name} on the fly to ${added.setCode}.`,
          })
        }
      />

      <PhotoUploadModal
        isOpen={Boolean(photoTarget)}
        target={photoTarget}
        onClose={() => setPhotoTarget(null)}
        onSaved={() =>
          setBanner({
            kind: "success",
            text: `Saved photo for ${photoTarget?.playerName ?? "player"} to Firestore.`,
          })
        }
      />
    </div>
  );
}
