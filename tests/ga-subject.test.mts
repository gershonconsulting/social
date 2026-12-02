// v4.92.0 — Gershon.AI email subject standard (Olivier 2026-12-01): pure unit test, no DB.
// Run: npx tsx tests/ga-subject.test.mts
import assert from "node:assert/strict";
import * as GM from "../src/lib/email/ga-subject.ts";
import * as TM from "../src/lib/email/tp-subject.ts";
import * as AM from "../src/lib/alerts/render.ts";
const G = ((GM as any).gaSubject ? GM : (GM as any).default) as typeof GM;
const T = ((TM as any).talkingPointsRelay ? TM : (TM as any).default) as typeof TM;
const A = ((AM as any).alertSubject ? AM : (AM as any).default) as typeof AM;
let n = 0;
const eq = (a: unknown, b: unknown) => { assert.equal(a, b); n++; };

eq(G.gaSubject("Social", "Valos", "November 2026 results", ["224% of posting objective", "12 posts"]),
  "Social by Gershon.AI - Valos - November 2026 results - 224% of posting objective · 12 posts");
eq(G.gaSubject("Social", "", "Daily brief Dec 1"), "Social by Gershon.AI - Gershon Consulting - Daily brief Dec 1");
eq(G.gaSubject("Social", "All clients", "X", [null, "", false, "a"]), "Social by Gershon.AI - All clients - X - a");
eq(G.knownClientOf("amos.lee@meteorbiotech.com"), "Meteor Biotech");
eq(G.knownClientOf("someone@unknown.example"), null);
eq(G.isGaSubject("Talking Points by Gershon.AI - Valos - Talking points"), true);
eq(G.withSubjectFooter("<html><body><p>x</p></body></html>", "Task #07 · held, not sent to client").includes("Task #07 · held, not sent to client</div></body>"), true);

// Talking Points relay: prefix → footer, client = company from recipients.
const r1 = T.talkingPointsRelay("[TP-12] TEST Talking points for your Dec 3 call", ["dmitri.petratchenko@valos.it"]);
eq(r1.subject, "Talking Points by Gershon.AI - Valos - Talking points for your Dec 3 call");
eq(r1.footer, "TP-12 · TEST");
eq(T.talkingPointsRelay("Talking Points — weekly", ["olivier@gershonconsulting.com"]).subject, "Talking Points by Gershon.AI - Gershon Consulting - weekly");
eq(T.talkingPointsRelay("Prep", ["jane@acme.com"]).subject, "Talking Points by Gershon.AI - Acme - Prep");
eq(T.talkingPointsRelay("Prep", ["jane@gmail.com"]).subject, "Talking Points by Gershon.AI - Gershon Consulting - Prep");
const already = "Talking Points by Gershon.AI - Valos - Prep";
eq(T.talkingPointsRelay(already, ["x@valos.it"]).subject, already);
// 2026-12-02 bug: old app subject was wrapped a second time with the domain as client ("Finance-montreal").
const fm = ["steve.gauthier@finance-montreal.com", "noza.mutalova@finance-montreal.com"];
eq(T.talkingPointsRelay("Talking Points by Gershon.ai : Finance Montreal - Morningstar - Mark Rooman - December 2, 2026", fm).subject,
  "Talking Points by Gershon.AI - Finance Montreal - Talking points Morningstar - Mark Rooman · December 2, 2026");
eq(T.talkingPointsRelay("Prep", fm).subject, "Talking Points by Gershon.AI - Finance Montréal - Prep");
const std = "Talking Points by Gershon.AI - Altavia - Talking points Acme - Jane · Dec 2";
const held = T.talkingPointsRelay(`[For review — not sent to client] ${std}`, ["olivier@gershonconsulting.com"]);
eq(held.subject, std); eq(held.footer, "For review — not sent to client");

// Posting alert: problem leads the Major elements.
const s = A.alertSubject({ kind: "week", from: "Nov 23", to: "Nov 29", periodLabel: "", totals: { companiesOffTarget: 3 } } as any);
eq(s, "Social by Gershon.AI - All clients - Posting alert Week Nov 23 → Nov 29 - ⚠ 3 companies off plan");

// Collection report subject.
import * as CM from "../src/lib/reports/collection-subject.ts";
const C = ((CM as any).collectionReportSubject ? CM : (CM as any).default) as typeof CM;
const rep0 = { pagesToFix: [1, 2], status: { level: "critical" }, extension: { level: "ok" }, metrics: [], day: { short: "Dec 1, 2026" } } as any;
eq(C.collectionReportSubject(rep0), "Social by Gershon.AI - Gershon Consulting - Collection report Dec 1, 2026 - ⚠ No collection · 2 LinkedIn links to fix");
eq(C.collectionReportSubject({ ...rep0, pagesToFix: [], status: { level: "ok" }, metrics: [{ key: "posts", yesterday: 19 }, { key: "companies", yesterday: 11 }] }),
  "Social by Gershon.AI - Gershon Consulting - Collection report Dec 1, 2026 - 19 posts from 11 companies");

// No old-style subject literal left in the sending code.
import { readFileSync } from "node:fs";
for (const f of ["src/lib/reports/bundle/friday-pack.ts", "src/lib/reports/monthly/send.ts", "src/app/api/cron/health-check/route.ts", "src/app/api/extension/linkedin-session/route.ts"]) {
  const src = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  assert.ok(!/subject[^\n]*`(\[|⚠|Social\.gershon\.ai —)/.test(src), `${f}: old subject`);
  assert.ok(!src.includes("[TO REVIEW"), `${f}: prefix in subject`);
  n++;
}
console.log(`ok: ga subject ${n}/${n}`);
