# Food Nearby

Decide what to eat, then find nearby places that serve it. The MVP covers **Hoàn Kiếm, Hà Nội**.

- Product requirements: [`docs/PRD.md`](docs/PRD.md)
- Business rules (source of truth for logic): [`docs/BUSINESS_RULES.md`](docs/BUSINESS_RULES.md)

## What's in the MVP

| Feature | Stories / rules |
|---|---|
| **Home page chat assistant:** the user describes what they want in Vietnamese or English; DeepSeek reads the wish, the app searches its own place data, and DeepSeek picks the top 5 and explains why. Facts on each card (distance, type, dish status, price) come from the database, never from the model. Needs `DEEPSEEK_API_KEY`. Limited to 20 messages per visitor per 10 minutes. | `src/lib/agent.ts`, `/api/chat` |
| Browse food categories, search dishes with or without accents ("pho" finds "Phở") | US-001, US-002, BR-008 |
| Food detail page with nearby places that serve it, verified places first | US-003, US-004, BR-016, BR-029 |
| Nearby places on a list and a map, with distance, type, category and sort filters | US-005, US-007, US-012, BR-036 to BR-039 |
| Use my location (only on request), choose a landmark, or click the map | BR-001, BR-002, BR-005, US-013 |
| Restaurant detail page with directions, honest "Not available" for missing data | US-006, BR-012, BR-056 |
| Random dish picker with category filter and repeat avoidance | US-008, US-009, BR-031 to BR-035 |
| Admin: verify, reject and price restaurant-dish links; add and deactivate foods | US-024 (minimal), US-025, BR-015 to BR-018 |
| Admin verification queue: filter by dish and status, launch foods missing verified restaurants first, "Save and next" through the list | US-025, BR-015 to BR-017 |
| Coverage notice outside Hoàn Kiếm | BR-063 |
| Admin coverage page at `/admin/coverage`: verified, unverified and needs-recheck restaurants and verified prices per food, against the launch target | BR-063 |
| Local specialties at `/specialties`, each with its source, area and related foods; admin at `/admin/specialties`. Only verified ones are public. | US-019, BR-047, BR-048 |

**Data:** restaurants come from an OpenStreetMap snapshot in `data/osm-hoan-kiem.json` (© OpenStreetMap contributors, ODbL). Dish links guessed from place names and tags are stored as **unverified** and shown as "May serve this dish. Availability not confirmed." Only an admin can mark a link verified, and only with an evidence source.

Not in the MVP: budget filtering (needs verified prices first), user accounts, favorites, reviews, reports. See PRD section 14.

## Run it locally

Requires **Node.js 24 or newer** (uses the built-in `node:sqlite`).

```bash
npm install
cp .env.example .env.local   # then set ADMIN_PASSWORD and SESSION_SECRET
npm run dev                  # http://localhost:3000
```

On first start, the app creates `data/foodnearby.db` and fills it with the food catalog and the OpenStreetMap snapshot. The admin area is at `/admin`.

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` then `npm start` | Production build and server |
| `npm test` | Unit tests (Node's built-in test runner) |
| `npm run typecheck` | TypeScript check |
| `npm run fetch:osm` | Re-download the OpenStreetMap snapshot for Hoàn Kiếm |
| `npm run db:reset` | Delete the local database so it is rebuilt on next start. **Deletes admin-entered data.** |

## Project layout

```
src/
  app/                  pages and API routes (Next.js App Router)
    admin/              admin area (password protected, server-checked)
    api/restaurants     nearby search (GET)
    api/random          random dish (GET)
  components/           UI components (map, finder, random picker)
  data/catalog.ts       seed categories and foods, keywords for inferring links
  lib/
    config.ts           configurable defaults (radius, expiry, weights, launch area, launch foods)
    db.ts               SQLite schema and first-run seeding
    queries.ts          public read queries
    admin-data.ts       admin queries and validation
    verification.ts     link status rules (BR-015 to BR-017)
    coverage.ts         launch readiness per food (BR-063)
    queue.ts            verification queue order and navigation (US-025)
    specialty.ts        local specialty validation and wording (BR-047, BR-048)
    specialties.ts      local specialty queries
    score.ts            recommendation score (BR-025, BR-026)
    geo.ts, text.ts     distance and Vietnamese-aware search helpers
scripts/                OSM import, DB reset, test loader
data/                   OSM snapshot (committed) and local DB (ignored)
```

## Before a public launch

- Verify restaurant-dish links in Hoàn Kiếm until every launch food has enough verified restaurants (BR-063). The launch foods and the target (3 restaurants each) are `coverage` in `src/lib/config.ts`; progress is on `/admin/coverage`.
- Move map tiles off `tile.openstreetmap.org` to a commercial or self-hosted tile provider.
- Move from SQLite to a hosted database if you deploy to serverless hosting, which has no persistent disk.
- Review the defaults in `src/lib/config.ts` and BUSINESS_RULES.md section 17.
