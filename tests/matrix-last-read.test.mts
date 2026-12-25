// v4.98.2 — Health "no scan for N days" counts READS, not new posts.
//   tsx tests/matrix-last-read.test.mts
import assert from "node:assert/strict";
import * as m from "../src/lib/matrix/last-read";
import * as g from "../src/lib/matrix/social-grade";
const watchFreshness: typeof import("../src/lib/matrix/last-read").watchFreshness = (m as any).watchFreshness ?? (m as any).default?.watchFreshness;
const gradeSocial: typeof import("../src/lib/matrix/social-grade").gradeSocial = (g as any).gradeSocial ?? (g as any).default?.gradeSocial;

const now = new Date("2026-12-23T14:00:00Z");
const h = (n: number) => new Date(now.getTime() - n * 3600e3);
const sinceCov = new Date(now.getTime() - 14 * 24 * 3600e3);
const ids = Array.from({ length: 12 }, (_, i) => "c" + i);

// Altavia-like: last NEW post 14 days ago, but every page read 31 h ago.
let imported = new Map(ids.map((id) => [id, { last: h(14 * 24 + 1), n30: 3 }]));
let lastRead = new Map(ids.map((id) => [id, h(31)]));
let f = watchFreshness(ids, { lastRead, sourceOf: new Map(), imported }, sinceCov);
assert.equal(f.last?.toISOString(), h(31).toISOString(), "last = last read, not last import");
assert.equal(f.covered, 12);
assert.equal(f.posts30, 36);
let grade = gradeSocial({ companies: 12, covered: f.covered, posts30: f.posts30, lastCollectedAt: f.last, now });
assert.equal(grade.level, "green", "pages read daily but quiet are not 'no scan'");

// Old behaviour reproduced: without reads the same client reads "no scan for 14d".
f = watchFreshness(ids, { lastRead: new Map(), sourceOf: new Map(), imported }, sinceCov);
grade = gradeSocial({ companies: 12, covered: f.covered, posts30: f.posts30, lastCollectedAt: f.last, now });
assert.equal(grade.level, "orange");
assert.match(grade.note, /no scan for 14d/);

// Mirrored company: read through its Gershon-workspace source.
imported = new Map();
lastRead = new Map([["src1", h(5)]]);
f = watchFreshness(["m1"], { lastRead, sourceOf: new Map([["m1", "src1"]]), imported }, sinceCov);
assert.equal(f.last?.toISOString(), h(5).toISOString(), "mirror counts its source's read");
assert.equal(f.covered, 1);

// A newer import (mirror-sync copy) still wins over an older read.
f = watchFreshness(["a"], { lastRead: new Map([["a", h(50)]]), sourceOf: new Map(), imported: new Map([["a", { last: h(2), n30: 1 }]]) }, sinceCov);
assert.equal(f.last?.toISOString(), h(2).toISOString());

// Collector really stopped (Gershon, Dec 21): still orange with the true age.
f = watchFreshness(ids, { lastRead: new Map(ids.map((id) => [id, h(45 + 24)])), sourceOf: new Map(), imported: new Map() }, sinceCov);
grade = gradeSocial({ companies: 12, covered: f.covered, posts30: f.posts30, lastCollectedAt: f.last, now });
assert.equal(grade.level, "orange");
assert.match(grade.note, /no scan for 3d/);

// Never read, never imported: no date, not covered.
f = watchFreshness(["x"], { lastRead: new Map(), sourceOf: new Map(), imported: new Map() }, sinceCov);
assert.equal(f.last, null); assert.equal(f.covered, 0); assert.equal(f.posts30, 0);

console.log("matrix-last-read: all passed");
