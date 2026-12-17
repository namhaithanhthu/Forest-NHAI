// Data access for the admin area (US-024, US-025). Callers must check
// requireAdmin() first; validation here is the server-side check (BR-059).

import "server-only";
import { getDb } from "./db";
import { config } from "./config";
import { normalizeSearch, slugify } from "./text";
import { effectiveStatus, isLinkStatus, type LinkStatus } from "./verification";
import { computeCoverage, type CoverageLink, type CoverageReport } from "./coverage";
import { sortByPriority, type LinkFilter, type LinkSort, type QueueParams } from "./queue";

export type AdminLink = {
  id: number;
  restaurantId: number;
  restaurantName: string;
  restaurantAddress: string | null;
  foodId: number;
  foodName: string;
  status: LinkStatus;
  effectiveStatus: LinkStatus;
  evidenceSource: string | null;
  verifiedAt: string | null;
  lastCheckedAt: string | null;
  notes: string | null;
  priceAmount: number | null;
  priceCurrency: string | null;
  priceSource: string | null;
  priceVerification: "verified" | "estimated" | null;
  priceUpdatedAt: string | null;
  updatedAt: string;
};

const LINK_SELECT = `
  SELECT rf.id, rf.restaurant_id AS restaurantId, r.name AS restaurantName, r.address AS restaurantAddress,
         rf.food_id AS foodId, f.name AS foodName, rf.status, rf.evidence_source AS evidenceSource,
         rf.verified_at AS verifiedAt, rf.last_checked_at AS lastCheckedAt, rf.notes,
         rf.price_amount AS priceAmount, rf.price_currency AS priceCurrency, rf.price_source AS priceSource,
         rf.price_verification AS priceVerification, rf.price_updated_at AS priceUpdatedAt, rf.updated_at AS updatedAt
  FROM restaurant_foods rf
  JOIN restaurants r ON r.id = rf.restaurant_id
  JOIN foods f ON f.id = rf.food_id`;

export type { LinkFilter } from "./queue";

type LinkQuery = { filter?: LinkFilter; q?: string; foodId?: number | null; sort?: LinkSort; limit?: number };

function queryLinks(opts: LinkQuery): AdminLink[] {
  const params: (string | number)[] = [];
  const where: string[] = [];
  const recheck = opts.filter === "needs-recheck";
  if (opts.filter && opts.filter !== "all" && !recheck) {
    where.push("rf.status = ?");
    params.push(opts.filter);
  }
  if (recheck) where.push("rf.status IN ('verified','expired')");
  if (opts.foodId) {
    where.push("rf.food_id = ?");
    params.push(opts.foodId);
  }
  const q = normalizeSearch(opts.q ?? "");
  if (q) {
    where.push("(r.name_search LIKE ? OR f.name_search LIKE ?)");
    params.push(`%${q}%`, `%${q}%`);
  }
  const sql = `${LINK_SELECT} ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY rf.updated_at DESC, rf.id DESC`;
  let rows = (getDb().prepare(sql).all(...params) as Omit<AdminLink, "effectiveStatus">[]).map((l) => ({
    ...l,
    effectiveStatus: effectiveStatus(l.status, l.lastCheckedAt),
  }));
  // A verified link past the verification period needs a recheck (BR-017).
  if (recheck) rows = rows.filter((l) => l.effectiveStatus === "expired");
  else if (opts.filter === "verified") rows = rows.filter((l) => l.effectiveStatus === "verified");
  return rows;
}

export function listLinks(opts: LinkQuery = {}) {
  const report = coverageReport();
  const coverage = new Map(report.foods.map((c) => [c.id, c]));
  let rows = queryLinks(opts);
  if (opts.sort === "priority") rows = sortByPriority(rows, coverage);
  return { total: rows.length, links: rows.slice(0, opts.limit ?? 100), coverage };
}

/** Ids of every link in a queue, in display order. */
export function queueIds(p: QueueParams): number[] {
  return listLinks({ ...p, limit: Number.MAX_SAFE_INTEGER }).links.map((l) => l.id);
}

