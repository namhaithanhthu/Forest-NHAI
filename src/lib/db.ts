// SQLite database using Node's built-in node:sqlite (no native package to compile).
// The schema is created on first use. An empty database is seeded with the food
// catalog and the OpenStreetMap snapshot in data/osm-hoan-kiem.json.

import "server-only";
import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CATEGORIES, FOODS } from "@/data/catalog";
import { normalizeSearch, slugify } from "./text";
import { inferFoodNames, parseOsmElement, type OsmElement } from "./osm";

const DATA_DIR = join(process.cwd(), "data");
const DB_PATH = process.env.DATABASE_PATH ?? join(DATA_DIR, "foodnearby.db");
const OSM_SNAPSHOT = join(DATA_DIR, "osm-hoan-kiem.json");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS foods (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  name_search TEXT NOT NULL,
  description TEXT,
  category_id INTEGER NOT NULL REFERENCES categories(id),
  image_url TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  source TEXT NOT NULL DEFAULT 'seed',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_foods_category ON foods(category_id);

CREATE TABLE IF NOT EXISTS restaurants (
  id INTEGER PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'osm',
  provider_type TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  name TEXT NOT NULL,
  name_search TEXT NOT NULL,
  address TEXT,
  lat REAL,
  lng REAL,
  amenity TEXT,
  cuisine TEXT,
  opening_hours TEXT,
  phone TEXT,
  website TEXT,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active','temporarily_closed','permanently_closed','unverified','inactive')),
  source TEXT NOT NULL DEFAULT 'OpenStreetMap',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (provider, provider_type, provider_id)
);
CREATE INDEX IF NOT EXISTS idx_restaurants_geo ON restaurants(lat, lng);

CREATE TABLE IF NOT EXISTS restaurant_foods (
  id INTEGER PRIMARY KEY,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  food_id INTEGER NOT NULL REFERENCES foods(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (status IN ('unverified','verified','rejected','expired')),
  evidence_source TEXT,
  verified_at TEXT,
  last_checked_at TEXT,
  notes TEXT,
  price_amount INTEGER CHECK (price_amount IS NULL OR price_amount > 0),
  price_currency TEXT,
  price_source TEXT,
  price_verification TEXT CHECK (price_verification IS NULL OR price_verification IN ('verified','estimated')),
  price_updated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (restaurant_id, food_id)
);
CREATE INDEX IF NOT EXISTS idx_rf_food ON restaurant_foods(food_id, status);
CREATE INDEX IF NOT EXISTS idx_rf_restaurant ON restaurant_foods(restaurant_id);

-- Local specialties (BR-047, BR-048). Every specialty carries a source; only
-- verified ones are shown publicly. No specialties are seeded: each one is
-- added by an administrator together with its source.
CREATE TABLE IF NOT EXISTS specialties (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  name_search TEXT NOT NULL,
  description TEXT NOT NULL,
  area TEXT NOT NULL,
  claim_type TEXT NOT NULL CHECK (claim_type IN ('origin','local_popularity')),
  source_title TEXT NOT NULL CHECK (length(trim(source_title)) > 0),
  source_url TEXT,
  status TEXT NOT NULL DEFAULT 'unverified' CHECK (status IN ('unverified','verified','rejected')),
  verified_at TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_specialties_status ON specialties(status, area);

CREATE TABLE IF NOT EXISTS specialty_foods (
  specialty_id INTEGER NOT NULL REFERENCES specialties(id) ON DELETE CASCADE,
  food_id INTEGER NOT NULL REFERENCES foods(id) ON DELETE CASCADE,
  PRIMARY KEY (specialty_id, food_id)
);
CREATE INDEX IF NOT EXISTS idx_sf_food ON specialty_foods(food_id);
`;

const globalForDb = globalThis as unknown as { __foodNearbyDb?: DatabaseSync };

export function getDb(): DatabaseSync {
  if (globalForDb.__foodNearbyDb) return globalForDb.__foodNearbyDb;
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  returnPlainObjects(db);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  db.exec(SCHEMA);
  seedIfEmpty(db);
  globalForDb.__foodNearbyDb = db;
  return db;
}

/**
 * node:sqlite returns rows with a null prototype. React Server Components
 * refuse to pass those to Client Components, so copy every row into a plain object.
 */
function returnPlainObjects(db: DatabaseSync) {
  const prepare = db.prepare.bind(db);
  db.prepare = ((sql: string) => {
    const stmt = prepare(sql);
    const all = stmt.all.bind(stmt);
    const get = stmt.get.bind(stmt);
    stmt.all = ((...args: Parameters<typeof all>) => all(...args).map((row) => ({ ...row }))) as typeof stmt.all;
    stmt.get = ((...args: Parameters<typeof get>) => {
      const row = get(...args);
      return row ? { ...row } : row;
    }) as typeof stmt.get;
    return stmt;
  }) as typeof db.prepare;
}

function seedIfEmpty(db: DatabaseSync) {
  const hasFoods = (db.prepare("SELECT COUNT(*) AS n FROM foods").get() as { n: number }).n > 0;
  const hasRestaurants = (db.prepare("SELECT COUNT(*) AS n FROM restaurants").get() as { n: number }).n > 0;
  if (hasFoods && hasRestaurants) return;

  db.exec("BEGIN IMMEDIATE");
  try {
    if (!hasFoods) seedCatalog(db);
    if (!hasRestaurants) importOsmSnapshot(db);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

function seedCatalog(db: DatabaseSync) {
  const insCat = db.prepare("INSERT OR IGNORE INTO categories (slug, name, emoji, sort_order) VALUES (?, ?, ?, ?)");
  CATEGORIES.forEach((c, i) => insCat.run(c.slug, c.name, c.emoji, i));

  const catId = db.prepare("SELECT id FROM categories WHERE slug = ?");
  const insFood = db.prepare(
    "INSERT OR IGNORE INTO foods (name, slug, name_search, description, category_id, source) VALUES (?, ?, ?, ?, ?, 'seed')",
  );
  for (const f of FOODS) {
    const cat = catId.get(f.category) as { id: number } | undefined;
    if (!cat) throw new Error(`Unknown category ${f.category} for ${f.name}`);
    insFood.run(f.name, slugify(f.name), normalizeSearch(f.name), f.description, cat.id);
  }
}

function importOsmSnapshot(db: DatabaseSync) {
  if (!existsSync(OSM_SNAPSHOT)) {
    console.warn(`[db] No OSM snapshot at ${OSM_SNAPSHOT}. Run "npm run fetch:osm" to import restaurants.`);
    return;
  }
  const snapshot = JSON.parse(readFileSync(OSM_SNAPSHOT, "utf8")) as { elements: OsmElement[] };

  const insRest = db.prepare(`
    INSERT OR IGNORE INTO restaurants
      (provider, provider_type, provider_id, name, name_search, address, lat, lng, amenity, cuisine, opening_hours, phone, website, status)
    VALUES ('osm', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const findRest = db.prepare("SELECT id FROM restaurants WHERE provider = 'osm' AND provider_type = ? AND provider_id = ?");
  const foodIdByName = new Map(
    (db.prepare("SELECT id, name FROM foods").all() as { id: number; name: string }[]).map((f) => [f.name, f.id]),
  );
  const insLink = db.prepare(`
    INSERT OR IGNORE INTO restaurant_foods (restaurant_id, food_id, status, evidence_source)
    VALUES (?, ?, 'unverified', 'Inferred automatically from the OpenStreetMap name or tags')`);

  let places = 0;
  let links = 0;
  for (const el of snapshot.elements) {
    const r = parseOsmElement(el);
    if (!r) continue;
    insRest.run(
      r.osmType, String(r.osmId), r.name, normalizeSearch(r.name), r.address, r.lat, r.lng,
      r.amenity, r.cuisine, r.openingHours, r.phone, r.website, r.status,
    );
    const row = findRest.get(r.osmType, String(r.osmId)) as { id: number };
    places++;
    for (const foodName of inferFoodNames(r, FOODS)) {
      const foodId = foodIdByName.get(foodName);
      if (foodId && insLink.run(row.id, foodId).changes) links++;
    }
  }
  console.log(`[db] Imported ${places} OSM places and inferred ${links} unverified restaurant-food links.`);
}
