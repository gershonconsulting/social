// v4.82.0: report bundling — Daily brief, monthly categories in one email.
// Run: npx tsx tests/bundle.test.mts
import assert from "node:assert/strict";
import * as C0 from "../src/lib/reports/bundle/combine.ts";
const C = ((C0 as any).default ?? C0) as typeof C0;

// bodyOf: keeps the body, drops head/style/script/title.
const full = `<!DOCTYPE html><html><head><title>T</title><style>.x{}</style></head><body style="a"><div>Hello</div><script>x()</script></body></html>`;
assert.equal(C.bodyOf(full), "<div>Hello</div>");
assert.equal(C.bodyOf("<div>frag</div>"), "<div>frag</div>");
assert.equal(C.bodyOf(""), "");

// combineEmail: one document, TOC with anchors, sections in order, banner.
const html = C.combineEmail({
  title: "Daily brief",
  alerts: [{ level: "critical", text: "No collection <yesterday>" }],
  sections: [
    { id: "collection", title: "Collection", html: full },
    { id: "posting", title: "Posting", html: "<p>P</p>" },
    { id: "empty", title: "Empty", html: "  " },
  ],
});
assert.equal((html.match(/<body/g) || []).length, 1, "one body only");
assert.equal((html.match(/<html/g) || []).length, 1, "one html only");
assert.ok(html.includes('href="#collection"') && html.includes('id="posting"'));
assert.ok(html.indexOf("Hello") < html.indexOf("<p>P</p>"), "order kept");
assert.ok(!html.includes('id="empty"'), "empty sections dropped");
assert.ok(html.includes("No collection &lt;yesterday&gt;"), "alert escaped");
assert.ok(html.includes("Needs attention now"));
assert.ok(!html.includes("<script>"));
// single section → no TOC
assert.ok(!C.combineEmail({ title: "x", sections: [{ id: "a", title: "A", html: "<p>a</p>" }] }).includes("In this email"));

// Subject: the collection verdict leads.
const sub = (o: Partial<Parameters<typeof C.dailyBriefSubject>[0]>) =>
  C.dailyBriefSubject({ day: "Nov 22", workspace: "Gershon Consulting", collectionLevel: "ok", alerts: 0, ...o });
assert.equal(sub({ tail: "57 posts from 12 companies" }), "Social by Gershon.AI - Gershon Consulting - Daily brief Nov 22 - 57 posts from 12 companies");
assert.ok(sub({ collectionLevel: "critical" }).endsWith(" - Daily brief Nov 22 - ⚠ No collection"));
assert.ok(sub({ extensionCritical: true }).endsWith(" - ⚠ Extension out of date"));
assert.ok(sub({ alerts: 1 }).startsWith("Social by Gershon.AI - ") && sub({ alerts: 1 }).endsWith(" - ⚠ 1 alert"));

console.log("bundle: all assertions passed");
