// Data access for local specialties (US-019, BR-047, BR-048).
// Public functions return verified specialties only. Admin functions must be
// called after requireAdmin().

import "server-only";
import { getDb } from "./db";
import { normalizeSearch, slugify } from "./text";
import { SpecialtyInputError, type ClaimType, type SpecialtyInput, type SpecialtyStatus } from "./specialty";

export type SpecialtyFood = { id: number; name: string; slug: string; categoryEmoji: string; active: boolean };

export type Specialty = {
  id: number;
  name: string;
  slug: string;
  description: string;
  area: string;
  claimType: ClaimType;
  sourceTitle: string;
  sourceUrl: string | null;
  status: SpecialtyStatus;
  verifiedAt: string | null;
  notes: string | null;
  updatedAt: string;
  foods: SpecialtyFood[];
};

const SELECT = `
  SELECT id, name, slug, description, area, claim_type AS claimType, source_title AS sourceTitle,
         source_url AS sourceUrl, status, verified_at AS verifiedAt, notes, updated_at AS updatedAt
  FROM specialties`;

function withFoods(rows: Omit<Specialty, "foods">[], activeOnly: boolean): Specialty[] {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const foods = getDb()
    .prepare(
      `SELECT sf.specialty_id AS specialtyId, f.id, f.name, f.slug, c.emoji AS categoryEmoji, f.active
       FROM specialty_foods sf JOIN foods f ON f.id = sf.food_id JOIN categories c ON c.id = f.category_id
       WHERE sf.specialty_id IN (${ids.map(() => "?").join(",")}) ${activeOnly ? "AND f.active = 1" : ""}
       ORDER BY f.name`,
    )
    .all(...ids) as (Omit<SpecialtyFood, "active"> & { specialtyId: number; active: number })[];
  return rows.map((r) => ({
    ...r,
    foods: foods
      .filter((f) => f.specialtyId === r.id)
      .map(({ specialtyId: _s, active, ...f }) => ({ ...f, active: active === 1 })),
  }));
}

// ---------------------------------------------------------------------------
// Public

export function listPublicSpecialties(area?: string): Specialty[] {
  const rows = getDb()
    .prepare(`${SELECT} WHERE status = 'verified' ${area ? "AND area = ?" : ""} ORDER BY area, name`)
    .all(...(area ? [area] : [])) as Omit<Specialty, "foods">[];
  return withFoods(rows, true);
}

export function getPublicSpecialty(slug: string): Specialty | null {
  const row = getDb().prepare(`${SELECT} WHERE slug = ? AND status = 'verified'`).get(slug) as
    | Omit<Specialty, "foods">
    | undefined;
  return row ? withFoods([row], true)[0] : null;
}

/** Verified specialties that include a food, for the food page. */
export function specialtiesForFood(foodId: number): { name: string; slug: string; area: string; claimType: ClaimType }[] {
  return getDb()
    .prepare(
      `SELECT s.name, s.slug, s.area, s.claim_type AS claimType
       FROM specialty_foods sf JOIN specialties s ON s.id = sf.specialty_id
       WHERE sf.food_id = ? AND s.status = 'verified' ORDER BY s.name`,
    )
    .all(foodId) as { name: string; slug: string; area: string; claimType: ClaimType }[];
}

// ---------------------------------------------------------------------------
// Admin

export function listSpecialtiesAdmin(): Specialty[] {
  const rows = getDb()
    .prepare(`${SELECT} ORDER BY CASE status WHEN 'unverified' THEN 0 WHEN 'verified' THEN 1 ELSE 2 END, name`)
    .all() as Omit<Specialty, "foods">[];
  return withFoods(rows, false);
}

export function getSpecialtyAdmin(id: number): Specialty | null {
  const row = getDb().prepare(`${SELECT} WHERE id = ?`).get(id) as Omit<Specialty, "foods"> | undefined;
  return row ? withFoods([row], false)[0] : null;
}

function now() {
  return new Date().toISOString();
}

function checkFoods(foodIds: number[]) {
  const db = getDb();
  const found = db
    .prepare(`SELECT COUNT(*) AS n FROM foods WHERE id IN (${foodIds.map(() => "?").join(",")})`)
    .get(...foodIds) as { n: number };
  if (found.n !== foodIds.length) throw new SpecialtyInputError("One of the related foods was not found.");
}

function checkUniqueName(name: string, exceptId?: number) {
  const slug = slugify(name);
  if (!slug) throw new SpecialtyInputError("Name must contain letters or numbers.");
  const clash = getDb()
    .prepare("SELECT id FROM specialties WHERE (slug = ? OR name_search = ?) AND id != ?")
    .get(slug, normalizeSearch(name), exceptId ?? 0);
  if (clash) throw new SpecialtyInputError(`A specialty named "${name}" already exists.`);
  return slug;
}

function setFoods(id: number, foodIds: number[]) {
  const db = getDb();
  db.prepare("DELETE FROM specialty_foods WHERE specialty_id = ?").run(id);
  const ins = db.prepare("INSERT INTO specialty_foods (specialty_id, food_id) VALUES (?, ?)");
  for (const f of foodIds) ins.run(id, f);
}

function inTransaction<T>(fn: () => T): T {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function createSpecialty(input: SpecialtyInput): number {
  checkFoods(input.foodIds);
  const slug = checkUniqueName(input.name);
  return inTransaction(() => {
    const t = now();
    const res = getDb()
      .prepare(
        `INSERT INTO specialties (name, slug, name_search, description, area, claim_type, source_title, source_url,
           status, verified_at, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.name,
        slug,
        normalizeSearch(input.name),
        input.description,
        input.area,
        input.claimType,
        input.sourceTitle,
        input.sourceUrl,
        input.status,
        input.status === "verified" ? t : null,
        input.notes,
        t,
        t,
      );
    const id = Number(res.lastInsertRowid);
    setFoods(id, input.foodIds);
    return id;
  });
}

/**
 * Updates a specialty. Any change to the claim, its area or its source needs
 * a new verification, so verified_at is reset whenever those change (BR-048:
 * information can be updated when better evidence appears).
 */
export function updateSpecialty(id: number, input: SpecialtyInput) {
  const cur = getSpecialtyAdmin(id);
  if (!cur) throw new SpecialtyInputError("Specialty not found.");
  checkFoods(input.foodIds);
  const slug = checkUniqueName(input.name, id);
  const t = now();
  const claimChanged =
    cur.claimType !== input.claimType ||
    cur.area !== input.area ||
    cur.sourceTitle !== input.sourceTitle ||
    cur.sourceUrl !== input.sourceUrl;
  const verifiedAt =
    input.status !== "verified" ? null : cur.status === "verified" && !claimChanged ? cur.verifiedAt : t;
  inTransaction(() => {
    getDb()
      .prepare(
        `UPDATE specialties SET name = ?, slug = ?, name_search = ?, description = ?, area = ?, claim_type = ?,
           source_title = ?, source_url = ?, status = ?, verified_at = ?, notes = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        input.name,
        slug,
        normalizeSearch(input.name),
        input.description,
        input.area,
        input.claimType,
        input.sourceTitle,
        input.sourceUrl,
        input.status,
        verifiedAt,
        input.notes,
        t,
        id,
      );
    setFoods(id, input.foodIds);
  });
}

export function deleteSpecialty(id: number) {
  getDb().prepare("DELETE FROM specialties WHERE id = ?").run(id);
}
