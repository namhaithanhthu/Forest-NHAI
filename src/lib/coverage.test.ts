import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeCoverage, type CoverageFood, type CoverageLink } from "./coverage";

const now = new Date("2026-12-17T00:00:00Z");
const recent = "2026-12-01T00:00:00Z";
const old = "2026-06-01T00:00:00Z";

const foods: CoverageFood[] = [
  { id: 1, name: "Phở bò", slug: "pho-bo", active: true },
  { id: 2, name: "Bún chả", slug: "bun-cha", active: true },
  { id: 3, name: "Gỏi cuốn", slug: "goi-cuon", active: true },
  { id: 4, name: "Pizza", slug: "pizza", active: true },
];

function link(foodId: number, status: CoverageLink["status"], extra: Partial<CoverageLink> = {}): CoverageLink {
  return {
    foodId,
    status,
    lastCheckedAt: status === "verified" ? recent : null,
    priceAmount: null,
    priceVerification: null,
    priceUpdatedAt: null,
    ...extra,
  };
}

const opts = { now, target: 3, launchFoods: ["Phở bò", "Bún chả", "Gỏi cuốn"], expiryDays: 90, priceFreshnessDays: 90 };

const find = (r: ReturnType<typeof computeCoverage>, name: string) => r.foods.find((f) => f.name === name)!;

describe("computeCoverage (BR-063)", () => {
  it("counts each status per food, treating old verifications as expired", () => {
    const r = computeCoverage(
      foods,
      [
        link(1, "verified"),
        link(1, "verified", { lastCheckedAt: old }),
        link(1, "unverified"),
        link(1, "rejected"),
        link(1, "expired"),
      ],
      opts,
    );
    const pho = find(r, "Phở bò");
    assert.deepEqual(
      { v: pho.verified, u: pho.unverified, e: pho.expired, x: pho.rejected },
      { v: 1, u: 1, e: 2, x: 1 },
    );
    assert.equal(pho.missing, 2);
    assert.equal(pho.meetsTarget, false);
  });

  it("flags a launch food with no restaurants at all", () => {
    const r = computeCoverage(foods, [], opts);
    const goi = find(r, "Gỏi cuốn");
    assert.equal(goi.isLaunchFood, true);
    assert.equal(goi.verified + goi.unverified + goi.expired, 0);
    assert.equal(goi.missing, 3);
    assert.equal(goi.meetsTarget, false);
  });

  it("is ready only when every launch food meets the target", () => {
    const three = (id: number) => [link(id, "verified"), link(id, "verified"), link(id, "verified")];
    const almost = computeCoverage(foods, [...three(1), ...three(2), link(3, "verified")], opts);
    assert.equal(almost.launchFoodsReady, 2);
    assert.equal(almost.ready, false);

    const done = computeCoverage(foods, [...three(1), ...three(2), ...three(3)], opts);
    assert.equal(done.launchFoodsReady, 3);
    assert.equal(done.ready, true);
  });

  it("uses the target from options", () => {
    const r = computeCoverage(foods, [link(2, "verified")], { ...opts, target: 1 });
    assert.equal(find(r, "Bún chả").meetsTarget, true);
    assert.equal(r.target, 1);
  });

  it("counts only verified, fresh prices on verified links", () => {
    const priced = { priceAmount: 50000, priceVerification: "verified" as const, priceUpdatedAt: recent };
    const r = computeCoverage(
      foods,
      [
        link(1, "verified", priced),
        link(1, "verified", { ...priced, priceVerification: "estimated" }),
        link(1, "verified", { ...priced, priceUpdatedAt: old }),
        link(1, "unverified", priced),
      ],
      opts,
    );
    assert.equal(find(r, "Phở bò").verifiedPrices, 1);
  });

  it("does not count an inactive food as covered", () => {
    const inactive = foods.map((f) => (f.id === 2 ? { ...f, active: false } : f));
    const r = computeCoverage(inactive, [link(2, "verified"), link(2, "verified"), link(2, "verified")], opts);
    assert.equal(find(r, "Bún chả").meetsTarget, false);
  });

  it("reports launch foods missing from the catalog and is never ready then", () => {
    const r = computeCoverage(foods, [], { ...opts, launchFoods: ["Phở bò", "Bánh khúc"] });
    assert.deepEqual(r.unknownLaunchFoods, ["Bánh khúc"]);
    assert.equal(r.launchFoodsTotal, 2);
    assert.equal(r.ready, false);
  });

  it("lists launch foods first, furthest from the target first", () => {
    const r = computeCoverage(foods, [link(1, "verified"), link(1, "verified"), link(2, "verified")], opts);
    assert.deepEqual(
      r.foods.map((f) => f.name),
      ["Gỏi cuốn", "Bún chả", "Phở bò", "Pizza"],
    );
  });

  it("puts foods with no restaurants before foods that have links to verify", () => {
    const r = computeCoverage(foods, [link(1, "unverified"), link(2, "unverified"), link(2, "unverified")], opts);
    assert.deepEqual(
      r.foods.filter((f) => f.isLaunchFood).map((f) => f.name),
      ["Gỏi cuốn", "Phở bò", "Bún chả"],
    );
  });
});
