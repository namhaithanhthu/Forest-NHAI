import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanIntent, cleanPicks, parseChatInput, RateLimiter } from "./chat";

const known = { foods: ["Phở bò", "Bún chả"], categories: ["drinks"], placeTypes: ["cafe", "restaurant"] };

test("parseChatInput needs a final user message", () => {
  assert.ok("error" in parseChatInput({ messages: [] }));
  assert.ok("error" in parseChatInput({ messages: [{ role: "assistant", content: "hi" }] }));
  assert.ok("error" in parseChatInput({ messages: [{ role: "system", content: "x" }] }));
  assert.ok("error" in parseChatInput({ messages: [{ role: "user", content: "x".repeat(601) }] }));
});

test("parseChatInput uses the default center without a valid location", () => {
  const ok = parseChatInput({ messages: [{ role: "user", content: " phở " }], location: { lat: "x" } });
  assert.ok(!("error" in ok));
  assert.equal(ok.usingDefaultCenter, true);
  assert.equal(ok.messages[0].content, "phở");
  const withLoc = parseChatInput({ messages: [{ role: "user", content: "phở" }], location: { lat: 21.03, lng: 105.85 } });
  assert.ok(!("error" in withLoc));
  assert.deepEqual(withLoc.center, { lat: 21.03, lng: 105.85 });
});

test("cleanIntent keeps only known foods, categories and types", () => {
  const i = cleanIntent(
    { foods: ["pho bo", "Pizza"], categories: ["drinks", "nope"], place_types: ["cafe", "spa"], keywords: ["lẩu", "x"], max_distance_km: 50 },
    known,
  );
  assert.deepEqual(i.foods, ["Phở bò"]);
  assert.deepEqual(i.categories, ["drinks"]);
  assert.deepEqual(i.placeTypes, ["cafe"]);
  assert.deepEqual(i.keywords, ["lẩu"]);
  assert.equal(i.maxDistanceKm, 10);
  assert.equal(i.search, true);
  assert.equal(cleanIntent(null, known).search, true);
  assert.equal(cleanIntent({ search: false, reply: "Chào bạn" }, known).search, false);
});

test("cleanPicks drops unknown and duplicate ids and fills up to 5", () => {
  const picks = cleanPicks(
    [{ id: 3, reason: "gần" }, { id: 99, reason: "bịa" }, { id: 3, reason: "lặp" }, { id: "2", reason: "ok" }],
    [1, 2, 3, 4, 5, 6, 7],
  );
  assert.deepEqual(picks.map((p) => p.id), [3, 2, 1, 4, 5]);
  assert.equal(picks[0].reason, "gần");
  assert.equal(picks[2].reason, "");
  assert.deepEqual(cleanPicks("nonsense", [8, 9]).map((p) => p.id), [8, 9]);
});

test("RateLimiter blocks after the limit within the window", () => {
  const rl = new RateLimiter(2, 1000);
  assert.equal(rl.allow("a", 0), true);
  assert.equal(rl.allow("a", 10), true);
  assert.equal(rl.allow("a", 20), false);
  assert.equal(rl.allow("b", 20), true);
  assert.equal(rl.allow("a", 1500), true);
});
