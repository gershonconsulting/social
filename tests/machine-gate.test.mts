// v4.100.6 — the front door for reports and jobs, through the real middleware. No DB, no network.
// Run: npx tsx tests/machine-gate.test.mts
import assert from "node:assert/strict";
process.env.CRON_SECRET = "unit-cron-secret";
process.env.NEXTAUTH_SECRET = "unit-nextauth-secret";
delete process.env.DIGEST_SECRET;
delete process.env.HEALTH_SECRET;
const { NextRequest } = await import("next/server");
const { encode } = await import("next-auth/jwt");
const MM: any = await import("../src/middleware.ts");
const middleware = (MM.middleware || MM.default.middleware) as (r: any) => Promise<Response>;
const call = (path: string, headers: Record<string, string> = {}, method = "GET") =>
  middleware(new NextRequest(`https://social.gershon.ai${path}`, { method, headers: { host: "social.gershon.ai", ...headers } }));
const passes = (r: Response) => r.headers.get("x-middleware-next") === "1";
const bearer = (s: string) => ({ authorization: `Bearer ${s}` });

const closed = [
  "/api/report/daily", "/api/report/daily?format=json", "/api/report/ops?kind=posting", "/api/report/friday", "/api/report/monthly",
  "/api/digest/daily", "/api/cron/campaign-monthly-report", "/api/cron/posting-alert", "/api/cron/health-check",
  "/api/cron/scrape-all-clients", "/api/cron/pb-import-latest", "/api/cron/phantombuster-sync", "/api/cron/daily-sync",
  "/api/admin/sheets-sync", "/api/admin/streak-sync",
];
for (const p of closed) {
  assert.equal((await call(p)).status, 401, `stranger: ${p}`);
  assert.equal((await call(p, {}, "POST")).status, 401, `stranger POST: ${p}`);
  for (const bad of ["wrong", "", "undefined"]) assert.equal((await call(p, bearer(bad))).status, 401, `bad key: ${p}`);
  assert.ok(passes(await call(p, bearer("unit-cron-secret"))), `our timer: ${p}`);
  assert.ok(passes(await call(p, bearer("unit-cron-secret"), "POST")), `our timer POST: ${p}`);
}
const jwt = await encode({ token: { id: "u1" }, secret: "unit-nextauth-secret" });
const session = { cookie: `__Secure-next-auth.session-token=${jwt}; next-auth.session-token=${jwt}` };
process.env.NEXTAUTH_URL = "https://social.gershon.ai";
assert.ok(passes(await call("/api/cron/phantombuster-sync", session)), "the Sync button keeps working");
assert.ok(passes(await call("/api/report/ops?kind=competitive", session)));

// Routes with their own proof still reach that check.
for (const p of ["/api/report/action?o=1&a=2&s=done&t=x", "/api/report/promote?resource=clients", "/api/campaigns/attainment", "/api/campaigns/monthly", "/api/matrix-stats", "/api/ping", "/api/relay/talkingpoints", "/api/test/health", "/api/extension/version", "/api/auth/session"]) {
  assert.ok(passes(await call(p)), `own check: ${p}`);
}
console.log("machine-gate: ok");
