// Extension 0.28.0 — a collection tab closed mid-run is reopened, the run goes on.
//   node tests/tab-reopen.test.mjs
import fs from "node:fs";
import vm from "node:vm";
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ✓", m); } else { fail++; console.log("  ✗", m); } };
const code = fs.readFileSync("extension-src/sync-core.js", "utf8")
  .replace("const POST_NAV_SETTLE_MS = 5500;", "const POST_NAV_SETTLE_MS = 0;")
  .replace("const NAV_TIMEOUT_MS = 25000;", "const NAV_TIMEOUT_MS = 5;");
const alive = new Set([1]);
let nextId = 2, created = 0;
const chrome = {
  tabs: {
    update: async (id, p) => { if (!alive.has(id)) throw new Error("No tab with id: " + id + "."); return { id }; },
    create: async () => { created++; const id = nextId++; alive.add(id); return { id }; },
    get: async (id) => { if (!alive.has(id)) throw new Error("No tab with id: " + id + "."); return { id, url: "https://www.linkedin.com/company/x/posts/" }; },
    onUpdated: { addListener() {}, removeListener() {} },
    remove: async (id) => { alive.delete(id); },
  },
  scripting: { executeScript: async ({ target }) => { if (!alive.has(target.tabId)) throw new Error("No tab with id: " + target.tabId); return [{ result: { posts: [{ externalPostId: "a" }] } }]; } },
  storage: { local: { get: async () => ({}), set: async () => {} } },
  runtime: { getManifest: () => ({ version: "0.28.0" }) },
};
const ctx = { chrome, console, setTimeout, clearTimeout, fetch: async () => ({ ok: false }), Date, Promise, encodeURIComponent };
ctx.self = ctx;
vm.createContext(ctx);
vm.runInContext(code + "\n;self.__scrapeKeepingTab = scrapeKeepingTab;", ctx);
const holder = { tabId: 1, ok: true, openedAt: Date.now() };
const log = [];
alive.delete(1); // the tab is closed under the collector
const r1 = await ctx.__scrapeKeepingTab(holder, "https://www.linkedin.com/company/a/posts/", function () {}, log, "LINKEDIN:a", 1);
ok(!r1.error && r1.posts.length === 1, "company after the closed tab is still collected");
ok(holder.tabId === 2 && created === 1, "a fresh tab replaced the closed one");
ok(log.some((e) => e.step === "LINKEDIN:a:tab-reopened"), "the reopen is written to the run log");
const r2 = await ctx.__scrapeKeepingTab(holder, "https://www.linkedin.com/company/b/posts/", function () {}, log, "LINKEDIN:b", 1);
ok(!r2.error && created === 1, "next company reuses the new tab (no extra tab)");
ok(ctx.gxTabGone("executeScript: Frame with ID 0 was removed.") && !ctx.gxTabGone("posts are on the page but none could be read (LinkedIn layout changed again)"), "only browser-side errors trigger a reopen");

// 0.29.3: Chrome slows a page hidden for 5+ minutes to one timer per minute, so
// the collection tab is replaced before it gets that old, and after a timeout.
{
  const removed = [];
  const realRemove = chrome.tabs.remove;
  chrome.tabs.remove = async (id) => { removed.push(id); return realRemove(id); };
  const before = created;
  const h2 = { tabId: holder.tabId, ok: true, openedAt: Date.now() - ctx.gxTabMaxAgeMs - 1000 };
  const oldId = h2.tabId;
  const lg = [];
  const r3 = await ctx.__scrapeKeepingTab(h2, "https://www.linkedin.com/company/c/posts/", function () {}, lg, "LINKEDIN:c", 1);
  ok(!r3.error && created === before + 1 && h2.tabId !== oldId, "a tab older than the limit is replaced before the page is opened");
  ok(removed.includes(oldId) && lg.some((e) => e.step === "LINKEDIN:c:tab-renewed"), "the old tab is closed and the renewal is logged");
  ok(Date.now() - h2.openedAt < 5000, "the new tab's age starts at zero");
  const r4 = await ctx.__scrapeKeepingTab(h2, "https://www.linkedin.com/company/d/posts/", function () {}, lg, "LINKEDIN:d", 1);
  ok(!r4.error && created === before + 1, "a young tab is reused");
  const h3 = { tabId: h2.tabId, ok: true };
  await ctx.__scrapeKeepingTab(h3, "https://www.linkedin.com/company/e/posts/", function () {}, lg, "LINKEDIN:e", 1);
  ok(created === before + 2 && lg.some((e) => e.step === "LINKEDIN:e:tab-renewed" && e.detail.why === "unknown-age"), "a tab of unknown age is replaced");
  ok(ctx.gxTabMaxAgeMs < 5 * 60000, "the limit is under Chrome's 5-minute hidden-page threshold");
}

// 0.29.3: after a scrape timeout the next company gets a new tab.
{
  const code2 = code.replace("const SCRAPE_TIMEOUT_MS = 180000;", "const SCRAPE_TIMEOUT_MS = 20;");
  let made = 0, hang = true;
  const live = new Set([50]);
  const chrome2 = {
    tabs: {
      update: async (id) => ({ id }), get: async (id) => ({ id, url: "https://www.linkedin.com/company/x/posts/" }),
      create: async () => { made++; const id = 100 + made; live.add(id); return { id }; },
      remove: async (id) => { live.delete(id); }, onUpdated: { addListener() {}, removeListener() {} },
    },
    scripting: { executeScript: () => hang ? new Promise(() => {}) : Promise.resolve([{ result: { posts: [{ externalPostId: "z" }] } }]) },
    storage: { local: { get: async () => ({}), set: async () => {} } },
    runtime: { getManifest: () => ({ version: "0.29.3" }) },
  };
  const c2 = { chrome: chrome2, console, setTimeout, clearTimeout, fetch: async () => ({ ok: false }), Date, Promise, encodeURIComponent };
  c2.self = c2; vm.createContext(c2);
  vm.runInContext(code2 + "\n;self.__scrapeKeepingTab = scrapeKeepingTab;", c2);
  const hh = { tabId: 50, ok: true, openedAt: Date.now() };
  const t1 = await c2.__scrapeKeepingTab(hh, "https://www.linkedin.com/company/f/posts/", function () {}, [], "LINKEDIN:f", 1);
  ok(/did not finish loading/.test(t1.error || "") && made === 0, "a stuck page times out without opening a tab");
  hang = false;
  const t2 = await c2.__scrapeKeepingTab(hh, "https://www.linkedin.com/company/g/posts/", function () {}, [], "LINKEDIN:g", 1);
  ok(!t2.error && made === 1 && hh.tabId === 101 && !live.has(50), "the next company runs in a new tab and the stuck one is closed");
}
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
