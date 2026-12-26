import {
  INDIA_ODI_SQUAD_TEMPLATE,
  INDIA_T20I_SQUAD_TEMPLATE,
  IND_W_ODI_SQUAD,
  IND_W_T20I_SQUAD,
} from "@/lib/matchesEngine";
import { MatchSquadMember } from "@/types/matches";

export type TeamHubSlug = "india-men" | "india-women";

export interface TeamHubConfig {
  slug: TeamHubSlug;
  label: string;
  shortCode: string;
  gender: "MEN" | "WOMEN";
  leagueLabel: string;
  subtitle: string;
  accentFrom: string;
  defaultSquads: MatchSquadMember[];
}

export function normalizePlayerPhotoKey(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

function mergeUniqueMembers(lists: MatchSquadMember[][]): MatchSquadMember[] {
  const seen = new Set<string>();
  const out: MatchSquadMember[] = [];
  for (const list of lists) {
    for (const m of list) {
      const k = normalizePlayerPhotoKey(m.name);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      out.push(m);
    }
  }
  return out;
}

export const TEAM_HUB_CONFIGS: Record<TeamHubSlug, TeamHubConfig> = {
  "india-men": {
    slug: "india-men",
    label: "India Men",
    shortCode: "IND",
    gender: "MEN",
    leagueLabel: "IPL",
    subtitle: "Schedule, results, squad directory, all-time career stats & team news",
    accentFrom: "from-sky-950/60 via-slate-900/90 to-slate-950",
    defaultSquads: mergeUniqueMembers([
      INDIA_ODI_SQUAD_TEMPLATE,
      INDIA_T20I_SQUAD_TEMPLATE,
    ]),
  },
  "india-women": {
    slug: "india-women",
    label: "India Women",
    shortCode: "IND-W",
    gender: "WOMEN",
    leagueLabel: "WPL",
    subtitle: "Schedule, results, squad directory, all-time career stats & team news",
    accentFrom: "from-indigo-950/60 via-slate-900/90 to-slate-950",
    defaultSquads: mergeUniqueMembers([IND_W_ODI_SQUAD, IND_W_T20I_SQUAD]),
  },
};
