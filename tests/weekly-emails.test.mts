// v4.99.0 the two weekly e-mails (Friday client pack, client Competitive report). Fake data, no DB:
//   npx tsx --tsconfig tests/tsconfig.test.json tests/weekly-emails.test.mts
import assert from "node:assert/strict";
const m = <T,>(x: T): T => ((x as { default?: T }).default ?? x);
const K = m(await import("../src/lib/reports/weekly/kit"));
const P = m(await import("../src/lib/reports/weekly/pack-email"));
const D = m(await import("../src/lib/reports/weekly/pack-data"));
const C = m(await import("../src/lib/reports/weekly/client-email"));
const CD = m(await import("../src/lib/reports/weekly/client-data"));
const { competitiveSubjectLine } = m(await import("../src/lib/reports/ops/competitive-subject"));
const { systemFor } = m(await import("../src/lib/reports/ops/intelligence"));

const POST = "https://www.linkedin.com/feed/update/urn:li:activity:1";
const PAGE = "https://www.linkedin.com/company/rival/posts/";

// ---- content rules
for (const t of ["Happy Winter Holidays from Rival", "Wishing everyone a wonderful holiday season", "Employee Spotlight: Celebrating 20 Years", "Joyeuses fêtes à tous"]) assert.ok(K.isCourtesy(t), t);
for (const t of ["Our executive team will attend the healthcare conference", "New report on holiday shopping trends", "Ten years of data on trial design"]) assert.ok(!K.isCourtesy(t), t);
assert.ok(K.isVague("Research the new CEO") && !K.isVague("Publish a post on trial design"));
for (const t of ["Different cities, same unmatched holiday energy.", "Respond to VML's holiday post", "Create a holiday-themed post", "Competitors focus on holiday greetings", "un merveilleux temps des Fêtes"]) assert.ok(K.isCourtesy(t), t);
for (const t of ["Emphasize our support", "Develop a research team for translation models"]) assert.ok(K.isVague(t), t);
assert.ok(!K.isVague("Develop a thought leadership piece on design"));
assert.equal(K.esc("time &amp; engagement <b>"), "time &amp; engagement &lt;b&gt;", "stored entities are not escaped twice");
assert.equal(K.clip("time &amp; more", 50), "time & more");
assert.equal(K.dropRefs("Comment on Rival's post (#3)"), "Comment on Rival's post");
assert.equal(K.change(185, 2), "up from 2", "never a percentage");
assert.ok(K.postLink(POST, "Rival").includes("Read the post on LinkedIn"));
assert.ok(K.postLink(PAGE, "Rival").includes("See Rival&#39;s posts") || K.postLink(PAGE, "Rival").includes("See Rival's posts"), "a company page is never called the post");
assert.equal(K.postLink("javascript:alert(1)", "x"), "");

// ---- Friday client pack
const week = { from: "2026-12-11", to: "2026-12-17", label: "Dec 11 – Dec 17" };
const plan = (days: number, target = 5, missed = 0, error: string | null = null) => ({ days, target, missed, error });
const entry = (o: Partial<import("../src/lib/reports/weekly/pack-email").PackEntry>) => ({
  clientId: o.name || "x", name: "Client", type: "CAMPAIGN", posts: 5, postsPrev: 5, engagement: 20, engagementPrev: 10, plan: plan(5),
  competitors: 3, competitorPosts: 4, lastPost: "2026-12-17", lastRead: "2026-12-17", best: null, rival: null, rivalPost: null, next: null,
  links: { company: "https://s/c", competitive: "https://s/k", intelligence: "https://s/i" }, ...o,
});
assert.deepEqual([plan(5), plan(4), plan(3), plan(2), plan(0), plan(3, 3), plan(6, 5)].map(P.gradeOf), ["A", "B", "C", "D", "F", "A", "A"], "graded on the client's own target");
const st = (o: Parameters<typeof entry>[0]) => P.statusOf(entry(o), week.from);
assert.equal(st({}).attention, null);
assert.ok(st({ plan: plan(0), posts: 0, lastPost: "2026-12-08" }).attention!.includes("Last post: Dec 8"));
assert.ok(st({ plan: plan(0), posts: 4 }).attention!.includes("The company posted 4 by itself"));
assert.ok(st({ plan: plan(2, 5, 3, "Browser not available.") }).attention!.includes("3 scheduled posts did not go out: Browser not available."));
assert.ok(st({ type: "CLIENT", plan: null, posts: 0, lastRead: "2026-12-02" }).attention!.includes("last read on Dec 2"), "unread is not quiet");
assert.ok(st({ plan: plan(4), posts: 0, postsPrev: 6 }).attention!.includes("Publish sent posts on 4 days, but none was found"), "a B with 0 posts is explained");
assert.equal(st({ type: "CLIENT", plan: null, posts: 0 }).attention, null, "a quiet client we do not publish for is no alarm");
assert.equal(st({ type: "CLIENT", plan: null }).grade, null);

