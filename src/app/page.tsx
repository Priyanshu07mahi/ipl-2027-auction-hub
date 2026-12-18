"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Award,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  FileDown,
  Filter,
  Flame,
  Globe,
  Layers,
  LayoutDashboard,
  Loader2,
  Newspaper,
  Radio,
  Search,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Trophy,
  Users,
  Wallet,
} from "lucide-react";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import {
  formatRupeesFromLakh,
  getSetDisplayLabel,
  getSquadPlayerTradeInfo,
} from "@/lib/formatters";
import { exportAllTeamsSquadsPdf } from "@/lib/squadPdfExport";
import {
  formatInningsShort,
  MATCH_STAGE_LABEL,
} from "@/lib/seasonEngine";
import { playIplTrumpetCue } from "@/lib/soundEffects";
import { sanitizeTeamLeadership } from "@/lib/auctionEngine";
import {
  isIndiaCricketMatch,
  resolveEffectiveMatchStatus,
} from "@/lib/matchesEngine";
import { CricketMatchDoc } from "@/types/matches";
import {
  ActivityItem,
  AuctionPlayer,
  AuctionPlayerStatus,
  AvailabilityTag,
  LiveAuctionDoc,
  MatchDoc,
  NewsItem,
  PlayerRole,
  RosterTransaction,
  TeamDoc,
  TradeBannerDoc,
} from "@/types/ipl";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { TeamLogoBadge } from "@/components/TeamLogoBadge";
import { TeamSquadCard } from "@/components/TeamSquadCard";
import { LiveAuctionStage } from "@/components/LiveAuctionStage";
import { NEWS_CATEGORY_META } from "@/components/AdminNewsDesk";
import { PointsTableView } from "@/components/PointsTableView";
import { PlayoffsBracketView } from "@/components/PlayoffsBracketView";
import {
  HammerCelebrationEvent,
  HammerCelebrationOverlay,
} from "@/components/HammerCelebrationOverlay";
import { BreakCountdownOverlay } from "@/components/BreakCountdownOverlay";
import { AuctionStartOverlay } from "@/components/AuctionStartOverlay";
import { AcceleratedStartOverlay } from "@/components/AcceleratedStartOverlay";
import { TradeSpotlightBanner } from "@/components/TradeSpotlightBanner";
import { SeasonCountdownBanner } from "@/components/SeasonCountdownBanner";
import { PortalNavMenu, PortalNavTarget } from "@/components/PortalNavMenu";

type PublicTab =
  | "overview"
  | "schedule"
  | "points"
  | "news"
  | "sets"
  | "teams"
  | "players"
  | "roster_ops"
  | "feed";

type NewsFilterOption =
  | "ALL"
  | "TRADE_ALERT"
  | "REPLACEMENT_ALERT"
  | "MATCH_RESULT"
  | "UPDATES";

const AVAILABILITY_META: Record<
  AvailabilityTag,
  { label: string; className: string }
> = {
  AVAILABLE: {
    label: "Available",
    className: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  },
  PARTIAL: {
    label: "Partial",
    className: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  },
  UNCERTAIN: {
    label: "Uncertain",
    className: "border-orange-500/40 bg-orange-500/15 text-orange-300",
  },
  LATE_ADDITION: {
    label: "Late Addition",
    className: "border-cyan-500/40 bg-cyan-500/15 text-cyan-300",
  },
};

const PLAYER_STATUS_META: Record<
  AuctionPlayerStatus,
  { label: string; className: string }
> = {
  UPCOMING: {
    label: "UPCOMING",
    className: "border-slate-700 bg-slate-800/80 text-slate-200",
  },
  LIVE: {
    label: "ON STAGE",
    className: "border-amber-500/50 bg-amber-500/20 text-amber-300",
  },
  SOLD: {
    label: "SOLD",
    className: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  },
  UNSOLD: {
    label: "UNSOLD",
    className: "border-slate-600 bg-slate-800/60 text-slate-400",
  },
  OPTED_OUT: {
    label: "OPTED OUT",
    className: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  },
};

function formatTimeAgo(timestamp: number): string {
  if (!timestamp) return "Just now";
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(timestamp).toLocaleDateString();
}

