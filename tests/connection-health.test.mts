// v4.97.0 — Settings "Connection status" verdicts. Run: tsx tests/connection-health.test.mts
import assert from "node:assert/strict";
import * as C from "../src/lib/settings/connection-health-core.ts";
import type { HealthInput } from "../src/lib/settings/connection-health-core.ts";
const { judgeAll, judgeLinkedIn, judgeTwitter, judgeCollector, collectorSignedOut } = ((C as any).default ?? C) as typeof C;

let n = 0;
function t(name: string, fn: () => void) {
  fn();
  n++;
  console.log("ok -", name);
}
const H = 3_600_000;
const NOW = Date.parse("2026-12-11T13:00:00Z");
const at = (hoursAgo: number) => new Date(NOW - hoursAgo * H).toISOString();

function base(): HealthInput {
  return {
    now: NOW,
    linkedin: { accounts: 10, accountsReadInWindow: 9, lastReadAt: at(2), errors: [] },
    twitter: { accounts: 8, accountsReadInWindow: 6, lastReadAt: at(3), errors: [] },
    collector: {
      agents: [{ label: "Browser 1", version: "0.29.0", lastSeenAt: at(0.05), live: true }],
      lastRun: { finishedAt: at(1), ok: true, errors: [] },
    },
    linkedinSession: { state: "signed_in", since: at(100) },
    xSession: { present: true, capturedAt: at(5), handle: "gershon" },
  };
}

t("all collected recently and collector online -> three green checks", () => {
  assert.deepEqual(judgeAll(base()).map((x) => x.verdict), ["ok", "ok", "ok"]);
});

t("X: no session and nothing read for weeks -> red cross with the reason", () => {
  const i = base();
  i.twitter = { accounts: 8, accountsReadInWindow: 0, lastReadAt: at(24 * 21), errors: ["Skipped — no working X / Twitter credentials in Settings"] };
  i.xSession = { present: false, capturedAt: null, handle: null };
  const x = judgeTwitter(i);
  assert.equal(x.verdict, "fail");
  assert.match(x.facts[0], /21 days ago/);
  assert.ok(x.reasons.some((r) => /No working X account/.test(r)));
  assert.ok(x.fix);
});

t("X: a stored session alone is NOT green when no X posts were read", () => {
  const i = base();
  i.twitter = { accounts: 8, accountsReadInWindow: 0, lastReadAt: at(80), errors: ["X / Twitter rate limit (429)", "HTTP 429 Rate limit exceeded"] };
  i.collector.lastRun = { finishedAt: at(1), ok: true, errors: ["Not signed in to TWITTER"] };
  const x = judgeTwitter(i);
  assert.equal(x.verdict, "fail");
  assert.ok(x.reasons[0].includes("not signed in to X"));
  assert.ok(x.reasons.some((r) => /429\).* on 2 account/.test(r)));
});

t("LinkedIn: watchdog says signed out -> red with sign-in reason", () => {
  const i = base();
  i.linkedin = { accounts: 10, accountsReadInWindow: 0, lastReadAt: at(60), errors: [] };
  i.linkedinSession = { state: "signed_out", since: at(50) };
  const li = judgeLinkedIn(i);
  assert.equal(li.verdict, "fail");
  assert.ok(li.reasons[0].includes("not signed in to LinkedIn"));
  assert.ok(li.facts.some((f) => /SIGNED OUT/.test(f)));
});

t("LinkedIn: read long ago but within window count 0 -> red", () => {
  const i = base();
  i.linkedin.accountsReadInWindow = 0;
  i.linkedin.lastReadAt = at(49);
  assert.equal(judgeLinkedIn(i).verdict, "fail");
});

t("network with no tracked account -> grey 'unused', not red", () => {
  const i = base();
  i.twitter = { accounts: 0, accountsReadInWindow: 0, lastReadAt: null, errors: [] };
  assert.equal(judgeTwitter(i).verdict, "unused");
});

t("collector: none ever -> red; offline -> red; live -> green", () => {
  const i = base();
  i.collector = { agents: [], lastRun: null };
  assert.equal(judgeCollector(i).verdict, "fail");
  i.collector = { agents: [{ label: "B1", version: "0.29.0", lastSeenAt: at(30), live: false }], lastRun: null };
  const c = judgeCollector(i);
  assert.equal(c.verdict, "fail");
  assert.match(c.headline, /30 h ago/);
  assert.equal(judgeCollector(base()).verdict, "ok");
});

t("collectorSignedOut reads the extension's 'Not signed in to <PLATFORM>' error", () => {
  const run = { finishedAt: at(1), ok: false, errors: ["all cookie captures failed", "Not signed in to LINKEDIN"] };
  assert.equal(collectorSignedOut(run, "LINKEDIN"), true);
  assert.equal(collectorSignedOut(run, "TWITTER"), false);
  assert.equal(collectorSignedOut(null, "TWITTER"), false);
});

console.log(`\n${n} connection-health tests passed`);
