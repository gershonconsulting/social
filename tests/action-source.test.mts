// Pure unit test: npx tsx tests/action-source.test.mts — Olivier 2026-12-01: name the source (e.g. Cradle · Competitor), show the original content, say how to use it.
import assert from "node:assert/strict";
import * as M from "../src/lib/actions/source";
const { sourceOf, sourceHtml, kindLabel } = ((M as any).sourceOf ? M : (M as any).default) as typeof M;
const samples = [{ id: 3, company: "Cradle", kind: "COMPETITION", platform: "LinkedIn", date: "2026-11-28", text: "Cradle raises $73M to bring AI protein engineering to every lab", url: "https://www.linkedin.com/feed/update/urn:li:activity:1" }];
const src = sourceOf("Cradle — funding round (#3)", samples)!;
assert.equal(src.company, "Cradle");
assert.equal(kindLabel(src.kind), "Competitor");
assert.equal(sourceOf("topic mix", samples), null);
const h = sourceHtml(src, "Answer with MAbSilico's own in-silico design results — without naming Cradle.");
assert.ok(h.includes("Source: Cradle</b> · Competitor · LinkedIn"));
assert.ok(h.includes("Cradle raises $73M"));
assert.ok(h.includes("Open the original post"));
assert.ok(h.includes("How to use it:"));
assert.ok(!/gershon\.ai/.test(h), "no platform link");
console.log("ok: action source 8/8");
