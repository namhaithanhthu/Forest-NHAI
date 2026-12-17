import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { FoodCoverage } from "./coverage";
import {
  nextInQueue,
  parseQueueParams,
  priorityLabel,
  priorityTier,
  queueQuery,
  sortByPriority,
} from "./queue";

function cov(id: number, name: string, over: Partial<FoodCoverage> = {}): FoodCoverage {
  return {
    id,
    name,
    slug: name,
    active: true,
    isLaunchFood: false,
    verified: 0,
    unverified: 0,
    expired: 0,
    rejected: 0,
    verifiedPrices: 0,
    missing: 3,
    meetsTarget: false,
    ...over,
  };
}

describe("parseQueueParams", () => {
  it("defaults to unverified links in priority order", () => {
    assert.deepEqual(parseQueueParams({}), { filter: "unverified", foodId: null, q: "", sort: "priority" });
  });
  it("defaults to recent order outside the work filters", () => {
    assert.equal(parseQueueParams({ filter: "verified" }).sort, "recent");
    assert.equal(parseQueueParams({ filter: "needs-recheck" }).sort, "priority");
  });
  it("rejects unknown values", () => {
    const p = parseQueueParams({ filter: "drop table", foodId: "-4", sort: "random", q: "  phở  " });
    assert.deepEqual(p, { filter: "unverified", foodId: null, q: "phở", sort: "priority" });
    assert.equal(parseQueueParams({ foodId: "2.5" }).foodId, null);
  });
  it("limits the search text", () => {
    assert.equal(parseQueueParams({ q: "x".repeat(200) }).q.length, 80);
  });
});

describe("queueQuery", () => {
  it("round-trips through parseQueueParams", () => {
    const p = parseQueueParams({ filter: "needs-recheck", foodId: "7", q: "bún chả", sort: "recent" });
    assert.deepEqual(parseQueueParams(Object.fromEntries(new URLSearchParams(queueQuery(p)))), p);
  });
  it("leaves out the default sort", () => {
    assert.equal(queueQuery(parseQueueParams({})), "filter=unverified");
  });
});

describe("priority (US-025)", () => {
  const launchShort = cov(1, "Phở bò", { isLaunchFood: true, missing: 2, verified: 1 });
  const launchEmpty = cov(2, "Bún chả", { isLaunchFood: true, missing: 3 });
  const other = cov(3, "Cà phê", { missing: 3 });
  const done = cov(4, "Bánh mì", { isLaunchFood: true, missing: 0, verified: 3, meetsTarget: true });
  const coverage = new Map([launchShort, launchEmpty, other, done].map((c) => [c.id, c]));

  it("ranks launch foods below the target first", () => {
    assert.equal(priorityTier(launchShort), 0);
    assert.equal(priorityTier(other), 1);
    assert.equal(priorityTier(done), 2);
    assert.equal(priorityTier(undefined), 2);
    assert.equal(priorityTier(cov(5, "x", { active: false, isLaunchFood: true })), 2);
  });

  it("sorts launch foods missing the most restaurants first, coffee after, met targets last", () => {
    const l = (id: number, foodId: number, restaurantName: string) => ({
      id,
      foodId,
      foodName: coverage.get(foodId)!.name,
      restaurantName,
    });
    const sorted = sortByPriority(
      [l(1, 4, "A"), l(2, 3, "A"), l(3, 1, "B"), l(4, 2, "Z"), l(5, 1, "A"), l(6, 2, "A")],
      coverage,
    );
    assert.deepEqual(
      sorted.map((x) => x.id),
      [6, 4, 5, 3, 2, 1],
    );
  });

  it("labels why a link matters", () => {
    assert.equal(priorityLabel(launchShort), "Launch food · needs 2 more verified");
    assert.equal(priorityLabel(other), "Needs 3 more verified");
    assert.equal(priorityLabel(done), "Target met");
  });
});

describe("nextInQueue", () => {
  it("moves to the following link", () => {
    assert.equal(nextInQueue([5, 8, 2], 8), 2);
  });
  it("returns null at the end", () => {
    assert.equal(nextInQueue([5, 8, 2], 2), null);
    assert.equal(nextInQueue([], 2), null);
  });
  it("starts from the top when the current link is not in the queue", () => {
    assert.equal(nextInQueue([5, 8], 9), 5);
    assert.equal(nextInQueue([9], 9), null);
  });
});
