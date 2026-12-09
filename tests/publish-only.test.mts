// Pure unit test, no DB:  npx tsx tests/publish-only.test.mts
// Publish-only rule (from 2026-12-01) for DailyCompliance / attainment / monthly.
const load = async (p: string) => { const m: any = await import(p); return { ...(m.default ?? {}), ...m }; };
const { splitOurWork, PUBLISH_ONLY_FROM, isOurWorkType } = await load("../src/lib/publish-only.ts");
let pass = 0, fail = 0;
const ok = (c: unknown, m: string) => { if (c) { pass++; console.log("  ✓", m); } else { fail++; console.log("  ✗", m); } };

const li = (id: string) => `https://www.linkedin.com/feed/update/urn:li:activity:${id}/`;
const row = (date: string, id: string) => ({ platform: "LINKEDIN", publishedDateLocal: date, postUrl: li(id), externalPostId: `urn:li:activity:${id}` });
const make = (d: any, date: string) => ({ platform: d.platform, publishedDateLocal: date, postUrl: d.postUrl, externalPostId: d.externalPostId });
const range = { first: "2026-11-01", last: "2026-12-31" };

ok(PUBLISH_ONLY_FROM === "2026-12-01", "cut-over is 2026-12-01");
ok(isOurWorkType("CAMPAIGN") && isOurWorkType("INTERNAL") && !isOurWorkType("COMPETITION"), "only CAMPAIGN/INTERNAL are gated");

// December post via Publish counts
let r = splitOurWork("c1", [row("2026-12-03", "7400000000000000001")],
  [{ clientId: "c1", platform: "LINKEDIN", postedAt: "2026-12-03T15:00:00Z", postUrl: li("7400000000000000001"), externalPostId: null }], make, range);
ok(r.ours.length === 1 && r.company.length === 0, "Dec post published through Publish counts");

// December post NOT via Publish: not ours, but in company list
r = splitOurWork("c1", [row("2026-12-04", "7400000000000000002")], [], make, range);
ok(r.ours.length === 0 && r.company.length === 1, "Dec post not via Publish does not count and is in companyPosts");

// Publish delivery not collected yet still counts for its ET day
r = splitOurWork("c1", [],
  [{ clientId: "c1", platform: "LINKEDIN", postedAt: "2026-12-05T02:30:00Z", postUrl: li("7400000000000000003"), externalPostId: null }], make, range);
ok(r.ours.length === 1 && r.ours[0].publishedDateLocal === "2026-12-04", "uncollected delivery counts on its ET day (22:30 ET Dec 4)");

// November unchanged: every collected post counts, even with no delivery
r = splitOurWork("c1", [row("2026-11-30", "7300000000000000001"), row("2026-11-15", "7300000000000000002")], [], make, range);
ok(r.ours.length === 2 && r.company.length === 0, "November posts unchanged (all collected posts count)");

// November delivery ignored (no double counting before the cut-over)
r = splitOurWork("c1", [row("2026-11-30", "7300000000000000001")],
  [{ clientId: "c1", platform: "LINKEDIN", postedAt: "2026-11-30T15:00:00Z", postUrl: li("7300000000000000001"), externalPostId: null }], make, range);
ok(r.ours.length === 1, "November delivery is not added on top of the collected post");

// Another company's delivery never matches
r = splitOurWork("c1", [row("2026-12-03", "7400000000000000004")],
  [{ clientId: "c2", platform: "LINKEDIN", postedAt: "2026-12-03T15:00:00Z", postUrl: li("7400000000000000004"), externalPostId: null }], make, range);
ok(r.ours.length === 0 && r.company.length === 1, "delivery of another company does not count");

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
