export type CareerFormatKey = "ALL" | "TEST" | "ODI" | "T20I" | "LEAGUE";

export interface CareerFormatLine {
  matches?: number | null;
  innings?: number | null;
  runs?: number | null;
  highestScore?: string | null;
  average?: number | null;
  strikeRate?: number | null;
  hundreds?: number | null;
  fifties?: number | null;
  nineties?: number | null;
  fours?: number | null;
  sixes?: number | null;
  wickets?: number | null;
  bestBowling?: string | null;
  bowlingAverage?: number | null;
  fiveWickets?: number | null;
  economy?: number | null;
  bowlingStrikeRate?: number | null;
}

export interface CareerStatEntry {
  id: string;
  name: string;
  gender: "MEN" | "WOMEN";
  role: "Batter" | "All-Rounder" | "Wicketkeeper" | "Bowler";
  status: "ACTIVE" | "RETIRED";
  formats: Partial<Record<CareerFormatKey, CareerFormatLine>>;
}

export function formatCareerValue(
  val: number | string | null | undefined,
  decimals?: number
): string {
  if (val === null || val === undefined || val === "") return "—";
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return "—";
    if (typeof decimals === "number") return val.toFixed(decimals);
    return val.toLocaleString("en-IN");
  }
  return String(val);
}

/**
 * Curated all-time Indian Men's & Women's career leaderboard records.
 * Unverified or unavailable granular splits are explicitly left null and rendered as "—".
 */
