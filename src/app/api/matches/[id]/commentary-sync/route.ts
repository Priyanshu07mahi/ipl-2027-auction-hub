import { NextRequest, NextResponse } from "next/server";
import type {
  MatchCommentaryKind,
  MatchExternalCommentaryItem,
} from "@/types/matches";

interface RawProviderItem {
  id?: string | number;
  inningsIndex?: number;
  innings?: number;
  inning?: number;
  over?: string | number;
  overNumber?: string | number;
  ball?: string | number;
  text?: string;
  commentary?: string;
  commText?: string;
  description?: string;
  sourceLabel?: string;
  source?: string;
  kind?: string;
  event?: string;
  createdAtMs?: number;
  timestamp?: number;
  createdAt?: string;
}

function inferCommentaryKind(
  text: string,
  rawKind?: string
): MatchCommentaryKind {
  const k = (rawKind ?? "").trim().toLowerCase();
  if (
    k === "ball" ||
    k === "over" ||
    k === "wicket" ||
    k === "milestone" ||
    k === "drs" ||
    k === "note"
  ) {
    return k;
  }
  const lower = text.toLowerCase();
  if (
    k.includes("wicket") ||
    /\b(wicket!?|out!?|bowled|caught|c & b|lbw|stumped|run out|hit wicket)\b/i.test(
      lower
    )
  ) {
    return "wicket";
  }
  if (
    k.includes("drs") ||
    k.includes("review") ||
    /\b(drs|umpire'?s call|third umpire|reviewed|overturned)\b/i.test(lower)
  ) {
    return "drs";
  }
  if (
    k.includes("milestone") ||
    /\b(fifty|half[- ]century|century|double century|50\*?|100\*?|150\*?|200\*?|5-wicket|five-for|3-wicket)\b/i.test(
      lower
    )
  ) {
    return "milestone";
  }
  if (
    k.includes("over") ||
    /\b(end of over|over summary|after \d+ overs?)\b/i.test(lower)
  ) {
    return "over";
  }
  return "ball";
}

function normalizeProviderItems(
  rawList: RawProviderItem[],
  defaults: {
    sourceLabel: string;
    inningsIndex: number;
    nowMs: number;
  }
): MatchExternalCommentaryItem[] {
  const result: MatchExternalCommentaryItem[] = [];

  rawList.forEach((raw, idx) => {
    const text = String(
      raw.text ?? raw.commText ?? raw.commentary ?? raw.description ?? ""
    ).trim();
    if (!text) return;

    const innRaw =
      typeof raw.inningsIndex === "number"
        ? raw.inningsIndex
        : typeof raw.innings === "number"
          ? Math.max(0, raw.innings - 1)
          : typeof raw.inning === "number"
            ? Math.max(0, raw.inning - 1)
            : defaults.inningsIndex;

    const overRaw = String(
      raw.over ?? raw.overNumber ?? raw.ball ?? "0.0"
    ).trim();
    const parsedTime =
      typeof raw.createdAtMs === "number" && Number.isFinite(raw.createdAtMs)
        ? raw.createdAtMs
        : typeof raw.timestamp === "number" && Number.isFinite(raw.timestamp)
          ? raw.timestamp > 1e12
            ? raw.timestamp
            : raw.timestamp * 1000
          : raw.createdAt
            ? Date.parse(raw.createdAt)
            : NaN;

    const createdAtMs =
      Number.isFinite(parsedTime) && parsedTime > 0
        ? Math.round(parsedTime)
        : defaults.nowMs - idx;

    const source =
      String(raw.sourceLabel ?? raw.source ?? "").trim() ||
      defaults.sourceLabel;

    result.push({
      id: String(raw.id ?? "").trim() || `ext-${createdAtMs}-${idx}`,
      inningsIndex: Math.max(0, Math.round(innRaw)),
      over: overRaw || "0.0",
      text,
      sourceLabel: source,
      kind: inferCommentaryKind(text, raw.kind ?? raw.event),
      createdAtMs,
    });
  });

  return result;
}

function parseRawCommentaryLines(
  rawLines: string,
  defaults: {
    sourceLabel: string;
    inningsIndex: number;
    nowMs: number;
  }
): MatchExternalCommentaryItem[] {
  const lines = rawLines
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items: RawProviderItem[] = lines.map((line) => {
    const piped = line.match(
      /^(\d+(?:\.\d+)?)\s*(?:\||::|—|-|:)\s*(.+)$/
    );
    if (piped) {
      return {
        over: piped[1],
        text: piped[2].trim(),
      };
    }
    return {
      over: "0.0",
      text: line,
    };
  });

  return normalizeProviderItems(items, defaults);
}

async function verifyAdminRequest(request: NextRequest): Promise<{
  ok: boolean;
  reason?: string;
}> {
  const syncSecret = process.env.COMMENTARY_SYNC_SECRET?.trim();
  const headerSecret = request.headers.get("x-admin-sync-secret")?.trim();
  if (syncSecret && headerSecret && headerSecret === syncSecret) {
    return { ok: true };
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const idToken = match?.[1]?.trim();
  if (!idToken) {
    return { ok: false, reason: "Missing admin authorization bearer token." };
  }

  const firebaseApiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim();
  if (!firebaseApiKey) {
    return {
      ok: false,
      reason: "Server Firebase configuration missing for token verification.",
    };
  }

  try {
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!verifyRes.ok) {
      return { ok: false, reason: "Invalid or expired admin session token." };
    }
    const payload = (await verifyRes.json()) as {
      users?: Array<{ email?: string; localId?: string }>;
    };
    const verifiedUser = payload.users?.[0];
    if (!verifiedUser?.localId) {
      return { ok: false, reason: "Admin user verification failed." };
    }

    const allowedEmails = process.env.ADMIN_ALLOWED_EMAILS?.split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    if (
      allowedEmails &&
      allowedEmails.length > 0 &&
      !allowedEmails.includes((verifiedUser.email ?? "").toLowerCase())
    ) {
      return { ok: false, reason: "Account is not authorized for sync." };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      reason: "Unable to verify admin token with Firebase Auth.",
    };
  }
}

function extractProviderList(jsonBody: unknown): RawProviderItem[] {
  if (Array.isArray(jsonBody)) {
    return jsonBody as RawProviderItem[];
  }
  if (jsonBody && typeof jsonBody === "object") {
    const obj = jsonBody as Record<string, unknown>;
    for (const key of ["items", "commentary", "commentaryList", "feed", "data"]) {
      if (Array.isArray(obj[key])) {
        return obj[key] as RawProviderItem[];
      }
    }
  }
  return [];
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authCheck = await verifyAdminRequest(request);
  if (!authCheck.ok) {
    return NextResponse.json(
      { ok: false, error: authCheck.reason || "Unauthorized" },
      { status: 401 }
    );
  }

  const { id: matchId } = await context.params;
  if (!matchId || !matchId.trim()) {
    return NextResponse.json(
      { ok: false, error: "Match ID is required." },
      { status: 400 }
    );
  }

  let body: {
    items?: RawProviderItem[];
    rawLines?: string;
    sourceLabel?: string;
    inningsIndex?: number;
    mode?: "auto" | "payload" | "provider";
  } = {};

  try {
    const textBody = await request.text();
    if (textBody.trim()) {
      body = JSON.parse(textBody) as typeof body;
    }
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const nowMs = Date.now();
  const defaultInningsIndex = Math.max(
    0,
    Math.round(Number(body.inningsIndex) || 0)
  );
  const providerSourceLabel =
    process.env.COMMENTARY_PROVIDER_SOURCE_LABEL?.trim() || "Live Match Wire";
  const sourceLabel = (body.sourceLabel ?? "").trim() || providerSourceLabel;

  const hasPayloadItems = Array.isArray(body.items) && body.items.length > 0;
  const hasRawLines =
    typeof body.rawLines === "string" && body.rawLines.trim().length > 0;

  if (body.mode !== "provider" && (hasPayloadItems || hasRawLines)) {
    const fromArray = hasPayloadItems
      ? normalizeProviderItems(body.items ?? [], {
          sourceLabel,
          inningsIndex: defaultInningsIndex,
          nowMs,
        })
      : [];
    const fromLines = hasRawLines
      ? parseRawCommentaryLines(body.rawLines ?? "", {
          sourceLabel,
          inningsIndex: defaultInningsIndex,
          nowMs: nowMs - fromArray.length,
        })
      : [];
    const items = [...fromArray, ...fromLines];

    return NextResponse.json({
      ok: true,
      mode: "payload",
      configured: true,
      matchId,
      items,
      count: items.length,
    });
  }

  const providerUrlRaw = process.env.COMMENTARY_PROVIDER_URL?.trim();
  if (!providerUrlRaw) {
    return NextResponse.json({
      ok: true,
      mode: "fallback",
      configured: false,
      matchId,
      items: [] as MatchExternalCommentaryItem[],
      count: 0,
      message:
        "No server commentary provider configured (COMMENTARY_PROVIDER_URL not set). Paste feed lines or configure provider env vars to pull automatically.",
    });
  }

  const resolvedUrl = providerUrlRaw.includes("{matchId}")
    ? providerUrlRaw.replaceAll("{matchId}", encodeURIComponent(matchId))
    : `${providerUrlRaw}${providerUrlRaw.includes("?") ? "&" : "?"}matchId=${encodeURIComponent(matchId)}`;

  const providerKey = process.env.COMMENTARY_PROVIDER_API_KEY?.trim();
  const providerKeyHeader =
    process.env.COMMENTARY_PROVIDER_KEY_HEADER?.trim() || "x-api-key";
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (providerKey) {
    headers[providerKeyHeader] = providerKey;
  }

  try {
    const res = await fetch(resolvedUrl, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return NextResponse.json(
        {
          ok: false,
          mode: "provider",
          configured: true,
          matchId,
          error: `Upstream commentary provider returned HTTP ${res.status}.`,
        },
        { status: 502 }
      );
    }

    const upstreamJson: unknown = await res.json();
    const rawItems = extractProviderList(upstreamJson);
    const items = normalizeProviderItems(rawItems, {
      sourceLabel,
      inningsIndex: defaultInningsIndex,
      nowMs,
    });

    return NextResponse.json({
      ok: true,
      mode: "provider",
      configured: true,
      matchId,
      items,
      count: items.length,
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        mode: "provider",
        configured: true,
        matchId,
        error: "Failed to fetch external commentary feed from provider.",
      },
      { status: 502 }
    );
  }
}