export function linkCounts(foodId?: number | null) {
  const rows = queryLinks({ foodId });
  const counts: Record<LinkFilter, number> = { all: rows.length, unverified: 0, verified: 0, rejected: 0, "needs-recheck": 0 };
  for (const l of rows) {
    if (l.effectiveStatus === "expired") counts["needs-recheck"]++;
    else if (l.effectiveStatus in counts) counts[l.effectiveStatus as "unverified" | "verified" | "rejected"]++;
  }
  return counts;
}

export function listFoodOptions() {
  return getDb().prepare("SELECT id, name FROM foods ORDER BY name").all() as { id: number; name: string }[];
}

export function getLink(id: number): AdminLink | null {
  const l = getDb().prepare(`${LINK_SELECT} WHERE rf.id = ?`).get(id) as Omit<AdminLink, "effectiveStatus"> | undefined;
  return l ? { ...l, effectiveStatus: effectiveStatus(l.status, l.lastCheckedAt) } : null;
}

export function searchRestaurantsAdmin(q: string, limit = 25) {
  const n = normalizeSearch(q);
  if (!n) return [];
  return getDb()
    .prepare(
      `SELECT id, name, address, amenity FROM restaurants WHERE name_search LIKE ? AND status != 'inactive'
       ORDER BY CASE WHEN name_search LIKE ? THEN 0 ELSE 1 END, name LIMIT ?`,
    )
    .all(`%${n}%`, `${n}%`, limit) as { id: number; name: string; address: string | null; amenity: string | null }[];
}

export function listFoodsAdmin() {
  return getDb()
    .prepare(
      `SELECT f.id, f.name, f.slug, f.active, f.description, c.name AS categoryName,
              (SELECT COUNT(*) FROM restaurant_foods rf WHERE rf.food_id = f.id AND rf.status = 'verified') AS verifiedLinks,
              (SELECT COUNT(*) FROM restaurant_foods rf WHERE rf.food_id = f.id AND rf.status = 'unverified') AS unverifiedLinks
       FROM foods f JOIN categories c ON c.id = f.category_id ORDER BY c.sort_order, f.name`,
    )
    .all() as {
    id: number;
    name: string;
    slug: string;
    active: number;
    description: string | null;
    categoryName: string;
    verifiedLinks: number;
    unverifiedLinks: number;
  }[];
}

/** Launch readiness per food (BR-063). */
export function coverageReport(): CoverageReport {
  const db = getDb();
  const foods = (
    db.prepare("SELECT id, name, slug, active FROM foods").all() as { id: number; name: string; slug: string; active: number }[]
  ).map((f) => ({ ...f, active: f.active === 1 }));
  const links = db
    .prepare(
      `SELECT food_id AS foodId, status, last_checked_at AS lastCheckedAt, price_amount AS priceAmount,
              price_verification AS priceVerification, price_updated_at AS priceUpdatedAt
       FROM restaurant_foods`,
    )
    .all() as CoverageLink[];
  return computeCoverage(foods, links);
}

// ---------------------------------------------------------------------------
// Validation

export type LinkInput = {
  status: LinkStatus;
  evidenceSource: string | null;
  notes: string | null;
  priceAmount: number | null;
  priceVerification: "verified" | "estimated" | null;
  priceSource: string | null;
  markChecked: boolean;
};

const MAX_TEXT = 500;

function text(v: FormDataEntryValue | null, max = MAX_TEXT): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (!t) return null;
  if (t.length > max) throw new ValidationError(`Text is too long (max ${max} characters).`);
  return t;
}

export class ValidationError extends Error {}

export function parseLinkInput(form: FormData): LinkInput {
  const status = form.get("status");
  if (!isLinkStatus(status)) throw new ValidationError("Choose a valid status.");
  const evidenceSource = text(form.get("evidenceSource"));
  if (status === "verified" && !evidenceSource) {
    throw new ValidationError("A verified link needs an evidence source (BR-015).");
  }
  const rawPrice = text(form.get("priceAmount"), 20);
  let priceAmount: number | null = null;
  if (rawPrice) {
    const n = Number(rawPrice.replace(/[.,\s]/g, ""));
    if (!Number.isInteger(n) || n <= 0 || n > 100_000_000) throw new ValidationError("Price must be a whole number of VND.");
    priceAmount = n;
  }
  const pv = form.get("priceVerification");
  const priceVerification = pv === "verified" || pv === "estimated" ? pv : null;
  if (priceAmount && !priceVerification) throw new ValidationError("Say whether the price is verified or estimated.");
  return {
    status,
    evidenceSource,
    notes: text(form.get("notes"), 1000),
    priceAmount,
    priceVerification: priceAmount ? priceVerification : null,
    priceSource: priceAmount ? text(form.get("priceSource")) : null,
    markChecked: form.get("markChecked") === "on" || status === "verified",
  };
}

