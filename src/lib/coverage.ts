// Launch readiness: how many restaurants are verified for each food (BR-063).
// Pure functions so the counting can be tested without a database.

import { config } from "./config";
import { isPriceStale } from "./price";
import { effectiveStatus, type LinkStatus } from "./verification";

export type CoverageFood = { id: number; name: string; slug: string; active: boolean };

export type CoverageLink = {
  foodId: number;
  status: LinkStatus;
  lastCheckedAt: string | null;
  priceAmount: number | null;
  priceVerification: "verified" | "estimated" | null;
  priceUpdatedAt: string | null;
};

export type FoodCoverage = {
  id: number;
  name: string;
  slug: string;
  active: boolean;
  isLaunchFood: boolean;
  verified: number;
  unverified: number;
  expired: number;
  rejected: number;
  /** Verified, fresh prices on links that are currently verified. */
  verifiedPrices: number;
  /** Verified restaurants still needed to reach the target (0 when met). */
  missing: number;
  meetsTarget: boolean;
};

export type CoverageReport = {
  target: number;
  foods: FoodCoverage[];
  launchFoodsTotal: number;
  launchFoodsReady: number;
  /** Launch food names from config that are not in the catalog. */
  unknownLaunchFoods: string[];
  ready: boolean;
};

export type CoverageOptions = {
  now?: Date;
  target?: number;
  launchFoods?: readonly string[];
  expiryDays?: number;
  priceFreshnessDays?: number;
};

export function computeCoverage(
  foods: CoverageFood[],
  links: CoverageLink[],
  opts: CoverageOptions = {},
): CoverageReport {
  const now = opts.now ?? new Date();
  const target = opts.target ?? config.coverage.minVerifiedRestaurants;
  const launchNames = opts.launchFoods ?? config.coverage.launchFoods;
  const launchSet = new Set(launchNames);

  const byFood = new Map<number, FoodCoverage>();
  for (const f of foods) {
    byFood.set(f.id, {
      id: f.id,
      name: f.name,
      slug: f.slug,
      active: f.active,
      isLaunchFood: launchSet.has(f.name),
      verified: 0,
      unverified: 0,
      expired: 0,
      rejected: 0,
      verifiedPrices: 0,
      missing: 0,
      meetsTarget: false,
    });
  }

  for (const l of links) {
    const c = byFood.get(l.foodId);
    if (!c) continue;
    const status = effectiveStatus(l.status, l.lastCheckedAt, now, opts.expiryDays);
    c[status]++;
    if (
      status === "verified" &&
      l.priceAmount &&
      l.priceVerification === "verified" &&
      !isPriceStale(l.priceUpdatedAt, now, opts.priceFreshnessDays)
    ) {
      c.verifiedPrices++;
    }
  }

  const result = [...byFood.values()];
  for (const c of result) {
    // An inactive food is hidden from users, so it cannot count as covered.
    c.missing = c.active ? Math.max(0, target - c.verified) : target;
    c.meetsTarget = c.active && c.verified >= target;
  }

  // Launch foods first, then the ones furthest from the target, then those with
  // the fewest candidate links to verify (no restaurants at all comes first), then by name.
  const candidates = (c: FoodCoverage) => c.unverified + c.expired;
  result.sort(
    (a, b) =>
      Number(b.isLaunchFood) - Number(a.isLaunchFood) ||
      Number(a.meetsTarget) - Number(b.meetsTarget) ||
      b.missing - a.missing ||
      candidates(a) - candidates(b) ||
      a.name.localeCompare(b.name, "vi"),
  );

  const knownNames = new Set(foods.map((f) => f.name));
  const unknownLaunchFoods = launchNames.filter((n) => !knownNames.has(n));
  const launch = result.filter((c) => c.isLaunchFood);
  const launchFoodsReady = launch.filter((c) => c.meetsTarget).length;

  return {
    target,
    foods: result,
    launchFoodsTotal: launchNames.length,
    launchFoodsReady,
    unknownLaunchFoods,
    ready: unknownLaunchFoods.length === 0 && launchFoodsReady === launchNames.length,
  };
}
