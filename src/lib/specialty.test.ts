import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { claimLabel, isPublicSpecialty, parseSourceUrl, parseSpecialtyInput, SpecialtyInputError } from "./specialty";

const AREAS = ["Hà Nội", "Hoàn Kiếm"];

function form(over: Record<string, string | string[] | null> = {}): FormData {
  const base: Record<string, string | string[] | null> = {
    name: "Bún chả Hà Nội",
    description: "Grilled pork with rice vermicelli.",
    area: "Hà Nội",
    claimType: "local_popularity",
    sourceTitle: "City food guide, 2025",
    sourceUrl: "https://example.org/guide",
    status: "verified",
    notes: "",
    foodIds: ["3"],
    ...over,
  };
  const f = new FormData();
  for (const [k, v] of Object.entries(base)) {
    if (v === null) continue;
    for (const x of Array.isArray(v) ? v : [v]) f.append(k, x);
  }
  return f;
}

const rejects = (over: Record<string, string | string[] | null>, msg: RegExp) =>
  assert.throws(() => parseSpecialtyInput(form(over), AREAS), (e) => e instanceof SpecialtyInputError && msg.test(e.message));

describe("parseSpecialtyInput (BR-047)", () => {
  it("accepts a complete specialty", () => {
    const s = parseSpecialtyInput(form(), AREAS);
    assert.equal(s.name, "Bún chả Hà Nội");
    assert.equal(s.area, "Hà Nội");
    assert.equal(s.sourceUrl, "https://example.org/guide");
    assert.deepEqual(s.foodIds, [3]);
    assert.equal(s.notes, null);
  });

  it("requires a source for every claim, whatever the status (BR-048)", () => {
    rejects({ sourceTitle: "   " }, /source is required/i);
    rejects({ sourceTitle: null, status: "unverified" }, /source is required/i);
  });

  it("allows a source without a link, such as a book", () => {
    assert.equal(parseSpecialtyInput(form({ sourceUrl: "" }), AREAS).sourceUrl, null);
  });

  it("requires name, description and a related food", () => {
    rejects({ name: "" }, /name is required/i);
    rejects({ description: "" }, /description is required/i);
    rejects({ foodIds: [] }, /related food/i);
    rejects({ foodIds: ["abc", "-1"] }, /related food/i);
  });

  it("removes duplicate foods", () => {
    assert.deepEqual(parseSpecialtyInput(form({ foodIds: ["3", "3", "5"] }), AREAS).foodIds, [3, 5]);
  });

  it("only accepts supported areas, claim types and statuses", () => {
    rejects({ area: "Đà Nẵng" }, /supported area/i);
    rejects({ claimType: "famous" }, /origin or current local popularity/i);
    rejects({ status: "approved" }, /valid status/i);
  });

  it("limits text length", () => {
    rejects({ name: "x".repeat(101) }, /too long/i);
    rejects({ description: "x".repeat(1001) }, /too long/i);
  });
});

describe("parseSourceUrl", () => {
  it("accepts web links", () => {
    assert.equal(parseSourceUrl("http://example.org/a b"), "http://example.org/a%20b");
  });
  it("rejects other schemes and non-links", () => {
    assert.throws(() => parseSourceUrl("javascript:alert(1)"), SpecialtyInputError);
    assert.throws(() => parseSourceUrl("data:text/html,hi"), SpecialtyInputError);
    assert.throws(() => parseSourceUrl("example.org"), SpecialtyInputError);
  });
});

describe("public display (BR-048)", () => {
  it("shows only verified specialties", () => {
    assert.equal(isPublicSpecialty("verified"), true);
    assert.equal(isPublicSpecialty("unverified"), false);
    assert.equal(isPublicSpecialty("rejected"), false);
  });
  it("keeps origin apart from current popularity", () => {
    assert.match(claimLabel("origin", "Hà Nội"), /originated in Hà Nội/i);
    assert.doesNotMatch(claimLabel("local_popularity", "Hà Nội"), /origin/i);
    assert.match(claimLabel("local_popularity", "Hà Nội"), /popular in Hà Nội/i);
  });
});