function now() {
  return new Date().toISOString();
}

export function createLink(restaurantId: number, foodId: number, input: LinkInput): number {
  const db = getDb();
  if (!db.prepare("SELECT 1 FROM restaurants WHERE id = ?").get(restaurantId)) throw new ValidationError("Restaurant not found.");
  if (!db.prepare("SELECT 1 FROM foods WHERE id = ?").get(foodId)) throw new ValidationError("Food not found.");
  const existing = db.prepare("SELECT id FROM restaurant_foods WHERE restaurant_id = ? AND food_id = ?").get(restaurantId, foodId) as
    | { id: number }
    | undefined;
  if (existing) {
    updateLink(existing.id, input);
    return existing.id;
  }
  const t = now();
  const res = db
    .prepare(
      `INSERT INTO restaurant_foods (restaurant_id, food_id, status, evidence_source, verified_at, last_checked_at, notes,
         price_amount, price_currency, price_source, price_verification, price_updated_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      restaurantId,
      foodId,
      input.status,
      input.evidenceSource,
      input.status === "verified" ? t : null,
      input.markChecked ? t : null,
      input.notes,
      input.priceAmount,
      input.priceAmount ? config.prices.currency : null,
      input.priceSource,
      input.priceVerification,
      input.priceAmount ? t : null,
      t,
      t,
    );
  return Number(res.lastInsertRowid);
}

export function updateLink(id: number, input: LinkInput) {
  const db = getDb();
  const cur = getLink(id);
  if (!cur) throw new ValidationError("Link not found.");
  const t = now();
  const priceChanged = input.priceAmount !== cur.priceAmount || input.priceVerification !== cur.priceVerification;
  db.prepare(
    `UPDATE restaurant_foods SET status = ?, evidence_source = ?, verified_at = ?, last_checked_at = ?, notes = ?,
       price_amount = ?, price_currency = ?, price_source = ?, price_verification = ?, price_updated_at = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    input.status,
    input.evidenceSource,
    input.status === "verified" ? (cur.status === "verified" && !input.markChecked ? cur.verifiedAt : t) : cur.verifiedAt,
    input.markChecked ? t : cur.lastCheckedAt,
    input.notes,
    input.priceAmount,
    input.priceAmount ? cur.priceCurrency ?? config.prices.currency : null,
    input.priceSource,
    input.priceVerification,
    input.priceAmount ? (priceChanged ? t : cur.priceUpdatedAt) : null,
    t,
    id,
  );
}

export function deleteLink(id: number) {
  getDb().prepare("DELETE FROM restaurant_foods WHERE id = ?").run(id);
}

export function createFood(form: FormData): string {
  const name = text(form.get("name"), 100);
  if (!name) throw new ValidationError("Name is required.");
  const categoryId = Number(form.get("categoryId"));
  const db = getDb();
  if (!db.prepare("SELECT 1 FROM categories WHERE id = ?").get(categoryId)) throw new ValidationError("Choose a category.");
  const slug = slugify(name);
  if (!slug) throw new ValidationError("Name must contain letters or numbers.");
  // Duplicate check by normalized name (US-024).
  if (db.prepare("SELECT 1 FROM foods WHERE slug = ? OR name_search = ?").get(slug, normalizeSearch(name))) {
    throw new ValidationError(`A food named "${name}" already exists.`);
  }
  db.prepare(
    "INSERT INTO foods (name, slug, name_search, description, category_id, source) VALUES (?, ?, ?, ?, ?, 'admin')",
  ).run(name, slug, normalizeSearch(name), text(form.get("description"), 1000), categoryId);
  return name;
}

export function setFoodActive(id: number, active: boolean) {
  getDb().prepare("UPDATE foods SET active = ?, updated_at = ? WHERE id = ?").run(active ? 1 : 0, now(), id);
}
