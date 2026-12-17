// Pure helpers for the chat assistant: input validation, cleaning the model's
// answers, and a small rate limiter. No database or network access here.

import { config } from "./config";
import { isValidLatLng, type LatLng } from "./geo";
import { normalizeSearch } from "./text";

export type ChatTurn = { role: "user" | "assistant"; content: string };

export const CHAT_LIMITS = {
  maxTurns: 12, // only the latest turns are sent to the model
  maxChars: 600, // per message
  maxPicks: 5,
  maxCandidates: 30,
};

export type ChatInput = { messages: ChatTurn[]; center: LatLng; usingDefaultCenter: boolean };

/** Validate the request body. Returns an error message for bad input. */
export function parseChatInput(body: unknown): ChatInput | { error: string } {
  if (!body || typeof body !== "object") return { error: "Yêu cầu không hợp lệ." };
  const b = body as { messages?: unknown; location?: unknown };
  if (!Array.isArray(b.messages) || b.messages.length === 0) return { error: "Hãy nhập mong muốn của bạn." };

  const messages: ChatTurn[] = [];
  for (const m of b.messages.slice(-CHAT_LIMITS.maxTurns)) {
    if (!m || typeof m !== "object") return { error: "Tin nhắn không hợp lệ." };
    const { role, content } = m as { role?: unknown; content?: unknown };
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") {
      return { error: "Tin nhắn không hợp lệ." };
    }
    const text = content.trim().slice(0, role === "user" ? CHAT_LIMITS.maxChars : CHAT_LIMITS.maxChars * 2);
    if (text) messages.push({ role, content: text });
  }
  const rawLast = b.messages.at(-1) as { role?: unknown; content?: unknown };
  if (rawLast.role !== "user" || typeof rawLast.content !== "string" || !rawLast.content.trim()) {
    return { error: "Hãy nhập mong muốn của bạn." };
  }
  if (rawLast.content.trim().length > CHAT_LIMITS.maxChars) {
    return { error: `Tin nhắn dài quá, tối đa ${CHAT_LIMITS.maxChars} ký tự.` };
  }

  const loc = b.location as Partial<LatLng> | undefined;
  if (loc && isValidLatLng(loc)) return { messages, center: { lat: loc.lat, lng: loc.lng }, usingDefaultCenter: false };
  return { messages, center: { ...config.launchArea.center }, usingDefaultCenter: true };
}

export type Intent = {
  search: boolean;
  reply: string;
  foods: string[]; // exact food names from the catalog
  categories: string[]; // category slugs
  placeTypes: string[]; // amenity values
  keywords: string[];
  maxDistanceKm: number | null;
  summary: string;
};

const str = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const strList = (v: unknown, max = 6) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim()).slice(0, max) : [];

/** Clean the model's intent: keep only foods, categories and place types that exist. */
export function cleanIntent(
  raw: unknown,
  known: { foods: string[]; categories: string[]; placeTypes: string[] },
): Intent {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const foodByKey = new Map(known.foods.map((f) => [normalizeSearch(f), f]));
  const foods = [...new Set(strList(r.foods).map((f) => foodByKey.get(normalizeSearch(f))).filter((f): f is string => !!f))];
  const categories = [...new Set(strList(r.categories).filter((c) => known.categories.includes(c)))];
  const placeTypes = [...new Set(strList(r.place_types).filter((t) => known.placeTypes.includes(t)))];
  const keywords = [...new Set(strList(r.keywords).map((k) => k.slice(0, 40)).filter((k) => normalizeSearch(k).length >= 2))];
  const d = Number(r.max_distance_km);
  const maxDistanceKm = r.max_distance_km != null && Number.isFinite(d) && d > 0 ? Math.min(d, config.search.maxRadiusKm) : null;
  return {
    search: r.search !== false,
    reply: str(r.reply, 600),
    foods,
    categories,
    placeTypes,
    keywords,
    maxDistanceKm,
    summary: str(r.summary, 300),
  };
}

export type Pick = { id: number; reason: string };

/**
 * Keep the model's picks that are real candidates, without duplicates, at most
 * `max`. If it returned fewer than it could, fill up from the candidate order
 * so the user still gets up to five places.
 */
export function cleanPicks(raw: unknown, candidateIds: number[], max = CHAT_LIMITS.maxPicks): Pick[] {
  const allowed = new Set(candidateIds);
  const picks: Pick[] = [];
  const seen = new Set<number>();
  const list = Array.isArray(raw) ? raw : [];
  for (const p of list) {
    if (!p || typeof p !== "object") continue;
    const id = Number((p as { id?: unknown }).id);
    if (!allowed.has(id) || seen.has(id)) continue;
    seen.add(id);
    picks.push({ id, reason: str((p as { reason?: unknown }).reason, 280) });
    if (picks.length === max) return picks;
  }
  for (const id of candidateIds) {
    if (picks.length === max) break;
    if (seen.has(id)) continue;
    seen.add(id);
    picks.push({ id, reason: "" });
  }
  return picks;
}

/** Fixed-window rate limiter kept in memory (one server process). */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  private readonly limit: number;
  private readonly windowMs: number;
  constructor(limit: number, windowMs: number) {
    this.limit = limit;
    this.windowMs = windowMs;
  }

  /** Records a hit and returns true when the key is still within its limit. */
  allow(key: string, now = Date.now()): boolean {
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > 5000) {
      for (const [k, v] of this.hits) if (v.every((t) => now - t >= this.windowMs)) this.hits.delete(k);
    }
    return true;
  }
}