const all = [
  entry({ name: "Alpha" }),
  entry({ name: "Bravo", posts: 0, plan: plan(0), engagement: 0 }),
  entry({ name: "Montréal Co", type: "CLIENT", plan: null, posts: 2 }),
  entry({ name: "Montreal Co", clientId: "dup", type: "CLIENT", plan: null, posts: 0, postsPrev: 0, lastPost: null, lastRead: null, competitors: 0 }),
  entry({ name: "Enzymicals AG", posts: 0, plan: plan(0) }),
];
const p = P.prepare(all, week.from);
assert.deepEqual([p.total, p.posted, p.duplicates, p.ended], [3, 2, ["Montreal Co"], ["Enzymicals AG"]]);
assert.deepEqual(P.packHighlights(all, week), ["⚠ 1 to look at", "2 of 3 clients posted", "Week of Dec 11 – Dec 17"]);
const pack = P.fridayPackHtml({ week, entries: all, site: "https://social.example" });
assert.ok(pack.includes("1 of 2 campaigns kept to the posting plan"));
assert.ok(pack.indexOf("Look at these first") < pack.indexOf("Campaigns, graded"), "problems first");
assert.ok(pack.includes("https://social.example/clients/Bravo"));
assert.ok(!/undefined|NaN|null/.test(pack));

// staged row from a client's data
const fp = (role: string, text: string, likes: number, company = "Rival") => ({ id: text, companyId: role, company, role, platform: "LINKEDIN", date: "2026-12-15", text, hashtagsCol: null, hasMedia: false, likes, comments: 1, shares: 1, url: POST });
const stats = (o: object) => ({ postsWeek: 1, postsPrev: 0, interactions: 7, interactionsPrev: 3, lastPostKey: "2026-12-15", name: "Rival", ...o });
const data = { client: { id: "c1", name: "Alpha", clientType: "CAMPAIGN" }, self: stats({}), competitors: [stats({ postsWeek: 0, name: "Quiet" }), stats({ postsWeek: 3 })], weekPosts: [fp("competitor", "Happy holidays to all", 90), fp("competitor", "How we cut trial time", 10), fp("self", "Our view", 5, "Alpha")] } as any;
const act = (action: string) => ({ action, why: "w", basedOn: "", pillar: "Promote", priority: "high", url: null });
const intel = (ai: boolean) => ({ ai, model: null, note: null, intel: { headline: "", insights: [], postIdeas: [], watch: [], actions: [act("Research the market"), act("Publish a post on trial time")] } }) as any;
const row = D.packEntryFrom(data, { site: "https://s", plan: plan(3), lastRead: "2026-12-17", intel: intel(true) });
assert.equal(row.engagement, 7, "plain reactions, not the weighted score");
assert.equal(row.rivalPost?.text, "How we cut trial time", "greeting skipped");
assert.equal(row.rival?.name, "Rival");
assert.equal(row.next?.action, "Publish a post on trial time");
assert.equal(D.packEntryFrom(data, { site: "https://s", plan: null, lastRead: null, intel: intel(false) }).next, null, "generic rule-based actions are not shown");
assert.equal(D.publishWeekdays([{ postedAt: "2026-12-15T15:00:00Z" }, { postedAt: "2026-12-15T18:00:00Z" }, { postedAt: "2026-12-12T15:00:00Z" }, { postedAt: "2026-12-18T03:00:00Z" }, { postedAt: null }], week.from, week.to), 2, "one per weekday, New York time, no Saturday");

