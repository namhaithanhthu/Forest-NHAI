// The admin verification queue (US-025): which restaurant-food links to check first.
// Pure functions so ordering and navigation can be tested without a database.

import type { FoodCoverage } from "./coverage";

export const LINK_FILTERS = ["unverified", "needs-recheck", "verified", "rejected", "all"] as const;
export type LinkFilter = (typeof LINK_FILTERS)[number];

export const LINK_SORTS = ["priority", "recent"] as const;
export type LinkSort = (typeof LINK_SORTS)[number];

export type QueueParams = {
  filter: LinkFilter;
  foodId: number | null;
  q: string;
  sort: LinkSort;
};

/** Filters where the admin is working through links still to check. */
export function isWorkFilter(filter: LinkFilter): boolean {
  return filter === "unverified" || filter === "needs-recheck";
}

type RawParams = { filter?: string | null; foodId?: string | null; q?: string | null; sort?: string | null };

/** Reads queue parameters from a URL, falling back to safe defaults. */
export function parseQueueParams(raw: RawParams): QueueParams {
  const filter = (LINK_FILTERS as readonly string[]).includes(raw.filter ?? "")
    ? (raw.filter as LinkFilter)
    : "unverified";
  const n = Number(raw.foodId);
  const foodId = Number.isInteger(n) && n > 0 ? n : null;
  const q = (raw.q ?? "").trim().slice(0, 80);
  const sort = (LINK_SORTS as readonly string[]).includes(raw.sort ?? "")
    ? (raw.sort as LinkSort)
    : isWorkFilter(filter)
      ? "priority"
      : "recent";
  return { filter, foodId, q, sort };
}

/** Query string for a queue, without the leading "?". Defaults are left out. */
export function queueQuery(p: QueueParams, overrides: Partial<QueueParams> = {}): string {
  const v = { ...p, ...overrides };
  const s = new URLSearchParams();
  s.set("filter", v.filter);
  if (v.foodId) s.set("foodId", String(v.foodId));
  if (v.q) s.set("q", v.q);
  const defaultSort = isWorkFilter(v.filter) ? "priority" : "recent";
  if (v.sort !== defaultSort) s.set("sort", v.sort);
  return s.toString();
}

/**
 * 0: a launch food below the target, 1: another active food below the target,
 * 2: the food already meets the target, is inactive, or is unknown.
 */
export function priorityTier(c: FoodCoverage | undefined): 0 | 1 | 2 {
  if (!c || !c.active || c.meetsTarget) return 2;
  return c.isLaunchFood ? 0 : 1;
}

type SortableLink = { id: number; foodId: number; foodName: string; restaurantName: string };

/**
 * Links for the foods that most need verified restaurants come first: launch
 * foods below the target, the ones missing the most restaurants first.
 */
export function sortByPriority<T extends SortableLink>(links: T[], coverage: Map<number, FoodCoverage>): T[] {
  return [...links].sort((a, b) => {
    const ca = coverage.get(a.foodId);
    const cb = coverage.get(b.foodId);
    return (
      priorityTier(ca) - priorityTier(cb) ||
      (cb?.missing ?? 0) - (ca?.missing ?? 0) ||
      a.foodName.localeCompare(b.foodName, "vi") ||
      a.restaurantName.localeCompare(b.restaurantName, "vi") ||
      a.id - b.id
    );
  });
}

/**
 * The link to open after `currentId`. Takes the queue as it was before the
 * current link was saved, so saving a link that then leaves the queue still
 * moves forward. Returns null at the end of the queue.
 */
export function nextInQueue(ids: number[], currentId: number): number | null {
  const i = ids.indexOf(currentId);
  if (i === -1) return ids.find((id) => id !== currentId) ?? null;
  return ids[i + 1] ?? null;
}

/** Short reason shown next to a link in the queue. */
export function priorityLabel(c: FoodCoverage | undefined): string | null {
  if (!c || !c.active) return null;
  if (c.meetsTarget) return "Target met";
  const need = `needs ${c.missing} more verified`;
  return c.isLaunchFood ? `Launch food · ${need}` : need[0].toUpperCase() + need.slice(1);
}
