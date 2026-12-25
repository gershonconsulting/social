/**
 * GC Social daily brief schedule: a tiny Cloudflare Worker ("gershon-social-cron").
 *
 * Why: the daily brief was triggered only by GitHub Actions `schedule:` crons
 * (.github/workflows/daily-report.yml '41 11 * * *' -> POST /api/report/daily, and its fallback
 * .github/workflows/daily-digest.yml '43 12 * * *' -> POST /api/digest/daily). GitHub scheduled
 * runs are best effort: under load they start hours late (7-8 h seen in November 2026) or are
 * dropped (2026-11-30 never ran), and schedules on repos without activity for 60 days are disabled.
 * Cloudflare Pages (where social.gershon.ai runs) has no cron, so this Worker's Cron Triggers call
 * the SAME endpoints with the SAME bearer secret at the SAME times. Sender, recipients, subject and
 * numbers are built by the app exactly as before; this Worker only decides WHEN.
 *
 * Double runs are safe: the brief is idempotent per ET day (Setting `daily_brief_sent` + Resend
 * Idempotency-Key, src/lib/reports/bundle/daily-brief.ts), so a late GitHub run after this
 * Worker's on-time run sends nothing.
 *
 * Secret binding (not in git): CRON_SECRET = the same value as the CRON_SECRET env var of the
 * Cloudflare Pages project gershoncrm-social (GitHub repository secret CF_CRON_SECRET).
 */
export const BASE = "https://social.gershon.ai";
// report.gershoncrm.com's daily digest to Olivier (gershonconsulting/report, /api/digest): its GitHub schedule ran
// 6-21 h late or not at all in Dec 2026. Called with its own key REPORT_DIGEST_KEY (= DIGEST_CRON_KEY on the
// gershoncrm-report Pages project), never with CRON_SECRET. Idempotent per mode + New York day.
export const REPORT_DIGEST = "https://report.gershoncrm.com/api/digest";

// publish.gershon.ai's publishing check: posts what is due through the connected accounts, marks the posts that
// did not go out and emails social@ at once (PUB-219). Its GitHub schedule (publish-sweep.yml, "every 15 min")
// really ran every 3-10 h on Dec 17-23, 2026. Same secret as BASE (CF_CRON_SECRET). Safe to run twice: a post is
// claimed atomically and each failure is emailed once.
export const PUBLISH_SWEEP = "https://publish.gershon.ai/api/cron/publish-sweep";

// Cloudflare cron string (as written in wrangler.toml) -> endpoints to POST.
export const SCHEDULE = {
  "41 11 * * *": ["/api/report/daily"], // 11:41 UTC, same as daily-report.yml: the Daily brief
  "43 12 * * *": ["/api/digest/daily"], // 12:43 UTC, same as daily-digest.yml: fallback (sends the brief if still unsent) + Friday pack flush
  "43 11 * * MON-FRI": [REPORT_DIGEST + "?mode=morning"], // 6:43 AM ET (EST): report app "Morning summary" (was Claude task #28)
  "47 22 * * MON-FRI": [REPORT_DIGEST + "?mode=evening"], // 5:47 PM ET (EST): report app "What to test" (was Claude task #40)
  "*/15 11-23 * * MON-FRI": [PUBLISH_SWEEP], // every 15 min, 6:00 AM-6:45 PM ET (EST) / 7:00 AM-7:45 PM (EDT); no weekend posts, and nights stay off so the Neon database can sleep
};

// Which URL and which secret a schedule entry uses: absolute report-digest URLs use REPORT_DIGEST_KEY,
// social paths use CRON_SECRET on BASE.
export function target(path, env, base = BASE) {
  if (String(path).startsWith(REPORT_DIGEST)) return { url: path, key: env && env.REPORT_DIGEST_KEY, keyName: "REPORT_DIGEST_KEY" };
  if (path === PUBLISH_SWEEP) return { url: path, key: env && env.CRON_SECRET, keyName: "CRON_SECRET" };
  return { url: base + path, key: env && env.CRON_SECRET, keyName: "CRON_SECRET" };
}

// Retry only what can succeed on a second try; the endpoint is idempotent per day.
export const RETRY_DELAYS_MS = [10000, 60000, 180000];

export function pathsFor(cron) {
  return SCHEDULE[String(cron)] ?? [];
}

export function isRetryable(status) {
  return status === 0 || status === 429 || status >= 500;
}

export async function callEndpoint(path, env, opts = {}) {
  const doFetch = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const delays = opts.delays ?? RETRY_DELAYS_MS;
  const base = opts.base ?? BASE;
  const tg = target(path, env, base);
  if (!tg.key) {
    console.error(`[cron] ${path}: ${tg.keyName} binding missing - not called`);
    return { path, status: 0, ok: false, attempts: 0, body: `${tg.keyName} missing` };
  }
  let last = { path, status: 0, ok: false, attempts: 0, body: "" };
  for (let attempt = 1; attempt <= delays.length + 1; attempt++) {
    try {
      const r = await doFetch(tg.url, {
        method: "POST",
        headers: { Authorization: `Bearer ${tg.key}`, "User-Agent": "gershon-social-cron" },
      });
      const body = (await r.text()).slice(0, 500);
      last = { path, status: r.status, ok: r.ok, attempts: attempt, body };
    } catch (e) {
      last = { path, status: 0, ok: false, attempts: attempt, body: "network: " + (e instanceof Error ? e.message : String(e)) };
    }
    console.log(`[cron] ${path} attempt ${attempt}: HTTP ${last.status} ${last.body}`);
    if (last.ok || !isRetryable(last.status) || attempt > delays.length) break;
    await sleep(delays[attempt - 1]);
  }
  if (!last.ok) console.error(`[cron] ${path}: FAILED after ${last.attempts} attempt(s), HTTP ${last.status}`);
  return last;
}

export async function runSchedule(cron, env, opts = {}) {
  const results = [];
  for (const path of pathsFor(cron)) results.push(await callEndpoint(path, env, opts));
  if (!results.length) console.warn(`[cron] no endpoint mapped to cron "${cron}"`);
  return results;
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runSchedule(event.cron, env));
  },
  // No manual trigger over HTTP on purpose: use the GitHub "Run workflow" button for that.
  async fetch() {
    return new Response("GC report schedule: 11:41 UTC POST " + BASE + "/api/report/daily, 12:43 UTC POST " + BASE + "/api/digest/daily, Mon-Fri 11:43 + 22:47 UTC POST " + REPORT_DIGEST + ", Mon-Fri every 15 min 11-23 UTC POST " + PUBLISH_SWEEP, { status: 200 });
  },
};