export const ALL_TIME_CAREER_STATS: CareerStatEntry[] = [
  // ── INDIA MEN ──────────────────────────────────────────────────────────────
  {
    id: "sachin-tendulkar",
    name: "Sachin Tendulkar",
    gender: "MEN",
    role: "Batter",
    status: "RETIRED",
    formats: {
      ALL: { matches: 664, runs: 34357, highestScore: "248*", average: 48.52, hundreds: 100, fifties: 164, wickets: 201 },
      TEST: { matches: 200, runs: 15921, highestScore: "248*", average: 53.78, hundreds: 51, fifties: 68, wickets: 46, bestBowling: "3/10" },
      ODI: { matches: 463, runs: 18426, highestScore: "200*", average: 44.83, strikeRate: 86.23, hundreds: 49, fifties: 96, wickets: 154, bestBowling: "5/32", fiveWickets: 2 },
      T20I: { matches: 1, runs: 10, highestScore: "10", average: 10.0, strikeRate: 83.33, hundreds: 0, fifties: 0, wickets: 1 },
      LEAGUE: { matches: 78, runs: 2334, highestScore: "100*", average: 34.83, strikeRate: 119.81, hundreds: 1, fifties: 13 },
    },
  },
  {
    id: "virat-kohli",
    name: "Virat Kohli",
    gender: "MEN",
    role: "Batter",
    status: "ACTIVE",
    formats: {
      ALL: { matches: null, runs: 27000, highestScore: "254*", average: null, hundreds: 80, fifties: null },
      TEST: { matches: 123, runs: 9230, highestScore: "254*", average: 46.85, hundreds: 30, fifties: 31 },
      ODI: { matches: null, runs: 13900, highestScore: "183", average: 58.18, strikeRate: 93.54, hundreds: 50, fifties: 72 },
      T20I: { matches: 125, runs: 4188, highestScore: "122*", average: 48.69, strikeRate: 137.04, hundreds: 1, fifties: 38 },
      LEAGUE: { matches: 252, runs: 8004, highestScore: "113*", average: 38.66, strikeRate: 131.97, hundreds: 8, fifties: 55 },
    },
  },
  {
    id: "rahul-dravid",
    name: "Rahul Dravid",
    gender: "MEN",
    role: "Batter",
    status: "RETIRED",
    formats: {
      ALL: { matches: 509, runs: 24208, highestScore: "270", average: 45.41, hundreds: 48, fifties: 146 },
      TEST: { matches: 164, runs: 13288, highestScore: "270", average: 52.31, hundreds: 36, fifties: 63 },
      ODI: { matches: 344, runs: 10889, highestScore: "153", average: 39.16, strikeRate: 71.24, hundreds: 12, fifties: 83 },
      T20I: { matches: 1, runs: 31, highestScore: "31", average: 31.0, strikeRate: 147.61, hundreds: 0, fifties: 0 },
      LEAGUE: { matches: 89, runs: 2174, highestScore: "75*", average: 28.23, strikeRate: 115.51, hundreds: 0, fifties: 11 },
    },
  },
  {
    id: "rohit-sharma",
    name: "Rohit Sharma",
    gender: "MEN",
    role: "Batter",
    status: "ACTIVE",
    formats: {
      ALL: { matches: null, runs: 19000, highestScore: "264", average: null, hundreds: 48, fifties: null },
      TEST: { matches: 67, runs: 4301, highestScore: "212", average: 40.57, hundreds: 12, fifties: 18 },
      ODI: { matches: null, runs: 10800, highestScore: "264", average: 49.16, strikeRate: 92.43, hundreds: 31, fifties: 57 },
      T20I: { matches: 159, runs: 4231, highestScore: "121*", average: 32.05, strikeRate: 140.89, hundreds: 5, fifties: 32 },
      LEAGUE: { matches: 257, runs: 6628, highestScore: "109*", average: 29.72, strikeRate: 131.14, hundreds: 2, fifties: 43 },
    },
  },
  {
    id: "sourav-ganguly",
    name: "Sourav Ganguly",
    gender: "MEN",
    role: "Batter",
    status: "RETIRED",
    formats: {
      ALL: { matches: 424, runs: 18575, highestScore: "239", average: 41.46, hundreds: 38, fifties: 107, wickets: 132 },
      TEST: { matches: 113, runs: 7212, highestScore: "239", average: 42.17, hundreds: 16, fifties: 35, wickets: 32 },
      ODI: { matches: 311, runs: 11363, highestScore: "183", average: 41.02, strikeRate: 73.7, hundreds: 22, fifties: 72, wickets: 100, bestBowling: "5/16", fiveWickets: 2 },
      LEAGUE: { matches: 59, runs: 1349, highestScore: "91", average: 25.45, strikeRate: 106.8, hundreds: 0, fifties: 7 },
    },
  },
  {
    id: "virender-sehwag",
    name: "Virender Sehwag",
    gender: "MEN",
    role: "Batter",
    status: "RETIRED",
    formats: {
      ALL: { matches: 374, runs: 17253, highestScore: "319", average: 41.27, hundreds: 38, fifties: 72, wickets: 136 },
      TEST: { matches: 104, runs: 8586, highestScore: "319", average: 49.34, strikeRate: 82.23, hundreds: 23, fifties: 32, wickets: 40, bestBowling: "5/104", fiveWickets: 1 },
      ODI: { matches: 251, runs: 8273, highestScore: "219", average: 35.05, strikeRate: 104.33, hundreds: 15, fifties: 38, wickets: 96, bestBowling: "4/6" },
      T20I: { matches: 19, runs: 394, highestScore: "68", average: 21.88, strikeRate: 145.38, hundreds: 0, fifties: 2 },
      LEAGUE: { matches: 104, runs: 2728, highestScore: "122", average: 27.55, strikeRate: 155.44, hundreds: 2, fifties: 16 },
    },
  },
  {
    id: "ms-dhoni",
    name: "MS Dhoni",
    gender: "MEN",
    role: "Wicketkeeper",
    status: "RETIRED",
    formats: {
      ALL: { matches: 538, runs: 17266, highestScore: "224", average: 44.96, hundreds: 16, fifties: 108 },
      TEST: { matches: 90, runs: 4876, highestScore: "224", average: 38.09, hundreds: 6, fifties: 33 },
      ODI: { matches: 350, runs: 10773, highestScore: "183*", average: 50.57, strikeRate: 87.56, hundreds: 10, fifties: 73 },
      T20I: { matches: 98, runs: 1617, highestScore: "56", average: 37.6, strikeRate: 126.13, hundreds: 0, fifties: 2 },
      LEAGUE: { matches: 264, runs: 5243, highestScore: "84*", average: 39.12, strikeRate: 137.53, hundreds: 0, fifties: 24 },
    },
  },
  {
    id: "anil-kumble",
    name: "Anil Kumble",
    gender: "MEN",
    role: "Bowler",
    status: "RETIRED",
    formats: {
      ALL: { matches: 403, runs: 3444, wickets: 956, bestBowling: "10/74", bowlingAverage: 30.06, fiveWickets: 37 },
      TEST: { matches: 132, runs: 2506, highestScore: "110*", hundreds: 1, fifties: 5, wickets: 619, bestBowling: "10/74", bowlingAverage: 29.65, fiveWickets: 35, economy: 2.69 },
      ODI: { matches: 271, runs: 938, wickets: 337, bestBowling: "6/12", bowlingAverage: 30.89, fiveWickets: 2, economy: 4.3 },
      LEAGUE: { matches: 42, wickets: 45, bestBowling: "5/5", bowlingAverage: 23.51, fiveWickets: 1, economy: 6.57 },
    },
  },
  {
    id: "kapil-dev",
    name: "Kapil Dev",
    gender: "MEN",
    role: "All-Rounder",
    status: "RETIRED",
    formats: {
      ALL: { matches: 356, runs: 9031, highestScore: "175*", hundreds: 9, fifties: 41, wickets: 687, bestBowling: "9/83", fiveWickets: 24 },
      TEST: { matches: 131, runs: 5248, highestScore: "163", average: 31.05, hundreds: 8, fifties: 27, wickets: 434, bestBowling: "9/83", bowlingAverage: 29.64, fiveWickets: 23, economy: 2.78 },
      ODI: { matches: 225, runs: 3783, highestScore: "175*", average: 23.79, strikeRate: 95.07, hundreds: 1, fifties: 14, wickets: 253, bestBowling: "5/43", bowlingAverage: 27.45, fiveWickets: 1, economy: 3.71 },
    },
  },
  {
    id: "ravichandran-ashwin",
    name: "Ravichandran Ashwin",
    gender: "MEN",
    role: "All-Rounder",
    status: "RETIRED",
    formats: {
      ALL: { matches: 287, runs: 4394, hundreds: 6, fifties: 15, wickets: 765, bestBowling: "7/59", fiveWickets: 37 },
      TEST: { matches: 106, runs: 3503, highestScore: "124", average: 25.75, hundreds: 6, fifties: 14, wickets: 537, bestBowling: "7/59", bowlingAverage: 24.0, fiveWickets: 37, economy: 2.83 },
      ODI: { matches: 116, runs: 707, highestScore: "65", fifties: 1, wickets: 156, bestBowling: "4/25", bowlingAverage: 33.2, economy: 4.93 },
      T20I: { matches: 65, runs: 184, wickets: 72, bestBowling: "4/8", bowlingAverage: 23.22, economy: 6.97 },
      LEAGUE: { matches: 212, runs: 800, wickets: 180, bestBowling: "4/34", bowlingAverage: 29.82, economy: 7.12 },
    },
  },
  {
    id: "jasprit-bumrah",
    name: "Jasprit Bumrah",
    gender: "MEN",
    role: "Bowler",
    status: "ACTIVE",
    formats: {
      ALL: { matches: null, wickets: null, bestBowling: "6/19" },
      TEST: { matches: 45, wickets: 205, bestBowling: "6/27", bowlingAverage: 19.4, fiveWickets: 13, economy: 2.75 },
      ODI: { matches: 89, wickets: 149, bestBowling: "6/19", bowlingAverage: 23.55, fiveWickets: 2, economy: 4.59 },
      T20I: { matches: 70, wickets: 89, bestBowling: "3/7", bowlingAverage: 17.74, economy: 6.27 },
      LEAGUE: { matches: 133, wickets: 165, bestBowling: "5/10", bowlingAverage: 22.51, fiveWickets: 2, economy: 7.3 },
    },
  },
  {
    id: "arshdeep-singh",
    name: "Arshdeep Singh",
    gender: "MEN",
    role: "Bowler",
    status: "ACTIVE",
    formats: {
      ALL: { matches: null, wickets: null },
      ODI: { matches: 8, wickets: 12, bestBowling: "5/37", fiveWickets: 1 },
      T20I: { matches: 60, wickets: 95, bestBowling: "4/9", bowlingAverage: 18.1, economy: 8.24 },
      LEAGUE: { matches: 65, wickets: 76, bestBowling: "5/32", fiveWickets: 1, economy: 9.03 },
    },
  },

  // ── INDIA WOMEN ────────────────────────────────────────────────────────────
  {
    id: "mithali-raj",
    name: "Mithali Raj",
    gender: "WOMEN",
    role: "Batter",
    status: "RETIRED",
    formats: {
      ALL: { matches: 333, runs: 10868, highestScore: "214", hundreds: 8, fifties: 85 },
      TEST: { matches: 12, runs: 699, highestScore: "214", average: 43.68, hundreds: 1, fifties: 4 },
      ODI: { matches: 232, runs: 7805, highestScore: "125*", average: 50.68, hundreds: 7, fifties: 64 },
      T20I: { matches: 89, runs: 2364, highestScore: "97*", average: 37.52, hundreds: 0, fifties: 17 },
    },
  },
  {
    id: "jhulan-goswami",
    name: "Jhulan Goswami",
    gender: "WOMEN",
    role: "Bowler",
    status: "RETIRED",
    formats: {
      ALL: { matches: 284, wickets: 355, bestBowling: "6/31", fiveWickets: 5 },
      TEST: { matches: 12, wickets: 44, bestBowling: "5/25", bowlingAverage: 17.36, fiveWickets: 3 },
      ODI: { matches: 204, wickets: 255, bestBowling: "6/31", bowlingAverage: 22.04, fiveWickets: 2, economy: 3.37 },
      T20I: { matches: 68, wickets: 56, bestBowling: "5/11", bowlingAverage: 21.94, fiveWickets: 1, economy: 5.45 },
    },
  },
  {
    id: "harmanpreet-kaur",
    name: "Harmanpreet Kaur",
    gender: "WOMEN",
    role: "All-Rounder",
    status: "ACTIVE",
    formats: {
      ALL: { matches: null, runs: null, highestScore: "171*" },
      TEST: { matches: null, runs: null, highestScore: "131" },
      ODI: { matches: null, runs: null, highestScore: "171*" },
      T20I: { matches: null, runs: null, highestScore: "103" },
      LEAGUE: { matches: null, runs: null },
    },
  },
  {
    id: "smriti-mandhana",
    name: "Smriti Mandhana",
    gender: "WOMEN",
    role: "Batter",
    status: "ACTIVE",
    formats: {
      ALL: { matches: null, runs: null, highestScore: "149" },
      TEST: { matches: null, runs: null, highestScore: "149" },
      ODI: { matches: null, runs: null, highestScore: "136" },
      T20I: { matches: null, runs: null, highestScore: "87" },
      LEAGUE: { matches: null, runs: null },
    },
  },
  {
    id: "shafali-verma",
    name: "Shafali Verma",
    gender: "WOMEN",
    role: "Batter",
    status: "ACTIVE",
    formats: {
      ALL: { matches: null, runs: null, highestScore: "205" },
      TEST: { matches: null, runs: null, highestScore: "205" },
      ODI: { matches: null, runs: null },
      T20I: { matches: null, runs: null },
      LEAGUE: { matches: null, runs: null },
    },
  },
  {
    id: "deepti-sharma",
    name: "Deepti Sharma",
    gender: "WOMEN",
    role: "All-Rounder",
    status: "ACTIVE",
    formats: {
      ALL: { matches: null, runs: null, wickets: null },
      TEST: { matches: null, runs: null, wickets: null },
      ODI: { matches: null, runs: null, wickets: null },
      T20I: { matches: null, runs: null, wickets: null },
      LEAGUE: { matches: null, runs: null, wickets: null },
    },
  },
  {
    id: "richa-ghosh",
    name: "Richa Ghosh",
    gender: "WOMEN",
    role: "Wicketkeeper",
    status: "ACTIVE",
    formats: {
      ALL: { matches: null, runs: null },
      ODI: { matches: null, runs: null },
      T20I: { matches: null, runs: null },
      LEAGUE: { matches: null, runs: null },
    },
  },
  {
    id: "jemimah-rodrigues",
    name: "Jemimah Rodrigues",
    gender: "WOMEN",
    role: "Batter",
    status: "ACTIVE",
    formats: {
      ALL: { matches: null, runs: null },
      ODI: { matches: null, runs: null },
      T20I: { matches: null, runs: null },
      LEAGUE: { matches: null, runs: null },
    },
  },
];
