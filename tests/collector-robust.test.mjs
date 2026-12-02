// Extension 0.29.0 — a stuck page can't hold the run, results are saved a few
// companies at a time, and a stuck run can't block the queue forever.
//   node tests/collector-robust.test.mjs
import fs from "node:fs";
import vm from "node:vm";
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ✓", m); } else { fail++; console.log("  ✗", m); } };

const code = fs.readFileSync("extension-src/sync-core.js", "utf8")
  .replace("const POST_NAV_SETTLE_MS = 5500;", "const POST_NAV_SETTLE_MS = 0;")
  .replace("const NAV_TIMEOUT_MS = 25000;", "const NAV_TIMEOUT_MS = 5;")
  .replace("const SCRAPE_TIMEOUT_MS = 180000;", "const SCRAPE_TIMEOUT_MS = 30;");

// 12 LinkedIn companies; the 3rd one's page never returns from the scrape.
const clients = Array.from({ length: 12 }, (_, i) => ({ id: "c" + i, name: "Co " + i, linkedin: { vanity: "co" + i, connectionId: "k" + i } }));
const ingests = [];
const urls = {};
const chrome = {
  tabs: {
    update: async (id, p) => { if (p && p.url) urls[id] = p.url; return { id }; },
    create: async () => ({ id: 7 }),
    get: async (id) => ({ id, url: urls[id] || "" }),
    query: async () => [],
    onUpdated: { addListener() {}, removeListener() {} },
    remove: async () => {},
  },
  cookies: { getAll: async () => [{ name: "li_at", value: "x" }] },
  scripting: {
    executeScript: ({ target }) => (urls[target.tabId] || "").includes("/co2/")
      ? new Promise(() => {}) // hangs forever
      : Promise.resolve([{ result: { posts: [{ externalPostId: "p" }] } }]),
  },
  storage: { local: { get: async () => ({}), set: async () => {} } },
  runtime: { getManifest: () => ({ version: "0.29.0" }) },
};
const fetch = async (url, init) => {
  if (url.endsWith("/api/extension/clients")) return { ok: true, json: async () => ({ success: true, data: { clients } }) };
  if (url.endsWith("/api/extension/ingest")) {
    const body = JSON.parse(init.body);
    ingests.push(body.results.length);
    return { ok: true, json: async () => ({ success: true, data: { totalUpserted: body.results.reduce((a, r) => a + r.posts.length, 0), failed: 0, perClient: [] } }) };
  }
  return { ok: true, json: async () => ({ success: true, data: {} }), text: async () => "" };
};
const ctx = { chrome, console, setTimeout, clearTimeout, fetch, Date, Promise, encodeURIComponent, AbortController, URL };
ctx.self = ctx;
vm.createContext(ctx);
vm.runInContext(code + "\n;self.__nav = navigateAndScrape;", ctx);

// 1. A scrape that never returns is cut off.
const log = [];
const t0 = Date.now();
const hung = await ctx.__nav(1, "https://www.linkedin.com/company/co2/posts/", function () {}, log, "LINKEDIN:co2", 6);
ok(hung.error && /did not finish/.test(hung.error) && Date.now() - t0 < 2000, "a stuck page is skipped with a clear reason");
ok(log.some((e) => e.step === "LINKEDIN:co2:scrape-timeout"), "the timeout is written to the run log");

// 2. A full run with the stuck page still finishes, saving 5 companies at a time.
const res = await ctx.runFullSync({ origin: "https://social.gershon.ai" });
ok(res && res.ok, "the run finishes despite the stuck page (" + JSON.stringify(res && res.ingestErrors) + ")");
ok(ingests.length >= 3 && ingests.every((n) => n <= 5), "results are sent in chunks of at most 5 (" + ingests.join(",") + ")");
ok(ingests.reduce((a, b) => a + b, 0) === 12, "every company is sent once");
ok(res.totalUpserted === 11, "11 companies saved, the stuck one skipped (got " + res.totalUpserted + ")");

// 3. A run that never ends releases the queue (gx-collect watchdog).
const gx = fs.readFileSync("extension-src/gx-collect.js", "utf8")
  .replace("var RUN_MAX_MS = 5 * 3600 * 1000;", "var RUN_MAX_MS = 40;");
let calls = 0;
const store = { workspaceToken: "gw_x" };
const chrome2 = {
  windows: { create: async () => ({ id: 9 }), remove: async () => {}, get: async () => ({ state: "minimized" }), update: async () => {} },
  tabs: { create: async () => ({ id: 1 }), update: async () => ({}), get: async () => ({}) },
  storage: { local: { get: async (k) => ({ [k]: store[k] }), set: async (o) => Object.assign(store, o), remove: async () => {} }, onChanged: { addListener() {} } },
  runtime: { onInstalled: { addListener() {} }, onStartup: { addListener() {} }, getPlatformInfo() {} },
  alarms: { get: async () => ({}), create: async () => {}, onAlarm: { addListener() {} } },
  action: { setBadgeText() {} },
};
const ctx2 = { chrome: chrome2, console, setTimeout, clearTimeout, setInterval, clearInterval, Date, Promise, Object, Math };
ctx2.self = ctx2;
ctx2.runFullSync = (o) => { calls++; return calls === 1 ? new Promise(() => {}) : Promise.resolve({ ok: true, totalUpserted: 1 }); };
vm.createContext(ctx2);
vm.runInContext(gx, ctx2);
const first = await ctx2.runFullSync({});
ok(first && first.ok === false && /stopped/.test(first.ingestErrors[0]), "a stuck run is stopped by the watchdog");
const second = await ctx2.runFullSync({});
ok(second && second.ok && calls === 2, "the next collection runs after it");
ok(!ctx2.gxCollectRunning(), "the collector no longer reports itself busy");

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
