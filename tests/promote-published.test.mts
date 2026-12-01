// Pure unit test, no DB:  npx tsx tests/promote-published.test.mts
const load = async (p: string) => { const m: any = await import(p); return { ...(m.default ?? {}), ...m }; };
const { summarizePublished, postKey, etDate } = await load("../src/lib/promote/published.ts");
let pass = 0, fail = 0;
const ok = (c: unknown, m: string) => { if (c) { pass++; console.log("  ✓", m); } else { fail++; console.log("  ✗", m); } };

ok(etDate(new Date("2026-12-02T03:30:00Z")) === "2026-12-01", "posted 22:30 ET Dec 1 counts on Dec 1");
ok(postKey("https://www.linkedin.com/feed/update/urn:li:activity:7400000000000000001/") === "li:7400000000000000001", "LinkedIn URL → activity id");
ok(postKey("urn:li:activity:7400000000000000001") === "li:7400000000000000001", "LinkedIn urn → same key");
ok(postKey("https://x.com/valos/status/1999999999999") === "x:1999999999999", "X URL → status id");

const deliveries = [
  { platform: "LINKEDIN", postedAt: "2026-12-01T15:00:00Z", postUrl: "https://www.linkedin.com/feed/update/urn:li:activity:7400000000000000001/", externalPostId: null, text: "Hello" },
  { platform: "TWITTER", postedAt: "2026-12-01T15:01:00Z", postUrl: "https://x.com/valos/status/1999999999999", externalPostId: null, text: "Hello" },
  { platform: "LINKEDIN", postedAt: "2026-11-30T15:00:00Z", postUrl: null, externalPostId: null, text: "November" },
  { platform: "LINKEDIN", postedAt: null, postUrl: null, externalPostId: null, text: "not posted" },
]
const collected = [
  { platform: "LINKEDIN", externalPostId: "urn:li:activity:7400000000000000001", postUrl: null, likeCount: 10, commentCount: 2, shareCount: 1 },
  { platform: "LINKEDIN", externalPostId: "urn:li:activity:7411111111111111111", postUrl: null, likeCount: 99, commentCount: 9, shareCount: 9 }, // company's own post — never counted
]
const s = summarizePublished(deliveries, collected, "2026-12-01", "2026-12-31")
ok(s.totals.posts === 2, "only posts published through Publish in the window (2)")
ok(s.totals.likes === 10 && s.totals.engagement === 13, "engagement borrowed from the matching collected post only")
ok(s.byPlatform.LINKEDIN === 1 && s.byPlatform.TWITTER === 1, "per platform")
ok(s.postsByDay.length === 1 && s.postsByDay[0].date === "2026-12-01" && s.postsByDay[0].total === 2, "per ET day")

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