export default function HomePage() {
  const configured = isFirebaseConfigured();

  const [activeTab, setActiveTab] = useState<PublicTab>("overview");
  const [liveState, setLiveState] = useState<LiveAuctionDoc | null>(null);
  const [teams, setTeams] = useState<TeamDoc[]>([]);
  const [players, setPlayers] = useState<AuctionPlayer[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [rosterTransactions, setRosterTransactions] = useState<
    RosterTransaction[]
  >([]);
  const [newsItems, setNewsItems] = useState<NewsItem[]>([]);
  const [newsFilter, setNewsFilter] = useState<NewsFilterOption>("ALL");
  const [matches, setMatches] = useState<MatchDoc[]>([]);
  const [scheduleFilter, setScheduleFilter] = useState<
    "ALL" | "LIVE" | "UPCOMING" | "RESULTS"
  >("ALL");
  const [scheduleTeamFilter, setScheduleTeamFilter] = useState<string>("ALL");

  // Squads search & filter + PDF export state
  const [squadSearch, setSquadSearch] = useState("");
  const [squadStatusFilter, setSquadStatusFilter] = useState<
    "ALL" | "AUCTION" | "RETAINED" | "TRADED" | "REPLACEMENT" | "INJURED"
  >("ALL");
  const [squadRoleFilter, setSquadRoleFilter] = useState<
    "ALL" | "Batter" | "Bowler" | "All-Rounder" | "Wicketkeeper"
  >("ALL");
  const [exportingAllPdf, setExportingAllPdf] = useState(false);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);
  const [listenerError, setListenerError] = useState<string | null>(null);

  // Player pool filters
  const [searchQuery, setSearchQuery] = useState("");
  const [setFilter, setSetFilter] = useState<string>("ALL");
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [availabilityFilter, setAvailabilityFilter] = useState<string>("ALL");
  const [expandedSets, setExpandedSets] = useState<Record<number, boolean>>({
    1: true,
    2: true,
    3: true,
    4: true,
    5: true,
  });
  const [showAllTopBuys, setShowAllTopBuys] = useState(false);
  const [hammerEvent, setHammerEvent] =
    useState<HammerCelebrationEvent | null>(null);
  const [startOverlayAt, setStartOverlayAt] = useState<number | null>(null);
  const [acceleratedOverlayAt, setAcceleratedOverlayAt] = useState<
    number | null
  >(null);
  const [trumpetPlaying, setTrumpetPlaying] = useState(false);
  const [tradeBanner, setTradeBanner] = useState<TradeBannerDoc | null>(null);
  const [bannerNowMs, setBannerNowMs] = useState<number | null>(null);
  const [cricketMatches, setCricketMatches] = useState<CricketMatchDoc[]>([]);
  const [activeOverviewTarget, setActiveOverviewTarget] = useState<
    "home" | "live" | "top-buys"
  >("home");

  const liveStageSectionRef = useRef<HTMLDivElement | null>(null);
  const topBuysSectionRef = useRef<HTMLElement | null>(null);
  const teamsSectionRef = useRef<HTMLDivElement | null>(null);
  const scheduleSectionRef = useRef<HTMLDivElement | null>(null);
  const newsSectionRef = useRef<HTMLDivElement | null>(null);
  const pointsSectionRef = useRef<HTMLDivElement | null>(null);
  const feedSectionRef = useRef<HTMLDivElement | null>(null);
  const setsSectionRef = useRef<HTMLDivElement | null>(null);
  const playersSectionRef = useRef<HTMLDivElement | null>(null);
  const rosterOpsSectionRef = useRef<HTMLDivElement | null>(null);
  const hasInitialLiveSnapshotRef = useRef(false);
  const lastHandledHammerKeyRef = useRef<string | null>(null);
  const lastHandledStartAtRef = useRef<number | null>(null);
  const lastHandledAcceleratedAtRef = useRef<number | null>(null);
  const lastHandledTrumpetIdRef = useRef<string | null>(null);

  const handleDismissHammer = useCallback(() => {
    setHammerEvent(null);
  }, []);
  const handleDismissStartOverlay = useCallback(() => {
    setStartOverlayAt(null);
  }, []);
  const handleDismissAcceleratedOverlay = useCallback(() => {
    setAcceleratedOverlayAt(null);
  }, []);

  useEffect(() => {
    if (!configured || !db) return;

    const unsubLive = onSnapshot(
      doc(db, "auction_state", "live"),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as LiveAuctionDoc;
          setLiveState(data);

          const isResolved =
            Boolean(data.playerId) &&
            (data.status === "SOLD" || data.status === "UNSOLD");
          const hammerKey = isResolved
            ? `${data.playerId}-${data.status}-${data.updatedAt}`
            : null;
          const startedAt =
            typeof data.auctionStartedAt === "number" &&
            data.auctionStartedAt > 0
              ? data.auctionStartedAt
              : null;
          const acceleratedAt =
            typeof data.acceleratedStartedAt === "number" &&
            data.acceleratedStartedAt > 0
              ? data.acceleratedStartedAt
              : null;
          const trumpetId = data.trumpetCue?.id ?? null;

          if (!hasInitialLiveSnapshotRef.current) {
            hasInitialLiveSnapshotRef.current = true;
            if (hammerKey) {
              lastHandledHammerKeyRef.current = hammerKey;
            }
            if (startedAt) {
              lastHandledStartAtRef.current = startedAt;
            }
            if (acceleratedAt) {
              lastHandledAcceleratedAtRef.current = acceleratedAt;
            }
            if (trumpetId) {
              lastHandledTrumpetIdRef.current = trumpetId;
            }
          } else {
            if (hammerKey && lastHandledHammerKeyRef.current !== hammerKey) {
              lastHandledHammerKeyRef.current = hammerKey;
              setHammerEvent({ key: hammerKey, liveState: data });
            }
            if (startedAt && lastHandledStartAtRef.current !== startedAt) {
              lastHandledStartAtRef.current = startedAt;
              setStartOverlayAt(startedAt);
            }
            if (
              acceleratedAt &&
              lastHandledAcceleratedAtRef.current !== acceleratedAt
            ) {
              lastHandledAcceleratedAtRef.current = acceleratedAt;
              setAcceleratedOverlayAt(acceleratedAt);
            }
            if (trumpetId && lastHandledTrumpetIdRef.current !== trumpetId) {
              lastHandledTrumpetIdRef.current = trumpetId;
              playIplTrumpetCue({
                onPlay: () => setTrumpetPlaying(true),
                onEnded: () => setTrumpetPlaying(false),
              });
            }
          }
        } else {
          hasInitialLiveSnapshotRef.current = true;
          setLiveState(null);
        }
        setListenerError(null);
      },
      (err) => setListenerError(err.message)
    );

    const unsubTeams = onSnapshot(
      collection(db, "teams"),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as TeamDoc);
        list.sort((a, b) => b.purseRemainingLakh - a.purseRemainingLakh);
        setTeams(list);
      },
      (err) => setListenerError(err.message)
    );

    const unsubPlayers = onSnapshot(
      collection(db, "players"),
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as AuctionPlayer),
          id: d.id,
        }));
        list.sort((a, b) => a.srNo - b.srNo || a.name.localeCompare(b.name));
        setPlayers(list);
      },
      (err) => setListenerError(err.message)
    );

    const feedQuery = query(
      collection(db, "activity_feed"),
      orderBy("createdAt", "desc"),
      limit(50)
    );
    const unsubFeed = onSnapshot(
      feedQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as ActivityItem),
          id: d.id,
        }));
        setActivity(list);
      },
      (err) => setListenerError(err.message)
    );

    const rosterTxQuery = query(
      collection(db, "roster_transactions"),
      orderBy("createdAt", "desc"),
      limit(50)
    );
    const unsubRoster = onSnapshot(
      rosterTxQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as RosterTransaction),
          id: d.id,
        }));
        setRosterTransactions(list);
      },
      (err) => setListenerError(err.message)
    );

    const newsQuery = query(
      collection(db, "news_feed"),
      orderBy("createdAt", "desc"),
      limit(60)
    );
    const unsubNews = onSnapshot(
      newsQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as NewsItem),
          id: d.id,
        }));
        setNewsItems(list);
      },
      (err) => setListenerError(err.message)
    );

    const matchesQuery = query(
      collection(db, "matches"),
      orderBy("matchNo", "asc")
    );
    const unsubMatches = onSnapshot(
      matchesQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as MatchDoc),
          id: d.id,
        }));
        setMatches(list);
      },
      (err) => setListenerError(err.message)
    );

    const unsubTradeBanner = onSnapshot(
      doc(db, "trade_banner", "active"),
      (snap) => {
        if (snap.exists()) {
          setTradeBanner(snap.data() as TradeBannerDoc);
          setBannerNowMs(Date.now());
        } else {
          setTradeBanner(null);
        }
      },
      () => {
        setTradeBanner(null);
      }
    );

    const unsubCricketMatches = onSnapshot(
      collection(db, "cricket_matches"),
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as CricketMatchDoc),
          id: d.id,
        }));
        setCricketMatches(list);
      },
      () => setCricketMatches([])
    );

    return () => {
      unsubLive();
      unsubTeams();
      unsubPlayers();
      unsubFeed();
      unsubRoster();
      unsubNews();
      unsubMatches();
      unsubTradeBanner();
      unsubCricketMatches();
    };
  }, [configured]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab");
    const validTabs: PublicTab[] = [
      "overview",
      "schedule",
      "points",
      "news",
      "sets",
      "teams",
      "players",
      "roster_ops",
      "feed",
    ];
    if (tabParam && validTabs.includes(tabParam as PublicTab)) {
      const targetTab = tabParam as PublicTab;
      const t = window.setTimeout(() => {
        setActiveTab(targetTab);
      }, 0);
      return () => window.clearTimeout(t);
    }
  }, []);

  useEffect(() => {
    const initTimer = window.setTimeout(() => {
      setBannerNowMs(Date.now());
    }, 0);
    const interval = window.setInterval(() => {
      setBannerNowMs(Date.now());
    }, 30_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, []);

  const auctionFeed = useMemo(
    () =>
      activity.filter(
        (item) =>
          item.type === "SOLD" ||
          item.type === "UNSOLD" ||
          item.type === "WELCOME"
      ),
    [activity]
  );

  const visibleRosterTransactions = useMemo(
    () => rosterTransactions.filter((tx) => !tx.revoked),
    [rosterTransactions]
  );

  const filteredNews = useMemo(() => {
    if (newsFilter === "ALL") return newsItems;
    if (newsFilter === "UPDATES") {
      return newsItems.filter(
        (item) =>
          item.category === "IPL_UPDATE" || item.category === "ADMIN_NOTE"
      );
    }
    return newsItems.filter((item) => item.category === newsFilter);
  }, [newsItems, newsFilter]);

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (scheduleFilter === "LIVE" && m.status !== "LIVE") return false;
      if (scheduleFilter === "UPCOMING" && m.status !== "UPCOMING") return false;
      if (
        scheduleFilter === "RESULTS" &&
        m.status !== "COMPLETED" &&
        m.status !== "ABANDONED"
      ) {
        return false;
      }
      if (
        scheduleTeamFilter !== "ALL" &&
        m.teamACode !== scheduleTeamFilter &&
        m.teamBCode !== scheduleTeamFilter
      ) {
        return false;
      }
      return true;
    });
  }, [matches, scheduleFilter, scheduleTeamFilter]);

  const setOptions = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of players) {
      if (!map.has(p.setCode)) {
        map.set(p.setCode, p.setNo);
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
      .map(([code]) => code);
  }, [players]);

  const filteredPlayers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return players.filter((p) => {
      if (setFilter !== "ALL" && p.setCode !== setFilter) return false;
      if (roleFilter !== "ALL" && p.role !== (roleFilter as PlayerRole))
        return false;
      if (
        statusFilter !== "ALL" &&
        p.status !== (statusFilter as AuctionPlayerStatus)
      )
        return false;
      if (
        availabilityFilter !== "ALL" &&
        p.availabilityTag !== (availabilityFilter as AvailabilityTag)
      )
        return false;
      if (q) {
        const hay = `${p.name} ${p.country} ${p.setCode} ${p.role} ${p.availabilityNote ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    players,
    searchQuery,
    setFilter,
    roleFilter,
    statusFilter,
    availabilityFilter,
  ]);

  const stats = useMemo(() => {
    const optedInCount = players.filter(
      (p) => p.optedIn && p.status !== "OPTED_OUT"
    ).length;
    const optedOutCount = players.filter(
      (p) => !p.optedIn || p.status === "OPTED_OUT"
    ).length;
    const specialAvailabilityCount = players.filter(
      (p) => p.availabilityTag !== "AVAILABLE"
    ).length;
    const totalPurseLakh = teams.reduce(
      (sum, t) => sum + (t.purseRemainingLakh || 0),
      0
    );
    return {
      optedInCount,
      optedOutCount,
      specialAvailabilityCount,
      totalPurseLakh,
    };
  }, [players, teams]);

  const groupedSets = useMemo(() => {
    const bySet = new Map<
      number,
      { setNo: number; setCode: string; players: AuctionPlayer[] }
    >();
    const sorted = [...players].sort(
      (a, b) =>
        a.setNo - b.setNo || a.srNo - b.srNo || a.name.localeCompare(b.name)
    );
    for (const p of sorted) {
      let bucket = bySet.get(p.setNo);
      if (!bucket) {
        bucket = { setNo: p.setNo, setCode: p.setCode, players: [] };
        bySet.set(p.setNo, bucket);
      }
      bucket.players.push(p);
    }

    return Array.from(bySet.values()).map((bucket) => {
      const soldCount = bucket.players.filter((p) => p.status === "SOLD").length;
      const unsoldCount = bucket.players.filter(
        (p) => p.status === "UNSOLD"
      ).length;
      const optedOutCount = bucket.players.filter(
        (p) => !p.optedIn || p.status === "OPTED_OUT"
      ).length;
      const remainingCount = bucket.players.filter(
        (p) => p.optedIn && (p.status === "UPCOMING" || p.status === "LIVE")
      ).length;
      const activeTotal = Math.max(1, bucket.players.length - optedOutCount);
      const completedPct = Math.round(
        ((soldCount + unsoldCount) / activeTotal) * 100
      );

      return {
        ...bucket,
        label: getSetDisplayLabel(bucket.setNo, bucket.setCode),
        soldCount,
        unsoldCount,
        optedOutCount,
        remainingCount,
        completedPct,
      };
    });
  }, [players]);

  const topAuctionBuys = useMemo(() => {
    const teamMap = new Map(teams.map((t) => [t.code, t]));
    const buyMap = new Map<
      string,
      {
        id: string;
        name: string;
        role: PlayerRole;
        setCode: string;
        imageUrl: string;
        overseas: boolean;
        teamCode: string;
        teamName: string;
        logoUrl?: string | null;
        primaryColor: string;
        secondaryColor: string;
        priceLakh: number;
      }
    >();

    for (const p of players) {
      if (
        p.status === "SOLD" &&
        p.soldTo &&
        typeof p.soldPriceLakh === "number" &&
        p.soldPriceLakh > 0
      ) {
        const team = teamMap.get(p.soldTo);
        buyMap.set(p.id, {
          id: p.id,
          name: p.name,
          role: p.role,
          setCode: p.setCode,
          imageUrl: p.imageUrl,
          overseas: p.overseas,
          teamCode: p.soldTo,
          teamName: team?.name ?? p.soldTo,
          logoUrl: team?.logoUrl ?? null,
          primaryColor: team?.primaryColor ?? "#334155",
          secondaryColor: team?.secondaryColor ?? "#1e293b",
          priceLakh: p.soldPriceLakh,
        });
      }
    }

    for (const t of teams) {
      for (const sp of t.squad) {
        if (sp.acquiredType === "AUCTION" && sp.priceLakh > 0) {
          if (!buyMap.has(sp.id)) {
            buyMap.set(sp.id, {
              id: sp.id,
              name: sp.name,
              role: sp.role,
              setCode: "AUCTION",
              imageUrl: sp.imageUrl,
              overseas: sp.overseas,
              teamCode: t.code,
              teamName: t.name,
              logoUrl: t.logoUrl ?? null,
              primaryColor: t.primaryColor,
              secondaryColor: t.secondaryColor,
              priceLakh: sp.priceLakh,
            });
          }
        }
      }
    }

    return Array.from(buyMap.values()).sort(
      (a, b) => b.priceLakh - a.priceLakh || a.name.localeCompare(b.name)
    );
  }, [players, teams]);

  const topBuyByRole = useMemo(() => {
    const findTop = (matchFn: (role: PlayerRole) => boolean) =>
      topAuctionBuys.find((b) => matchFn(b.role)) ?? null;
    return [
      {
        key: "BATSMAN",
        label: "BATSMAN",
        buy: findTop((r) => r === "Batter"),
      },
      {
        key: "BOWLER",
        label: "BOWLER",
        buy: findTop((r) => r === "Fast Bowler" || r === "Spinner"),
      },
      {
        key: "ALL_ROUNDER",
        label: "ALL_ROUNDER",
        buy: findTop((r) => r === "All-Rounder"),
      },
      {
        key: "WK_BATTER",
        label: "WK_BATTER",
        buy: findTop((r) => r === "Wicketkeeper"),
      },
    ];
  }, [topAuctionBuys]);

  const hasSquadFilters =
    squadSearch.trim().length > 0 ||
    squadStatusFilter !== "ALL" ||
    squadRoleFilter !== "ALL";

  const filteredTeamCards = useMemo(() => {
    const q = squadSearch.trim().toLowerCase();
    return teams
      .map((team) => {
        const matchingPlayers = team.squad.filter((sp) => {
          if (q) {
            const hay = `${sp.name} ${sp.country} ${sp.role} ${team.shortName} ${team.name}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          if (squadStatusFilter === "AUCTION") {
            if (sp.acquiredType !== "AUCTION") return false;
          } else if (squadStatusFilter === "RETAINED") {
            if (sp.acquiredType !== "RETAINED") return false;
          } else if (squadStatusFilter === "TRADED") {
            if (!getSquadPlayerTradeInfo(sp).isTraded) return false;
          } else if (squadStatusFilter === "REPLACEMENT") {
            if (sp.acquiredType !== "REPLACEMENT") return false;
          } else if (squadStatusFilter === "INJURED") {
            if (sp.status !== "INJURED") return false;
          }

          if (squadRoleFilter === "Batter" && sp.role !== "Batter") {
            return false;
          } else if (
            squadRoleFilter === "Bowler" &&
            sp.role !== "Fast Bowler" &&
            sp.role !== "Spinner"
          ) {
            return false;
          } else if (
            squadRoleFilter === "All-Rounder" &&
            sp.role !== "All-Rounder"
          ) {
            return false;
          } else if (
            squadRoleFilter === "Wicketkeeper" &&
            sp.role !== "Wicketkeeper"
          ) {
            return false;
          }

          return true;
        });

        return {
          team,
          matchingPlayers,
        };
      })
      .filter((entry) => !hasSquadFilters || entry.matchingPlayers.length > 0);
  }, [teams, squadSearch, squadStatusFilter, squadRoleFilter, hasSquadFilters]);

  function handlePortalNavigate(
    target: PortalNavTarget,
    e?: React.MouseEvent<HTMLButtonElement>
  ) {
    e?.preventDefault();
    e?.stopPropagation();

    if (target === "home" || target === "auction") {
      setActiveOverviewTarget(target === "auction" ? "live" : "home");
      setActiveTab("overview");
      if (target === "home") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else if (liveStageSectionRef.current) {
        window.requestAnimationFrame(() => {
          window.setTimeout(() => {
            liveStageSectionRef.current?.scrollIntoView({
              behavior: "smooth",
              block: "start",
            });
          }, 60);
        });
      } else {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      return;
    }

    if (target === "matches") {
      return;
    }

    if (target === "live") {
      setActiveOverviewTarget("live");
      setActiveTab("overview");
      window.requestAnimationFrame(() => {
        window.setTimeout(() => {
          liveStageSectionRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }, 60);
      });
      return;
    }

    if (target === "top-buys") {
      setActiveOverviewTarget("top-buys");
      setActiveTab("overview");
      window.requestAnimationFrame(() => {
        window.setTimeout(() => {
          topBuysSectionRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }, 60);
      });
      return;
    }

    if (target === "teams") {
      setSquadSearch("");
      setSquadStatusFilter("ALL");
      setSquadRoleFilter("ALL");
    } else if (target === "schedule") {
      setScheduleFilter("ALL");
      setScheduleTeamFilter("ALL");
    }

    setActiveTab(target);
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        const sectionMap: Record<
          Exclude<
            PortalNavTarget,
            "home" | "live" | "top-buys" | "matches" | "auction"
          >,
          HTMLElement | null
        > = {
          teams: teamsSectionRef.current,
          schedule: scheduleSectionRef.current,
          news: newsSectionRef.current,
          points: pointsSectionRef.current,
          feed: feedSectionRef.current,
          sets: setsSectionRef.current,
          players: playersSectionRef.current,
          roster_ops: rosterOpsSectionRef.current,
        };
        sectionMap[target]?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 60);
    });
  }

  function handleJumpToTab(
    targetTab: "teams" | "schedule",
    e?: React.MouseEvent<HTMLButtonElement>
  ) {
    handlePortalNavigate(targetTab, e);
  }

  async function handleExportAllSquadsPdf() {
    if (teams.length === 0) return;
    setExportingAllPdf(true);
    setPdfNotice(null);
    try {
      await exportAllTeamsSquadsPdf(teams, liveState);
    } catch (err) {
      setPdfNotice(
        err instanceof Error ? err.message : "Failed to generate Squads PDF."
      );
    } finally {
      setExportingAllPdf(false);
    }
  }

  const liveCricketMatchesCount = useMemo(
    () =>
      cricketMatches.filter(
        (m) => resolveEffectiveMatchStatus(m, bannerNowMs) === "LIVE"
      ).length,
    [cricketMatches, bannerNowMs]
  );

  const featuredCricketMatches = useMemo(() => {
    const live = cricketMatches.filter(
      (m) => resolveEffectiveMatchStatus(m, bannerNowMs) === "LIVE"
    );
    const upcoming = cricketMatches
      .filter(
        (m) => resolveEffectiveMatchStatus(m, bannerNowMs) === "UPCOMING"
      )
      .sort((a, b) => {
        const aInd = isIndiaCricketMatch(a) ? 0 : 1;
        const bInd = isIndiaCricketMatch(b) ? 0 : 1;
        if (aInd !== bInd) return aInd - bInd;
        return (a.startTimeMs || 0) - (b.startTimeMs || 0);
      });
    return [...live, ...upcoming].slice(0, 3);
  }, [cricketMatches, bannerNowMs]);

  if (!configured) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-amber-500/40 bg-slate-900/80 p-6 shadow-2xl sm:p-8">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">
                Firebase Configuration Required
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                To connect IPL 2027 Live Hub to real-time Firestore and Admin
                Authentication, copy{" "}
                <code className="rounded bg-slate-800 px-1.5 py-0.5 text-amber-300">
                  .env.example
                </code>{" "}
                to{" "}
                <code className="rounded bg-slate-800 px-1.5 py-0.5 text-amber-300">
                  .env.local
                </code>{" "}
                and fill in your Firebase project credentials.
              </p>
              <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs text-slate-300">
                <div>NEXT_PUBLIC_FIREBASE_API_KEY=...</div>
                <div>NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...</div>
                <div>NEXT_PUBLIC_FIREBASE_PROJECT_ID=...</div>
                <div>NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=...</div>
                <div>NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...</div>
                <div>NEXT_PUBLIC_FIREBASE_APP_ID=...</div>
              </div>
              <p className="mt-4 text-xs text-slate-400">
                After adding <code>.env.local</code>, restart the dev server
                and open{" "}
                <Link
                  href="/admin"
                  className="font-semibold text-amber-400 underline underline-offset-2"
                >
                  /admin
                </Link>{" "}
                to seed all 10 franchises and import the player pool.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isAuctionEnded = liveState?.status === "ENDED";
  const activePortalTarget: PortalNavTarget =
    activeTab === "overview" ? activeOverviewTarget : activeTab;

  return (
    <div
      id="portal-top"
      className="mx-auto max-w-7xl overflow-x-clip px-3 py-4 pb-24 sm:px-6 sm:py-7 md:pb-8"
    >
      {listenerError && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>Firestore sync notice: {listenerError}</span>
        </div>
      )}

      {/* Sleek Sticky Desktop Bar + Mobile Bottom Nav & Drawer */}
      <PortalNavMenu
        mode="auction"
        activeTarget={activePortalTarget}
        isAuctionEnded={isAuctionEnded}
        liveMatchesCount={liveCricketMatchesCount}
        counts={{
          teams: teams.length,
          feed: auctionFeed.length,
          news: newsItems.length,
          matches: matches.length,
          sets: groupedSets.length,
          players: players.length,
          rosterOps: visibleRosterTransactions.length,
        }}
        onNavigate={handlePortalNavigate}
      />

      {/* Live & Upcoming Matches Spotlight Strip */}
      {featuredCricketMatches.length > 0 && (
        <section
          aria-label="Live and upcoming cricket matches strip"
          className="mb-4 rounded-2xl border border-emerald-500/30 bg-slate-900/70 p-3.5 shadow-[0_8px_28px_rgba(0,0,0,0.4)] backdrop-blur-md"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              <span className="text-xs font-black uppercase tracking-wider text-emerald-200">
                Live &amp; Upcoming Matches
              </span>
            </div>
            <Link
              href="/matches"
              className="text-xs font-extrabold text-amber-300 hover:text-amber-200"
            >
              All Matches &amp; Scorecards →
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
            {featuredCricketMatches.map((cm) => {
              const eff = resolveEffectiveMatchStatus(cm, bannerNowMs);
              const isInd = isIndiaCricketMatch(cm);
              const latestInn =
                cm.innings.length > 0
                  ? cm.innings[cm.innings.length - 1]
                  : null;
              return (
                <Link
                  key={cm.id}
                  href={`/matches/${cm.id}`}
                  className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 transition hover:border-emerald-400/50"
                >
                  <div className="flex items-center justify-between gap-1.5 text-[10px]">
                    <span className="truncate font-bold text-slate-400">
                      {cm.seriesName} • {cm.matchTitle}
                    </span>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 font-black uppercase ${
                        eff === "LIVE"
                          ? "bg-rose-500/20 text-rose-300"
                          : isInd
                            ? "bg-sky-500/20 text-sky-200"
                            : "bg-amber-500/15 text-amber-200"
                      }`}
                    >
                      {eff === "LIVE" ? "LIVE" : isInd ? "INDIA" : eff}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-white">
                      {cm.teamACode} vs {cm.teamBCode}
                    </span>
                    <span className="font-mono text-xs font-bold text-emerald-300">
                      {latestInn
                        ? `${latestInn.battingTeamCode} ${latestInn.runs}/${latestInn.wickets} (${latestInn.overs})`
                        : cm.startTimeDisplayIst}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Season Opener Countdown Banner */}
      <SeasonCountdownBanner
        onViewSchedule={(e) => handleJumpToTab("schedule", e)}
      />

      {isAuctionEnded ? (
        <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-indigo-500/40 bg-gradient-to-r from-indigo-500/15 via-slate-900/80 to-emerald-500/10 p-4 shadow-[0_8px_30px_rgba(0,0,0,0.4)] sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/50 bg-indigo-500/20 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-indigo-200">
              AUCTION ENDED
            </div>
            <h1 className="mt-1.5 text-base font-black text-white sm:text-lg">
              IPL 2027 Auction Closed — Final Squads &amp; Results
            </h1>
            <p className="mt-0.5 text-xs text-slate-300">
              Bidding has ended. Browse Top Auction Buys, Squads, Activity Feed,
              News, Points Table, and Match Schedule below.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <button
              type="button"
              onClick={(e) => handleJumpToTab("teams", e)}
              className="min-h-[44px] cursor-pointer rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25 sm:min-h-0"
            >
              View Present Squads
            </button>
            <button
              type="button"
              onClick={(e) => handleJumpToTab("schedule", e)}
              className="min-h-[44px] cursor-pointer rounded-xl border border-sky-400/50 bg-sky-500/15 px-3.5 py-2 text-xs font-bold text-sky-200 transition hover:bg-sky-500/25 sm:min-h-0"
            >
              Upcoming Schedule
            </button>
          </div>
        </div>
      ) : (
        <>
          {trumpetPlaying && (
            <div className="mb-4 flex items-center justify-center">
              <span className="inline-flex animate-pulse items-center gap-1.5 rounded-full border border-amber-400/60 bg-amber-500/20 px-3.5 py-1 text-xs font-extrabold text-amber-200 shadow-[0_0_20px_rgba(245,158,11,0.25)]">
                🎺 IPL Trumpet Playing
              </span>
            </div>
          )}

          {liveState?.auctionPhase === "ACCELERATED" && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-orange-500/45 bg-gradient-to-r from-orange-500/20 via-amber-500/10 to-cyan-500/15 px-4 py-2.5 shadow-[0_0_24px_rgba(249,115,22,0.18)]">
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 animate-pulse text-orange-400" />
                <span className="text-xs font-black uppercase tracking-wider text-orange-200 sm:text-sm">
                  ACCELERATED AUCTION IN PROGRESS
                </span>
              </div>
              <span className="rounded-full border border-orange-400/50 bg-orange-500/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-orange-200">
                Rapid-Fire Round
              </span>
            </div>
          )}

          {/* Break Countdown Overlay (when on scheduled break) */}
          <BreakCountdownOverlay liveState={liveState} />

          {/* Live Broadcast Auction Stage */}
          <div
            ref={liveStageSectionRef}
            id="live-stage-section"
            className="scroll-mt-24 md:scroll-mt-36"
          >
            <LiveAuctionStage
              liveState={liveState}
              teams={teams}
              totalPoolCount={players.length}
              optedInCount={stats.optedInCount}
            />
          </div>

          <HammerCelebrationOverlay
            event={hammerEvent}
            teams={teams}
            onDismiss={handleDismissHammer}
          />

          <AuctionStartOverlay
            startedAt={startOverlayAt}
            onDismiss={handleDismissStartOverlay}
          />

          <AcceleratedStartOverlay
            startedAt={acceleratedOverlayAt}
            onDismiss={handleDismissAcceleratedOverlay}
          />
        </>
      )}

      {/* Live Official Trade Spotlight Banner (auto-expires in 7 days or on next trade) */}
      <TradeSpotlightBanner banner={tradeBanner} nowMs={bannerNowMs} />

      {/* Top Auction Buys Leaderboard */}
      <section
        ref={topBuysSectionRef}
        id="top-buys-section"
        className="mt-4 scroll-mt-24 rounded-2xl border border-amber-500/20 bg-slate-900/65 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md sm:p-5 md:scroll-mt-36"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-white sm:text-base">
              Top Auction Buys
            </h2>
            <span className="rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[11px] font-bold text-amber-300">
              {topAuctionBuys.length} Sold
            </span>
          </div>

          {topAuctionBuys.length > 8 && (
            <button
              type="button"
              onClick={() => setShowAllTopBuys((prev) => !prev)}
              className="text-xs font-semibold text-amber-400 hover:text-amber-300"
            >
              {showAllTopBuys
                ? "Show Top 8"
                : `Show All (${topAuctionBuys.length})`}
            </button>
          )}
        </div>

        {topAuctionBuys.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-slate-800 bg-slate-950/55 px-4 py-5 text-center text-xs text-slate-400">
            No players sold yet. Top auction buys will rank here once the first
            lot closes.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {(showAllTopBuys
              ? topAuctionBuys
              : topAuctionBuys.slice(0, 8)
            ).map((buy, idx) => (
              <div
                key={buy.id}
                className={`flex items-center justify-between gap-2.5 rounded-xl border p-3 transition ${
                  idx === 0
                    ? "border-amber-400/60 bg-amber-500/10"
                    : "border-slate-800/90 bg-slate-950/75"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[11px] font-black ${
                      idx === 0
                        ? "bg-amber-400 text-slate-950"
                        : idx === 1
                          ? "bg-slate-300 text-slate-950"
                          : idx === 2
                            ? "bg-amber-700 text-amber-100"
                            : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    #{idx + 1}
                  </span>
                  <PlayerAvatar
                    name={buy.name}
                    imageUrl={buy.imageUrl}
                    role={buy.role}
                    overseas={buy.overseas}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-white">
                      {buy.name}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {buy.role} • {buy.setCode}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <TeamLogoBadge
                        code={buy.teamCode}
                        name={buy.teamName}
                        logoUrl={buy.logoUrl}
                        primaryColor={buy.primaryColor}
                        secondaryColor={buy.secondaryColor}
                        size="xs"
                      />
                      <span className="truncate text-[10px] font-medium text-slate-300">
                        {buy.teamName}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  <div className="text-xs font-black tabular-nums text-emerald-400 sm:text-sm">
                    {formatRupeesFromLakh(buy.priceLakh)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Top Buy by Role Spotlight */}
        <div className="mt-4 border-t border-slate-800/80 pt-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-300">
              Top Buy by Role Spotlight
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {topBuyByRole.map((slot) => (
              <div
                key={slot.key}
                className="rounded-xl border border-slate-800/90 bg-slate-950/75 p-3"
              >
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                  {slot.label}
                </div>
                {slot.buy ? (
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <PlayerAvatar
                        name={slot.buy.name}
                        imageUrl={slot.buy.imageUrl}
                        role={slot.buy.role}
                        overseas={slot.buy.overseas}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-white">
                          {slot.buy.name}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1">
                          <TeamLogoBadge
                            code={slot.buy.teamCode}
                            name={slot.buy.teamName}
                            logoUrl={slot.buy.logoUrl}
                            primaryColor={slot.buy.primaryColor}
                            secondaryColor={slot.buy.secondaryColor}
                            size="xs"
                          />
                          <span className="truncate text-[10px] text-slate-400">
                            {slot.buy.teamCode}
                          </span>
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 text-xs font-black tabular-nums text-emerald-400">
                      {formatRupeesFromLakh(slot.buy.priceLakh)}
                    </span>
                  </div>
                ) : (
                  <div className="mt-2 text-xs text-slate-500">—</div>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Quick Broadcast KPI Strip + Live Squads PDF Export */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/65 p-3 backdrop-blur-md">
          <div className="text-[11px] font-medium text-slate-400">
            Franchises
          </div>
          <div className="mt-0.5 text-base font-extrabold tabular-nums text-white sm:text-lg">
            {teams.length} / 10
          </div>
        </div>
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/65 p-3 backdrop-blur-md">
          <div className="text-[11px] font-medium text-slate-400">
            Combined Purse
          </div>
          <div className="mt-0.5 text-base font-extrabold tabular-nums text-emerald-400 sm:text-lg">
            {formatRupeesFromLakh(stats.totalPurseLakh)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/65 p-3 backdrop-blur-md">
          <div className="text-[11px] font-medium text-slate-400">
            Pool Opted-In
          </div>
          <div className="mt-0.5 text-base font-extrabold tabular-nums text-sky-400 sm:text-lg">
            {stats.optedInCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/65 p-3 backdrop-blur-md">
          <div className="text-[11px] font-medium text-slate-400">
            Opted-Out / Flags
          </div>
          <div className="mt-0.5 text-base font-extrabold tabular-nums text-amber-400 sm:text-lg">
            {stats.optedOutCount} / {stats.specialAvailabilityCount}
          </div>
        </div>
        <div className="col-span-2 flex items-center sm:col-span-1">
          <button
            type="button"
            disabled={exportingAllPdf || teams.length === 0}
            onClick={handleExportAllSquadsPdf}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-amber-400/60 bg-gradient-to-r from-amber-500/20 to-orange-500/20 px-3 py-2.5 text-xs font-extrabold text-amber-200 shadow-lg transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {exportingAllPdf ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileDown className="h-4 w-4" />
            )}
            <span>
              {exportingAllPdf ? "Generating PDF..." : "Download Squads PDF"}
            </span>
          </button>
        </div>
      </div>

      {pdfNotice && (
        <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {pdfNotice}
        </div>
      )}

      {/* Mobile-friendly navigation tabs */}
      <nav
        aria-label="Dashboard views"
        className="mt-5 flex flex-wrap gap-2 pb-1"
      >
        {(
          [
            {
              id: "overview",
              label: "Overview",
              icon: LayoutDashboard,
            },
            {
              id: "schedule",
              label: `Schedule & Scores (${matches.length})`,
              icon: Calendar,
            },
            {
              id: "points",
              label: "Points Table",
              icon: TrendingUp,
            },
            {
              id: "news",
              label: `News (${newsItems.length})`,
              icon: Newspaper,
            },
            {
              id: "sets",
              label: `Set Tracker (${groupedSets.length})`,
              icon: Layers,
            },
            {
              id: "teams",
              label: `Teams & Squads (${teams.length})`,
              icon: Users,
            },
            {
              id: "players",
              label: `Player Pool (${players.length})`,
              icon: Filter,
            },
            {
              id: "roster_ops",
              label: `Trades & Injuries (${visibleRosterTransactions.length})`,
              icon: ArrowLeftRight,
            },
            {
              id: "feed",
              label: `Live Feed (${auctionFeed.length})`,
              icon: Activity,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.id === "overview") setActiveOverviewTarget("home");
                setActiveTab(tab.id);
              }}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition sm:min-h-0 sm:px-3.5 sm:text-sm ${
                active
                  ? "border-amber-500/60 bg-amber-500/15 text-amber-300 shadow"
                  : "border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-700 hover:text-slate-200"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* TAB: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 backdrop-blur-md shadow-[0_8px_32px_rgba(0,0,0,0.4)] sm:p-5 lg:col-span-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-emerald-400" />
                <h2 className="text-base font-bold text-white">
                  10-Team Purse &amp; Slot Summary
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("teams")}
                className="text-xs font-semibold text-amber-400 hover:text-amber-300"
              >
                Expand Squads →
              </button>
            </div>

            {teams.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
                No teams seeded yet. Sign in at{" "}
                <Link
                  href="/admin"
                  className="font-semibold text-amber-400 underline"
                >
                  /admin
                </Link>{" "}
                and click &ldquo;Seed 10 Franchises &amp; Reset Stage&rdquo;.
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[460px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                      <th className="pb-2.5 font-semibold">Franchise</th>
                      <th className="pb-2.5 text-right font-semibold">
                        Purse Left
                      </th>
                      <th className="pb-2.5 text-right font-semibold">
                        Open Slots
                      </th>
                      <th className="pb-2.5 text-right font-semibold">
                        OS Slots
                      </th>
                      <th className="pb-2.5 text-right font-semibold">Squad</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {teams.map((team) => {
                      const leadership = sanitizeTeamLeadership(
                        team.squad,
                        team.captainId,
                        team.viceCaptainId
                      );
                      return (
                        <tr
                          key={team.code}
                          className="transition hover:bg-slate-800/40"
                        >
                          <td className="py-2.5">
                            <div className="flex items-center gap-2.5">
                              <TeamLogoBadge
                                code={team.shortName}
                                name={team.name}
                                logoUrl={team.logoUrl}
                                primaryColor={team.primaryColor}
                                secondaryColor={team.secondaryColor}
                                size="sm"
                              />
                              <div>
                                <div className="font-semibold text-slate-100">
                                  {team.name}
                                </div>
                                {(leadership.captainPlayer ||
                                  leadership.viceCaptainPlayer) && (
                                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                                    {leadership.captainPlayer && (
                                      <span>
                                        <span className="font-black text-amber-300">
                                          C:
                                        </span>{" "}
                                        {leadership.captainPlayer.name}
                                      </span>
                                    )}
                                    {leadership.viceCaptainPlayer && (
                                      <span>
                                        <span className="font-black text-sky-300">
                                          VC:
                                        </span>{" "}
                                        {leadership.viceCaptainPlayer.name}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 text-right font-bold tabular-nums text-emerald-400">
                            {formatRupeesFromLakh(team.purseRemainingLakh)}
                          </td>
                          <td className="py-2.5 text-right font-semibold tabular-nums text-slate-200">
                            {team.slotsRemaining}
                          </td>
                          <td className="py-2.5 text-right font-semibold tabular-nums text-sky-300">
                            {team.overseasSlotsRemaining}
                          </td>
                          <td className="py-2.5 text-right tabular-nums text-slate-400">
                            {team.squad.length}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 backdrop-blur-md shadow-[0_8px_32px_rgba(0,0,0,0.4)] sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-amber-400" />
                <h2 className="text-base font-bold text-white">
                  Latest Activity
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("feed")}
                className="text-xs font-semibold text-amber-400 hover:text-amber-300"
              >
                View All →
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              {auctionFeed.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-800 py-8 text-center text-xs text-slate-500">
                  No auction outcomes yet. Sold and unsold lots will appear here
                  live.
                </p>
              ) : (
                auctionFeed.slice(0, 8).map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          item.type === "SOLD"
                            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                            : item.type === "WELCOME"
                              ? "border-amber-400/50 bg-amber-500/15 text-amber-300"
                              : "border-rose-500/40 bg-rose-500/15 text-rose-300"
                        }`}
                      >
                        {item.type}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                        <Clock className="h-2.5 w-2.5" />
                        {formatTimeAgo(item.createdAt)}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-xs font-bold text-slate-100">
                      {item.title}
                    </h3>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
                      {item.description}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* OVERVIEW LATEST NEWS BANNER (if any news items exist) */}
      {activeTab === "overview" && newsItems.length > 0 && (
        <section className="mt-5 rounded-2xl border border-amber-500/25 bg-slate-900/65 p-4 backdrop-blur-md shadow-[0_8px_32px_rgba(0,0,0,0.4)] sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Newspaper className="h-4 w-4 text-amber-400" />
              <h2 className="text-base font-bold text-white">
                Latest IPL News &amp; Alerts
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab("news")}
              className="text-xs font-semibold text-amber-400 hover:text-amber-300"
            >
              View All News ({newsItems.length}) →
            </button>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
            {newsItems.slice(0, 3).map((item) => {
              const meta =
                NEWS_CATEGORY_META[item.category] ??
                NEWS_CATEGORY_META.IPL_UPDATE;
              const Icon = meta.icon;
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${meta.badgeClass}`}
                    >
                      <Icon className="h-2.5 w-2.5" />
                      {meta.label}
                    </span>
                    {item.updatedAt && (
                      <span className="rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                        Edited
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2 line-clamp-2 text-xs font-bold text-white sm:text-sm">
                    {item.title}
                  </h3>
                  <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-slate-400">
                    {item.body}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB: NEWS & ALERTS */}
      {activeTab === "news" && (
        <div
          ref={newsSectionRef}
          id="news-alerts-section"
          className="mt-5 scroll-mt-24 rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 backdrop-blur-md shadow-[0_8px_32px_rgba(0,0,0,0.4)] sm:p-6 md:scroll-mt-36"
        >
          <div className="flex flex-col gap-3 border-b border-slate-800 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Newspaper className="h-4 w-4 text-amber-400" />
              <h2 className="text-base font-bold text-white">
                IPL 2027 News &amp; Live Alerts
              </h2>
            </div>
            <span className="text-xs text-slate-400">
              Showing {filteredNews.length} of {newsItems.length} updates
            </span>
          </div>

          {/* Filter Pills */}
          <div className="mt-4 flex flex-wrap gap-2">
            {(
              [
                { key: "ALL", label: "All" },
                { key: "TRADE_ALERT", label: "Trade Alerts" },
                { key: "REPLACEMENT_ALERT", label: "Replacements" },
                { key: "MATCH_RESULT", label: "Match Results" },
                { key: "UPDATES", label: "IPL & Admin Updates" },
              ] as const
            ).map((pill) => {
              const active = newsFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setNewsFilter(pill.key)}
                  className={`min-h-[44px] rounded-xl border px-3 py-1.5 text-xs font-bold transition sm:min-h-0 ${
                    active
                      ? "border-amber-400 bg-amber-500/20 text-amber-200"
                      : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          {filteredNews.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500">
              No news or alerts match this filter yet.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {filteredNews.map((item) => {
                const meta =
                  NEWS_CATEGORY_META[item.category] ??
                  NEWS_CATEGORY_META.IPL_UPDATE;
                const Icon = meta.icon;
                return (
                  <article
                    key={item.id}
                    className="rounded-xl border border-slate-800/80 bg-slate-950/75 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${meta.badgeClass}`}
                        >
                          <Icon className="h-3 w-3" />
                          {meta.label}
                        </span>
                        {item.updatedAt && (
                          <span className="rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                            Edited
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500">
                        {new Date(item.createdAt).toLocaleString()}
                      </span>
                    </div>

                    <h3 className="mt-2 text-sm font-extrabold text-white sm:text-base">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-slate-300 sm:text-sm">
                      {item.body}
                    </p>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: OFFICIAL IPL SET-BY-SET TRACKER (SETS 1-39) */}
      {activeTab === "sets" && (
        <div
          ref={setsSectionRef}
          id="set-tracker-section"
          className="mt-5 scroll-mt-24 space-y-3.5 md:scroll-mt-36"
        >
          <div className="flex flex-col gap-2 rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 backdrop-blur-md sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-white">
                Official IPL 2027 Set-by-Set Tracker (Sets 1–39+)
              </h2>
              <p className="text-xs text-slate-400">
                Ordered strictly by <code>setNo</code> and <code>srNo</code>{" "}
                with live Sold / Unsold / Remaining progress.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  const allOpen: Record<number, boolean> = {};
                  for (const s of groupedSets) allOpen[s.setNo] = true;
                  setExpandedSets(allOpen);
                }}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:border-slate-600"
              >
                Expand All
              </button>
              <button
                type="button"
                onClick={() => setExpandedSets({})}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:border-slate-600"
              >
                Collapse All
              </button>
            </div>
          </div>

          {groupedSets.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 p-10 text-center text-sm text-slate-400">
              No auction sets imported yet.
            </div>
          ) : (
            groupedSets.map((setGroup) => {
              const isOpen = Boolean(expandedSets[setGroup.setNo]);
              const hasLive = setGroup.players.some((p) => p.status === "LIVE");

              return (
                <div
                  key={setGroup.setNo}
                  className={`overflow-hidden rounded-2xl border backdrop-blur-md transition ${
                    hasLive
                      ? "border-amber-400/60 bg-slate-900/80 shadow-[0_0_24px_rgba(245,158,11,0.12)]"
                      : "border-slate-800/80 bg-slate-900/65"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedSets((prev) => ({
                        ...prev,
                        [setGroup.setNo]: !prev[setGroup.setNo],
                      }))
                    }
                    className="flex w-full flex-col gap-2.5 p-4 text-left transition hover:bg-slate-800/30 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-white">
                          {setGroup.label}
                        </span>
                        {hasLive && (
                          <span className="rounded-full border border-rose-500/50 bg-rose-500/20 px-2 py-0.5 text-[10px] font-extrabold uppercase text-rose-200">
                            ACTIVE NOW
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-sky-400 transition-all"
                          style={{ width: `${setGroup.completedPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                      <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-300">
                        Sold: {setGroup.soldCount}
                      </span>
                      <span className="rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-slate-300">
                        Unsold: {setGroup.unsoldCount}
                      </span>
                      <span className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-sky-300">
                        Remaining: {setGroup.remainingCount}
                      </span>
                      {setGroup.optedOutCount > 0 && (
                        <span className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-rose-300">
                          Out: {setGroup.optedOutCount}
                        </span>
                      )}
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-slate-400" />
                      )}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="grid grid-cols-1 gap-2 border-t border-slate-800/80 bg-slate-950/50 p-3 sm:grid-cols-2 lg:grid-cols-3">
                      {setGroup.players.map((player) => {
                        const isOut =
                          !player.optedIn || player.status === "OPTED_OUT";
                        const statusBadge = PLAYER_STATUS_META[player.status];
                        return (
                          <div
                            key={player.id}
                            className={`flex items-center justify-between gap-2.5 rounded-xl border p-2.5 ${
                              player.status === "LIVE"
                                ? "border-amber-400/70 bg-amber-500/15"
                                : isOut
                                  ? "border-rose-500/20 bg-slate-900/40 opacity-65"
                                  : "border-slate-800/90 bg-slate-900/75"
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <PlayerAvatar
                                name={player.name}
                                imageUrl={player.imageUrl}
                                role={player.role}
                                overseas={player.overseas}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-mono text-[10px] text-slate-500">
                                    #{player.srNo}
                                  </span>
                                  <span
                                    className={`truncate text-xs font-bold ${
                                      isOut
                                        ? "text-slate-400 line-through"
                                        : "text-white"
                                    }`}
                                  >
                                    {player.name}
                                  </span>
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {player.country} •{" "}
                                  {formatRupeesFromLakh(player.basePriceLakh)}
                                </div>
                              </div>
                            </div>

                            <div className="shrink-0 text-right">
                              <span
                                className={`inline-block rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${statusBadge.className}`}
                              >
                                {statusBadge.label}
                              </span>
                              {player.soldTo &&
                                player.soldPriceLakh !== null && (
                                  <div className="mt-0.5 text-[10px] font-extrabold text-emerald-400">
                                    {player.soldTo} •{" "}
                                    {formatRupeesFromLakh(player.soldPriceLakh)}
                                  </div>
                                )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB: TEAMS & SQUADS */}
      {activeTab === "teams" && (
        <div
          ref={teamsSectionRef}
          id="present-squads-section"
          className="mt-5 scroll-mt-24 space-y-4 md:scroll-mt-36"
        >
          {teams.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 p-10 text-center text-sm text-slate-400">
              No franchise documents found. Seed the 10 teams from{" "}
              <Link
                href="/admin"
                className="font-semibold text-amber-400 underline"
              >
                /admin
              </Link>
              .
            </div>
          ) : (
            <>
              {/* Squads Search, Status/Role Filters & All-Teams PDF Export */}
              <div className="space-y-3 rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md">
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <input
                      type="text"
                      value={squadSearch}
                      onChange={(e) => setSquadSearch(e.target.value)}
                      placeholder="Instant search any player across all 10 squads..."
                      className="min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-950 py-2 pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-amber-500/60 focus:outline-none sm:min-h-0"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Filter squad players by role"
                      value={squadRoleFilter}
                      onChange={(e) =>
                        setSquadRoleFilter(
                          e.target.value as
                            | "ALL"
                            | "Batter"
                            | "Bowler"
                            | "All-Rounder"
                            | "Wicketkeeper"
                        )
                      }
                      className="min-h-[44px] flex-1 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-200 focus:border-amber-500/60 focus:outline-none sm:min-h-0 sm:flex-none"
                    >
                      <option value="ALL">All Roles</option>
                      <option value="Batter">Batter</option>
                      <option value="Bowler">Bowler</option>
                      <option value="All-Rounder">All-Rounder</option>
                      <option value="Wicketkeeper">Wicketkeeper</option>
                    </select>

                    <button
                      type="button"
                      disabled={exportingAllPdf}
                      onClick={handleExportAllSquadsPdf}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50 sm:min-h-0 sm:flex-none"
                    >
                      {exportingAllPdf ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <FileDown className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {exportingAllPdf
                          ? "Generating PDF..."
                          : "Download Squads PDF"}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { key: "ALL", label: "All" },
                      { key: "AUCTION", label: "Auction Buys" },
                      { key: "RETAINED", label: "Retained" },
                      { key: "TRADED", label: "Traded" },
                      { key: "REPLACEMENT", label: "Replaced" },
                      { key: "INJURED", label: "Injured" },
                    ] as const
                  ).map((pill) => {
                    const active = squadStatusFilter === pill.key;
                    return (
                      <button
                        key={pill.key}
                        type="button"
                        onClick={() => setSquadStatusFilter(pill.key)}
                        className={`min-h-[40px] rounded-xl border px-3 py-1.5 text-xs font-bold transition sm:min-h-0 ${
                          active
                            ? "border-amber-400 bg-amber-500/20 text-amber-200"
                            : "border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {pill.label}
                      </button>
                    );
                  })}

                  {hasSquadFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setSquadSearch("");
                        setSquadStatusFilter("ALL");
                        setSquadRoleFilter("ALL");
                      }}
                      className="ml-auto text-xs font-semibold text-amber-400 hover:text-amber-300"
                    >
                      Clear Filters
                    </button>
                  )}
                </div>
              </div>

              {filteredTeamCards.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 py-10 text-center text-xs text-slate-500">
                  No squad players match your search or filter.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {filteredTeamCards.map(({ team, matchingPlayers }) => (
                    <TeamSquadCard
                      key={team.code}
                      team={team}
                      auctionState={liveState}
                      filteredSquad={
                        hasSquadFilters ? matchingPlayers : undefined
                      }
                      forceExpand={hasSquadFilters}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB: PLAYER POOL */}
      {activeTab === "players" && (
        <div
          ref={playersSectionRef}
          id="player-pool-section"
          className="mt-5 scroll-mt-24 space-y-4 md:scroll-mt-36"
        >
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 backdrop-blur-md shadow-[0_8px_32px_rgba(0,0,0,0.4)]">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="relative lg:col-span-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search player, country..."
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500/60 focus:outline-none"
                />
              </div>

              <select
                value={setFilter}
                onChange={(e) => setSetFilter(e.target.value)}
                aria-label="Filter by Set"
                className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:border-amber-500/60 focus:outline-none"
              >
                <option value="ALL">All Sets</option>
                {setOptions.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>

              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                aria-label="Filter by Role"
                className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:border-amber-500/60 focus:outline-none"
              >
                <option value="ALL">All Roles</option>
                <option value="Batter">Batter</option>
                <option value="All-Rounder">All-Rounder</option>
                <option value="Wicketkeeper">Wicketkeeper</option>
                <option value="Fast Bowler">Fast Bowler</option>
                <option value="Spinner">Spinner</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by Status"
                className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:border-amber-500/60 focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                <option value="UPCOMING">UPCOMING</option>
                <option value="LIVE">LIVE</option>
                <option value="SOLD">SOLD</option>
                <option value="UNSOLD">UNSOLD</option>
                <option value="OPTED_OUT">OPTED_OUT</option>
              </select>

              <select
                value={availabilityFilter}
                onChange={(e) => setAvailabilityFilter(e.target.value)}
                aria-label="Filter by Availability"
                className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:border-amber-500/60 focus:outline-none"
              >
                <option value="ALL">All Availability</option>
                <option value="AVAILABLE">AVAILABLE</option>
                <option value="PARTIAL">PARTIAL</option>
                <option value="UNCERTAIN">UNCERTAIN</option>
                <option value="LATE_ADDITION">LATE_ADDITION</option>
              </select>
            </div>
            <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-400">
              <span>
                Showing {filteredPlayers.length} of {players.length} players
              </span>
              {(searchQuery ||
                setFilter !== "ALL" ||
                roleFilter !== "ALL" ||
                statusFilter !== "ALL" ||
                availabilityFilter !== "ALL") && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSetFilter("ALL");
                    setRoleFilter("ALL");
                    setStatusFilter("ALL");
                    setAvailabilityFilter("ALL");
                  }}
                  className="font-semibold text-amber-400 hover:text-amber-300"
                >
                  Clear Filters
                </button>
              )}
            </div>
          </div>

          {filteredPlayers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-10 text-center text-sm text-slate-400">
              {players.length === 0
                ? "No players imported yet. Use the Bulk JSON importer or quick adder in /admin."
                : "No players match the current filters."}
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredPlayers.map((player) => {
                const isOptedOut =
                  !player.optedIn || player.status === "OPTED_OUT";
                const statusBadge = PLAYER_STATUS_META[player.status];
                const availBadge = AVAILABILITY_META[player.availabilityTag];

                return (
                  <div
                    key={player.id}
                    className={`flex flex-col gap-3 rounded-2xl border p-3.5 backdrop-blur-sm transition sm:flex-row sm:items-center sm:justify-between sm:p-4 ${
                      isOptedOut
                        ? "border-rose-500/25 bg-slate-900/40 opacity-75"
                        : "border-slate-800/80 bg-slate-900/65 hover:border-sky-500/40"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div className="hidden w-8 shrink-0 text-center font-mono text-xs font-bold text-slate-500 sm:block">
                        #{player.srNo}
                      </div>
                      <PlayerAvatar
                        name={player.name}
                        imageUrl={player.imageUrl}
                        role={player.role}
                        overseas={player.overseas}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3
                            className={`truncate text-sm font-bold sm:text-base ${
                              isOptedOut
                                ? "text-slate-400 line-through"
                                : "text-white"
                            }`}
                          >
                            {player.name}
                          </h3>
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${statusBadge.className}`}
                          >
                            {statusBadge.label}
                          </span>
                          {player.availabilityTag !== "AVAILABLE" && (
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${availBadge.className}`}
                            >
                              {availBadge.label}
                            </span>
                          )}
                          {player.isOnTheSpotAddition && (
                            <span className="rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-sky-300">
                              On-the-Spot
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                          <span className="font-mono text-[11px] text-slate-300">
                            {player.setCode}
                          </span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            {player.overseas && (
                              <Globe className="h-3 w-3 text-sky-400" />
                            )}
                            {player.country}
                          </span>
                          <span>•</span>
                          <span>{player.role}</span>
                        </div>
                        {player.availabilityNote && (
                          <p className="mt-1 text-xs text-amber-300/90">
                            Note: {player.availabilityNote}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-4 border-t border-slate-800/80 pt-2.5 sm:border-t-0 sm:pt-0 sm:text-right">
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Base Price
                        </div>
                        <div className="text-sm font-extrabold tabular-nums text-emerald-400">
                          {formatRupeesFromLakh(player.basePriceLakh)}
                        </div>
                      </div>
                      {player.soldTo && player.soldPriceLakh !== null && (
                        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-right">
                          <div className="text-[10px] font-bold uppercase text-emerald-300">
                            Sold to {player.soldTo}
                          </div>
                          <div className="text-xs font-extrabold tabular-nums text-white">
                            {formatRupeesFromLakh(player.soldPriceLakh)}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: TRADES & INJURY REPLACEMENTS */}
      {activeTab === "roster_ops" && (
        <div
          ref={rosterOpsSectionRef}
          id="roster-ops-section"
          className="mt-5 scroll-mt-24 rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 backdrop-blur-md shadow-[0_8px_32px_rgba(0,0,0,0.4)] sm:p-6 md:scroll-mt-36"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="h-4 w-4 text-sky-400" />
              <h2 className="text-base font-bold text-white">
                Official Trades &amp; Injury Replacements
              </h2>
            </div>
            <span className="text-xs text-slate-400">
              {visibleRosterTransactions.length} official roster moves
            </span>
          </div>

          {visibleRosterTransactions.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500">
              No post-auction player trades or injury replacements announced yet.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {visibleRosterTransactions.map((tx) => {
                const isTrade = tx.type === "TRADE";
                const fromTeamObj = tx.fromTeam
                  ? teams.find((t) => t.code === tx.fromTeam)
                  : undefined;
                const toTeamObj = tx.toTeam
                  ? teams.find((t) => t.code === tx.toTeam)
                  : undefined;
                const singleTeamObj = tx.teamCode
                  ? teams.find((t) => t.code === tx.teamCode)
                  : undefined;

                return (
                  <div
                    key={tx.id}
                    className="flex flex-col gap-2 rounded-xl border border-slate-800/80 bg-slate-950/75 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                            isTrade
                              ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
                              : "border-rose-500/40 bg-rose-500/15 text-rose-300"
                          }`}
                        >
                          {isTrade ? (
                            <ArrowLeftRight className="h-2.5 w-2.5" />
                          ) : (
                            <ShieldAlert className="h-2.5 w-2.5" />
                          )}
                          {isTrade ? "Official Trade" : "Injury Replacement"}
                        </span>

                        {isTrade && fromTeamObj && toTeamObj && (
                          <div className="flex items-center gap-1.5">
                            <TeamLogoBadge
                              code={fromTeamObj.code}
                              name={fromTeamObj.name}
                              logoUrl={fromTeamObj.logoUrl}
                              primaryColor={fromTeamObj.primaryColor}
                              secondaryColor={fromTeamObj.secondaryColor}
                              size="xs"
                            />
                            <span className="text-xs text-slate-500">↔</span>
                            <TeamLogoBadge
                              code={toTeamObj.code}
                              name={toTeamObj.name}
                              logoUrl={toTeamObj.logoUrl}
                              primaryColor={toTeamObj.primaryColor}
                              secondaryColor={toTeamObj.secondaryColor}
                              size="xs"
                            />
                          </div>
                        )}

                        {!isTrade && singleTeamObj && (
                          <TeamLogoBadge
                            code={singleTeamObj.code}
                            name={singleTeamObj.name}
                            logoUrl={singleTeamObj.logoUrl}
                            primaryColor={singleTeamObj.primaryColor}
                            secondaryColor={singleTeamObj.secondaryColor}
                            size="xs"
                          />
                        )}
                      </div>

                      <p className="text-sm font-semibold text-white">
                        {tx.summary}
                      </p>

                      {tx.playersInvolved.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {tx.playersInvolved.map((name) => (
                            <span
                              key={name}
                              className="rounded-md border border-slate-800 bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-slate-300"
                            >
                              {name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-col items-start gap-1 text-xs text-slate-400 sm:items-end">
                      {typeof tx.cashDeltaLakh === "number" &&
                        tx.cashDeltaLakh !== 0 && (
                          <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-bold tabular-nums text-emerald-300">
                            Cash: {formatRupeesFromLakh(Math.abs(tx.cashDeltaLakh))}
                          </span>
                        )}
                      <span className="text-[11px] text-slate-500">
                        {new Date(tx.createdAt).toLocaleString()}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: SCHEDULE, SCORES & PLAYOFFS BRACKET */}
      {activeTab === "schedule" && (
        <div
          ref={scheduleSectionRef}
          id="upcoming-schedule-section"
          className="mt-5 scroll-mt-24 space-y-5 md:scroll-mt-36"
        >
          {matches.length === 0 ? (
            <div className="rounded-2xl border border-amber-500/35 bg-gradient-to-br from-slate-900/85 via-[#0b132b]/85 to-slate-950/90 p-6 text-center shadow-[0_12px_36px_rgba(0,0,0,0.45)] backdrop-blur-md sm:p-10">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-amber-300">
                <Calendar className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-lg font-black text-white sm:text-2xl">
                Official IPL 2027 Schedule Coming Soon
              </h2>
              <p className="mx-auto mt-2 max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
                The official IPL 2027 fixture list has not been announced yet.
                Match timings, venues, and live scores will be updated here once
                released.
              </p>
            </div>
          ) : (
            <section className="rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md sm:p-6">
              <div className="flex flex-col gap-3 border-b border-slate-800 pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-amber-400" />
                  <h2 className="text-base font-bold text-white">
                    IPL 2027 Schedule &amp; Live Scores ({filteredMatches.length})
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { key: "ALL", label: "All Matches" },
                      { key: "LIVE", label: "Live Now" },
                      { key: "UPCOMING", label: "Upcoming" },
                      { key: "RESULTS", label: "Results" },
                    ] as const
                  ).map((pill) => (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={() => setScheduleFilter(pill.key)}
                      className={`min-h-[40px] rounded-xl border px-3 py-1.5 text-xs font-bold transition sm:min-h-0 ${
                        scheduleFilter === pill.key
                          ? "border-amber-400 bg-amber-500/20 text-amber-200"
                          : "border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {pill.label}
                    </button>
                  ))}

                  <select
                    aria-label="Filter schedule by franchise"
                    value={scheduleTeamFilter}
                    onChange={(e) => setScheduleTeamFilter(e.target.value)}
                    className="min-h-[40px] rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-200 focus:border-amber-500/60 focus:outline-none sm:min-h-0"
                  >
                    <option value="ALL">All Teams</option>
                    {teams.map((t) => (
                      <option key={t.code} value={t.code}>
                        {t.code} — {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {filteredMatches.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">
                  No fixtures match the selected filter.
                </p>
              ) : (
                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                  {filteredMatches.map((m) => {
                    const teamA = teams.find((t) => t.code === m.teamACode);
                    const teamB = teams.find((t) => t.code === m.teamBCode);
                    const isLive = m.status === "LIVE";

                    return (
                      <div
                        key={m.id}
                        className={`rounded-xl border p-4 transition ${
                          isLive
                            ? "border-rose-500/50 bg-rose-950/20 shadow-[0_0_24px_rgba(244,63,94,0.12)]"
                            : "border-slate-800/90 bg-slate-950/75"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-200">
                              Match #{m.matchNo}
                            </span>
                            <span className="rounded border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[10px] font-bold uppercase text-sky-300">
                              {MATCH_STAGE_LABEL[m.stage]}
                            </span>
                          </div>

                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                              isLive
                                ? "border-rose-500/60 bg-rose-500/20 text-rose-200"
                                : m.status === "COMPLETED"
                                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                                  : m.status === "ABANDONED"
                                    ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                                    : "border-slate-700 bg-slate-800/80 text-slate-300"
                            }`}
                          >
                            {isLive && (
                              <Radio className="h-3 w-3 animate-pulse text-rose-400" />
                            )}
                            {m.status}
                          </span>
                        </div>

                        <div className="mt-3 space-y-2">
                          {[
                            {
                              code: m.teamACode,
                              team: teamA,
                              score: m.teamAScore,
                            },
                            {
                              code: m.teamBCode,
                              team: teamB,
                              score: m.teamBScore,
                            },
                          ].map((side) => {
                            const isWinner = m.winnerCode === side.code;
                            return (
                              <div
                                key={side.code}
                                className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                                  isWinner
                                    ? "border-emerald-500/40 bg-emerald-500/10"
                                    : "border-slate-800/80 bg-slate-900/70"
                                }`}
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <TeamLogoBadge
                                    code={side.code}
                                    name={side.team?.name ?? side.code}
                                    logoUrl={side.team?.logoUrl}
                                    primaryColor={side.team?.primaryColor}
                                    secondaryColor={side.team?.secondaryColor}
                                    size="sm"
                                  />
                                  <span className="truncate text-sm font-bold text-white">
                                    {side.team?.name ?? side.code}
                                  </span>
                                </div>
                                <span className="shrink-0 font-mono text-xs font-extrabold text-emerald-300">
                                  {formatInningsShort(side.score)}
                                </span>
                              </div>
                            );
                          })}
                        </div>

                        <div className="mt-3 text-[11px] text-slate-400">
                          {m.venue} • {m.startTimeIst}
                        </div>

                        {m.liveNote && isLive && (
                          <p className="mt-1.5 text-xs font-bold text-rose-300">
                            {m.liveNote}
                          </p>
                        )}

                        {m.resultSummary && (
                          <p className="mt-1.5 text-xs font-bold text-emerald-300">
                            {m.resultSummary}
                          </p>
                        )}

                        {m.playerOfMatch && (
                          <div className="mt-2 inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                            <Award className="h-3 w-3" />
                            Player of the Match: {m.playerOfMatch}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          <PlayoffsBracketView matches={matches} teams={teams} />
        </div>
      )}

      {/* TAB: POINTS TABLE */}
      {activeTab === "points" && (
        <div
          ref={pointsSectionRef}
          id="points-table-section"
          className="mt-5 scroll-mt-24 md:scroll-mt-36"
        >
          <PointsTableView teams={teams} matches={matches} />
        </div>
      )}

      {/* TAB: LIVE FEED */}
      {activeTab === "feed" && (
        <div
          ref={feedSectionRef}
          id="activity-feed-section"
          className="mt-5 scroll-mt-24 rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 backdrop-blur-md shadow-[0_8px_32px_rgba(0,0,0,0.4)] sm:p-6 md:scroll-mt-36"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-amber-400" />
              <h2 className="text-base font-bold text-white">
                Chronological Live Feed
              </h2>
            </div>
            <span className="text-xs text-slate-400">
              Latest {auctionFeed.length} auction outcomes
            </span>
          </div>

          {auctionFeed.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500">
              No sold or unsold auction lots recorded yet.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {auctionFeed.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col gap-1.5 rounded-xl border border-slate-800/80 bg-slate-950/70 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          item.type === "SOLD"
                            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                            : item.type === "WELCOME"
                              ? "border-amber-400/50 bg-amber-500/15 text-amber-300"
                              : "border-rose-500/40 bg-rose-500/15 text-rose-300"
                        }`}
                      >
                        {item.type}
                      </span>
                      {item.teamCode && (
                        <span className="rounded border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                          {item.teamCode}
                        </span>
                      )}
                      <h3 className="text-sm font-bold text-white">
                        {item.title}
                      </h3>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      {item.description}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 text-xs text-slate-500">
                    {typeof item.amountLakh === "number" && (
                      <span className="font-bold tabular-nums text-emerald-400">
                        {formatRupeesFromLakh(item.amountLakh)}
                      </span>
                    )}
                    <span>{new Date(item.createdAt).toLocaleString()}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