// ---- client Competitive report
const src = (company: string, text: string, kind = "COMPETITION", url: string | null = PAGE) => ({ company, kind, platform: "LinkedIn", date: "2026-12-15", text, url });
const ia = (action: string, source: object | null, priority = "high") => ({ action, forCompany: "Acme", why: "Because it worked", basedOn: "#1", priority, howToUse: "Start with a question.", source }) as any;
const report = {
  rows: [
    { id: "r1", name: "Rival", kind: "COMPETITION", publishedWeek: 4, publishedPrevWeek: 1, engagementWeek: 90, mainTopic: "Other" },
    { id: "r2", name: "Friend", kind: "PARTNER", publishedWeek: 1, publishedPrevWeek: 1, engagementWeek: 10, mainTopic: "Events & webinars" },
    { id: "r3", name: "Sleepy", kind: "COMPETITION", publishedWeek: 0, publishedPrevWeek: 0, engagementWeek: 0, mainTopic: null },
    { id: "r4", name: "Unread Inc", kind: "COMPETITION", publishedWeek: 0, publishedPrevWeek: 0, engagementWeek: 0, mainTopic: null },
  ],
  week: {
    topics: [{ label: "Other", count: 3, share: 60 }, { label: "Events & webinars", count: 2, share: 40 }, { label: "Customer stories", count: 2, share: 40 }],
    ranked: [
      { company: "Rival", kind: "COMPETITION", platform: "LinkedIn", date: "2026-12-15", text: "Happy holidays from all of us at Rival, see you next year", engagement: 60, url: PAGE },
      { company: "Rival", kind: "COMPETITION", platform: "LinkedIn", date: "2026-12-14", text: "Three lessons from our last fifty clinical trial submissions", engagement: 20, url: POST },
      { company: "Rival", kind: "COMPETITION", platform: "LinkedIn", date: "2026-12-13", text: "Another long enough post about the same clinical subject", engagement: 10, url: POST },
    ],
  },
} as any;
const reads = new Map([["r1", "2026-12-16"], ["r2", "2026-12-16"], ["r3", "2026-12-15"], ["r4", "2026-12-01"]]);
const lessons = src("Rival", "Three lessons from our last fifty submissions");
const i2 = {
  headline: "Rival drew more reactions than everyone else with trial lessons", insights: [], postIdeas: [], watch: [],
  actions: [ia("Research Rival's strategy", lessons), ia("Congratulate Rival on its results", lessons), ia("Wish them well", src("Rival", "Happy holidays")), ia("Publish your own three lessons", lessons), ia("Publish it again", lessons), ia("Do something without a source", null)],
  engage: [{ company: "Friend", post: "", how: "Good point on site access. We see the same.", url: PAGE, source: src("Friend", "Join our webinar on site access", "PARTNER") }, { company: "Rival", post: "", how: "Great!", url: PAGE, source: src("Rival", "Another post") }],
} as any;
const w = CD.clientWeeklyFrom({ company: "Acme", report, week, intel: i2, ai: true, own: { posts: 2, postsPrev: 1, engagement: 30 }, reads });
assert.deepEqual(C.pickActions(w.actions).map((a) => a.action), ["Publish your own three lessons", "Comment on Friend's post"]);
assert.equal(C.pickPosts(w.posts).length, 1, "one post per company, greeting skipped");
const mail = C.clientWeeklyHtml(w, { review: { to: "a@example.com, b@example.com" } });
const visible = mail.replace(/<div style="display:none[\s\S]*?<\/div>/, "");
assert.ok(visible.includes(i2.headline) && visible.includes("Two things to do next week") && visible.includes("Suggested comment:"));
assert.ok(visible.includes("3 of the 4 companies") === false && visible.includes("2 of the 4 companies we follow for Acme published 5 posts between them, up from 2. Acme published 2 and ranks 2 of 3 on reactions."));
assert.ok(!mail.includes("social.gershon.ai"), "no link into Social in a client e-mail");
assert.ok(!/collected|daily report/i.test(visible.slice(visible.indexOf("<h1"))), "no collection talk below the review note");
assert.ok(visible.includes("Not read this week: Unread Inc") && visible.includes("last read on Dec 16"));
assert.ok(visible.includes("No new post from Sleepy.") && !/No new post from[^<]*Unread/.test(visible));
assert.ok(!C.clientWeeklyHtml(w).includes("For your review"), "the note exists only while the hold is on");
assert.ok(!/undefined|NaN/.test(mail) && mail.length < 95_000, "Gmail clips at 102 KB");
assert.equal(
  competitiveSubjectLine({ dayKey: "2026-12-17", level: "critical" } as any, "Acme", "Ann Lee", C.weeklyHighlights(w)),
  "Social by Gershon.AI - Acme - Competitive report - 5 posts from 2/4 companies · Most active: Rival (4) · 2 actions · Ann Lee · Dec 17, 2026",
);
// Competitors' posts: only a post of the client's own. Partners may be answered.
const on = (action: string, kind: string) => C.pickActions([{ action, why: "It works.", priority: "high", source: src("Rival", "New lab automation series", kind) } as any]).length;
for (const t of ["Share Rival's lab automation series", "Comment on Rival's post", "Respond to Rival's results", "Reach out to Rival"]) assert.deepEqual([on(t, "COMPETITION"), on(t, "PARTNER")], [0, 1], t);
assert.equal(on("Write a post on lab automation in small labs", "COMPETITION"), 1);

// One page followed under two names is counted once, and the reviewer is told.
const { sameFeeds } = m(await import("../src/lib/reports/ops/competitive"));
const feed = (clientId: string, ...t: string[]) => t.map((x) => ({ clientId, publishedDateLocal: "2026-12-15", postTextSnippet: x }));
const long = "Each quarter we recognize associates who bring our values to life";
assert.deepEqual([...sameFeeds([...feed("a", long, long + " again"), ...feed("b", long + " again", long), ...feed("c", long), ...feed("d", ""), ...feed("e", "")], ["a", "b", "c", "d", "e"])], [["b", "a"]]);
const twin = { ...report.rows[0], id: "r5", name: "Rival Group ", sameAs: "r1", topicCounts: { "Customer stories": 2 } };
const tw = CD.clientWeeklyFrom({ company: "Acme", report: { rows: [...report.rows, twin], week: { ...report.week, ranked: [...report.week.ranked, { ...report.week.ranked[1], company: "Rival Group " }] } } as any, week, intel: i2, ai: true, own: null, reads });
assert.equal(tw.rows.length, 4);
assert.equal(tw.topics.find((t: any) => t.label === "Customer stories")!.count, 0);
assert.ok(tw.posts.every((p: any) => p.company === "Rival"));
assert.ok(C.reviewWarnings(tw).some((x: string) => x.startsWith("Rival and Rival Group have exactly the same posts")));

// Nothing read at all: the reviewer is told not to send it.
const blind = CD.clientWeeklyFrom({ company: "Acme", report: { ...report, rows: [report.rows[3]], week: { topics: [], ranked: [] } }, week, intel: null, ai: false, own: null, reads });
assert.ok(C.reviewWarnings(blind)[0].startsWith("Do not send"));
assert.ok(C.clientWeeklyHtml(blind).includes("No new post from your competitors or partners this week"));

// Prompt: Gershon's own stays word for word, a client's gets the extra rules.
assert.ok(!systemFor(true, "Gershon Consulting").includes("More rules for this report"));
assert.ok(systemFor(false, "Acme").includes("never name a competitor in Acme's own post") && !/Gershon|\{OWN\}/.test(systemFor(false, "Acme")));

console.log("weekly e-mails: all assertions passed");
