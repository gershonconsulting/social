# Social (social.gershon.ai) — STATUS

Last updated: 2026-12-29

## v4.101.0 — Dashboard standard (2027-01-01)
- ✅ 2027-01-01 (Olivier: Campaign's dashboard display is "the norm for ALL dashboard of ALL our platform dashboards and summaries"): raised tiles, numbers that count up, dials next to percentages, bars that grow. Shared file ga-dash.js, copied unchanged from gershonconsulting/campaign docs/dashboard-standard. Display only, no figure changes. ❌ Not yet seen on the live site with real data.

## Weekly board feed (2026-12-31)
- ✅ GET /api/weekly: read-only weekly figures for the board at dash.gershon.ai. Only the board's own signature opens it (public key at gershon-dash.pages.dev/.well-known/dash-jwks.json); no shared key exists. Counts every collected post of active campaign clients, ended clients left out. lib/dash-auth.ts, lib/dash/weekly.ts, tests/dash-weekly.test.mts. No schema change.

## v4.100.9 — New registration alert (2026-12-30)
- ✅ every self-registration emails report@ (name, email, company domain, country): lib/signup-alert.ts, called from linkedin-login-flow.ts (Olivier 2026-12-30). Never blocks the sign-in; one email per account. ❌ First real registration not seen yet.

## v4.100.7 — Weekly emails: faults seen in the first real send (2026-12-29, PR #104)
- ✅ One page followed under two names (Acosta, Ephicacy, ABRF) was counted twice: counted once, and the review box names the pair to clean up.
- ✅ Suggested actions: nothing on a competitor's post except a post of the client's own; no holiday posts, no "develop a team"; the AI writes about the company, not its contact ("Amos Lee"). New client prompt rules, cache v6.
- ✅ Pack: "Publish sent posts on 4 days, but none was found" instead of "Down to 0 posts" next to a B. No "(#3)", no "&amp;" in quoted posts.
- ❌ New AI wording not seen on a live run. ❌ Kiwa Digital has no "about" line in intelligence.ts.

## v4.100.6 — Reports and jobs no longer open to strangers (2026-12-28, Karen finding 6)
- ✅ `/api/report/*`, `/api/digest/*`, `/api/cron/*` and the two admin syncs need a session or a machine secret at the front door (lib/machine-gate.ts). Unchanged: signed action links, `/api/report/promote`, X-API-Key routes, the extension.
- ✅ Gershon's daily, monthly campaign and posting-alert pages open only in Gershon's workspace (lib/primary-viewer.ts). The health page needs any signed-in user or a machine key.
- 4.100.5 was never released: PR #104 went out as 4.100.7.

## v4.100.4 — Monday client reports really go out (2026-12-28)
- First Monday (12-28): no client Competitive report was sent. The morning run skips the brief when yesterday was a weekend day, and left before the client reports; on Mondays yesterday is always Sunday.
- ✅ `morningRun()` (ops/weekly.ts) decides the brief and the client reports separately. Tests in client-weekly.test.mts. A failed client report on a Monday now returns 502, so the timer retries (reports already sent are skipped).
- ❌ Weekly client pack still starts from GitHub's timer, which runs hours late.

## v4.100.3 — Flying Secoya ended (2026-12-26)
- ✅ Flying Secoya (247, mission ended 12-24) joins Enzymicals and PhiTech in `ENDED_CLIENTS`: no stall alert, no weekly competitive report, not graded in the weekly client pack. Data kept.

## v4.100.2 / extension 0.29.4 — "layout changed" was an ad; headlines out of post text (2026-12-25)
- "posts are on the page but none could be read" with no detail (Altavia, WALLIX, Arc Sustainability, Pilot500, Geometry, Canalchat…, extension 0.29.3): the only "Feed post" on the page is a LinkedIn ad. Checked live 12-25: Arc, Pilot500, Geometry have no posts at all; Altavia, WALLIX, and the profiles of WALLIX' CEO and Alexandre Rouleau show posts in a layout the reader knows, so there it was a feed not loaded yet.
- ✅ Reader waits up to 20 s more for posts, then says "no posts found on the page (only an ad is shown…)".
- ✅ Personal profiles: the headline LinkedIn prints after the date is no longer stored as post text. Ingest matches the cleaned text to the stored copy (`stored-post-match.ts`), so no duplicates.
- ✅ PhiTech ended (Olivier 12-25): no stall alert, no weekly report. ✅ Daily brief shows "last tried" beside each connection error.
- ❌ Collectors must load 0.29.4. ❌ GET /api/report/daily answers without sign-in (company names, errors): needs a decision.

## v4.100.1 — Company names in client report subjects (2026-12-25)
- ✅ Two weekly reports went out under a person ("Steven Renata", "Alexandre Rouleau"): Kiwa Digital and Altavia's second contact were missing from the client list in `src/lib/email/ga-subject.ts`. Added, and the report now looks the name up there when the workspace or its company row is named after the contact.
- ✅ No weekly competitive report for an ended client (Enzymicals AG still got one on Dec 25): same ended list as the stall alert.
- ❌ The client list is copied in 10 repos; a new client must be added in each. See the 2026-12-25 projects report.

## v4.100.0 — Weekly reports go out on Mondays (2026-12-25)
- Olivier: "Let's move them to Mondays, all reports from social."
- ✅ Client Competitive reports, client pack (renamed "Weekly client pack") and the weekly posting alert: Monday, for the calendar week that just ended (Mon-Sun). Daily brief and monthly reports unchanged.
- First Monday = 2026-12-28, week Dec 21-27. No pack on Friday Dec 25, so Dec 18-20 is in no client pack.

## v4.99.0 — The two weekly e-mails, new content and design (2026-12-25)
- Olivier: "We can do much better in term of content and design for the weekly emails."
- ✅ Friday client pack: problems first, campaigns graded on their own weekly target (Publish posts only), scoreboard, then per client the next step, best post and best competitor post. Failed scheduled posts show with their reason; unread pages are never shown as quiet; ended and duplicate clients are left out.
- ✅ Client weekly Competitive report (client workspaces): the finding, up to 3 actions each built on a real post, a table with the client's own row, posts worth reading. No collection figures; gaps appear only in the review box. Still held for review, still no link into Social.
- "Up 9150%" came from counting collected posts; both e-mails now compare posts by publication date.
- Code `src/lib/reports/weekly/*`, tests/weekly-emails.test.mts. No schema change. Gershon's Daily brief unchanged.
- ❌ Merge title must keep [skip-db-push]. ❌ Links open the company page when the collector stored no post id. ❌ New AI wording not seen on a live run.

## v4.98.3 — Next.js security upgrade + tests gate the deploy (2026-12-24)
- ✅ next / eslint-config-next 15.0.3 -> 15.5.31, next-auth 4.24.11 -> 4.24.15, plus plain `npm audit fix`. No schema change, no extension change.
- `overrides`: @cloudflare/next-on-pages caps Next at 15.5.2; the override lets the CI's `npm ci` accept 15.5.31.
- wrangler pinned to 4.81.1 (already the locked version): newer 4.x refuses Node 20, which the deploy uses.
- ✅ deploy.yml: typecheck + `npm test` run before the schema push and the deploy. dashboard-scope and report-settings tests added to `npm test`.
- Checked on Node 20 from a clean copy: npm ci, tsc, npm test, next-on-pages build; served locally: /dashboard -> /login, /api/clients 401 without a session and with a forged one, /login renders.
- ❌ Merge title must keep [skip-db-push]. ❌ Left: jspdf 2 -> 4 and jspdf-autotable 3 -> 5 (major), build-tool advisories with no fix.

## Cloudflare cron: Publish check every 15 min on weekdays (2026-12-23)
- Why: publish-sweep.yml ("every 15 min") really ran every 3-10 h on Dec 17-23, so failed-post alerts (Publish PUB-219) and direct-connection posts waited for it.
- ✅ Worker gershon-social-cron also POSTs publish.gershon.ai/api/cron/publish-sweep, Mon-Fri 11:00-23:45 UTC; GitHub schedule kept as backup. Tests 10/10, wrangler dry run OK.
- ❌ Merge = deploy (Olivier's OK), then check two runs 15 min apart.

## v4.98.2 / extension 0.29.3 — Health "no scan" = no READ; collector tab renewed (2026-12-23)
- Juliana 12-23: Health "no scan for 2d / 5d / 14d" (Gershon, Urban Factory, Altavia) while Flexidesktop collectors run; Social red strips for Gershon, Altavia, Amphasys.
- Cause Health: /api/matrix-stats used max(SocialPost.importedAt), set only on a post's FIRST import, so pages read daily but quiet looked unscanned.
- ✅ `src/lib/matrix/last-read.ts` `watchFreshness`: last = newest of last real read (POST_SYNC, not failed, itemsProcessed>0, same rule as the stall alert), the mirror source's read, newest import. tests/matrix-last-read.test.mts (6).
- Cause Altavia/Amphasys (inferred from the alerts, not seen on the Flexis): every company "did not finish loading its posts within 3 min" from 12-21/22, while short manual runs read all pages (Altavia 12-22 07:04-07:06 UTC). Chrome slows pages hidden 5+ min to one timer per minute; the scraper scrolls on a 1 s timer in a minimized window's reused tab.
- ✅ ext 0.29.3 sync-core.js: new collection tab when the tab is older than 4 min, of unknown age, or after a timeout (old tab closed). tests/tab-reopen.test.mjs +8.
- ✅ Scrape timeout is browser-side: no more "LinkedIn has most likely changed its pages" strip for it (collection-health-errors.ts).
- Gershon: collector read nothing since 12-21 17:03 UTC (stall alert); its computer was shut down for two weeks on 12-21 (likely host). ❌ Needs a collector on a computer that stays on.
- ❌ Flexidesktops must load 0.29.3 (download on social.gershon.ai). ❌ Live check of 0.29.3 on a Flexi not done.

## v4.98.1 / extension 0.29.2 — LinkedIn middle-dot date line (2026-12-16)
- Stall alert VALOS 12-16 21:51 UTC: 14 of 14 companies not read since Dec 5-15; 9 failed with "posts are on the page but none could be read — no date line in: Feed post | <Company> | · | F…". WALLIX (Gershon workspace) same since Dec 14. 6 units stalled, 9 healthy (run 49913712394).
- Cause (from the error text, not seen on a live page): LinkedIn now writes the date as "1w · Edited ·" or alone on its line; the reader only accepted "•". Old reader reproduces the exact alert text on a fixture.
- ✅ gx-linkedin.js `dateOf`: date line = a date then a dot (• or ·), "Edited" or nothing; body skips lone dot / Edited / Follow lines. tests/linkedin-repost.test.mjs +5 (13 pass; 4 new fail on the old reader).
- ✅ Stall alert names a real read error before "Skipped — no working X" (`isSkippedX`), test added.
- tsc clean, npm test green. ✅ Olivier picked 497 (2026-12-20): merged as #93. ❌ Each collector (Flexidesktops, Gershon) must then load 0.29.2. ❌ Not checked on a live LinkedIn page (Oattia browser not signed in to LinkedIn or Social).
## v4.98.0 — Client workspaces' Dashboard no longer empty (2026-12-16)
- Juliana 12-16: on every Flexidesktop the Social dashboard shows no data, though Health is green and sync ran (Valos / Dmitri first).
- Cause: Dashboard (v4.58.0) is hard-scoped to CAMPAIGN companies. Client workspaces hold INTERNAL / PARTNER / COMPETITION only, so it read "0 campaign companies", 0/0 networks. Posts were there (Summary page shows them).
- ✅ `src/lib/dashboard/scope.ts` `pickDashboardScope`: CAMPAIGN companies when any (Gershon, unchanged); else every tracked company, own brand first; source-only competitors still hidden. Header says "Your company and the companies you track". No schema change, no data touched.
- Tests: tests/dashboard-scope.test.mts (3). tsc clean, npm test green.
- ✅ Olivier picked 497 (2026-12-20): merged as #92.
## Daily brief on time: Cloudflare cron Worker deployed (2026-12-15)
- Cause: GitHub `schedule:` runs of daily-report.yml / daily-digest.yml started 15-21 h late every day in Dec (Mon 12-14 brief arrived Tue 08:57 UTC). cron-worker/ (#58, 12-02) was never deployed.
- ✅ `.github/workflows/deploy-social-cron.yml` deploys Worker `gershon-social-cron` (11:41 + 12:43 UTC) with secret CRON_SECRET = CF_CRON_SECRET, same route as deploy-socialtracking-cron.yml; runs on push to the default branch touching cron-worker/. Result posted on issue #5.
- ✅ (PR B, needs Olivier's OK: new key) Same Worker also sends report.gershoncrm.com's digest on time: Mon-Fri 11:43 + 22:47 UTC POST /api/digest?mode=morning|evening with REPORT_DIGEST_KEY (random, made once by the deploy workflow, also set as DIGEST_CRON_KEY on the gershoncrm-report Pages project, which is then redeployed; dry-run check sends nothing). Needs gershonconsulting/report PR #17 live.
- ✅ (2026-12-25) `schedule:` dropped from daily-report.yml / daily-digest.yml, Run button kept. Checked first: the Cloudflare Worker sent the Daily brief at 11:42 UTC on Dec 23, 24 and 25, and the late GitHub run on Dec 25 answered "already sent".
## v4.97.2 — No stall alert for ended clients (Enzymicals AG) (2026-12-15)
- Olivier (163): Social kept emailing "Data collection stopped" for Enzymicals AG, though David Liese asked on 2026-12-01 to stop all activities.
- ✅ `ENDED_CLIENTS` / `isMutedUnit` in collection-stall-core.ts: a unit whose client or workspace name is (or starts with) "Enzymicals" is skipped before any email; listed in the run's `muted`. More names via env COLLECTION_STALL_MUTE (comma list). No data changed, no schema change.
- Tests: collection-stall +3. tsc clean, npm test green.

## v4.97.1 / extension 0.29.1 — LinkedIn reposts are read (2026-12-15, PR #84, rebased on 4.97.0)
- Olivier: Flying Secoya, no content collected for Arc Sustainability. Daily briefs since late Nov: Arc Sustainability, Green Toolkit, Pilot500 (and Leverage Point some days) = "posts are on the page but none could be read (LinkedIn layout changed again)". Link and collector are fine (the page opens and shows posts).
- Cause (reproduced in a DOM model, not yet on the live page): a repost card holds two "Feed post" headings; the reader stopped climbing at the repost header, never saw the date line and dropped the post. Pages that mostly repost staff posts got 0. Also: date line searched in first 8 lines only; media-only posts stored as "Like Comment Repost Send".
- ✅ gx-linkedin.js: second climb (up to the next post's control button) when no date line; date in first 20 lines; action bar is not text; media-only posts named by image alt; the error now carries the first unreadable card's lines. Normal cards unchanged.
- Tests: tests/linkedin-repost.test.mjs (8; the old reader fails 7 of them with the exact live error). npm test, tsc, next build green.
- ❌ Collector Chromes must get 0.29.1 (self-reload when the folder holds it). Then check Arc Sustainability on the next daily brief.


## v4.97.0 — Settings: big ✓ / ✗ per connection (2026-12-11)
- Olivier: "a big green check when it is working and a big red cross when it is not… especially Twitter and LinkedIn. We don't have an X account for weeks."
- ✅ Settings → "Connection status" (top of the page): LinkedIn, X / Twitter, Chrome collector. GREEN only when posts from that network were really written into the workspace in the last 48 h (SocialPost.updatedAt); a stored cookie alone is never green. RED says why (collector "Not signed in to X/LinkedIn", LinkedIn watchdog signed out, no X session, X 429, collector offline) and what to do. Grey = no account tracked on that network.
- ✅ Rules `src/lib/settings/connection-health-core.ts`, data `GET /api/settings/connection-health` (read-only, never calls LinkedIn/X), card `components/settings/connection-health-card.tsx`. Removed the old "Captured sessions + live validation" card (its server-side test from a Cloudflare IP showed misleading "Test failed"/"Stored"; /api/cookies/verify route kept). X account card: red ✗ "No X account connected" instead of amber.
- Tests: tests/connection-health.test.mts (8). tsc clean, npm test green, next build ok.

## v4.96.3 — PuenteLatin / AmericanAbroad "X rate limit (429)" stall alert (2026-12-10)
- Olivier: "PuenteLatin - Data collection stopped - last read 2026-12-08 · reads fail: X rate limit (429)".
- Cause found: the 429 text is from the SERVER-SIDE X backup (Daily Sync, one X account for ~100 companies, X allows ~50 calls / 15 min) and it was still on the connection on 12-10, so the Chrome collector had not opened @PuenteLatin or @AmericanAbroadN since 12-09 20:08 UTC at least (any collector read overwrites lastSyncError). LinkedIn kept being read. Both companies are X-only, so they stall. The extension skips X silently when its X session capture fails (not signed in to X).
- ✅ Alert reason: a server X 429 is no longer reported as "reads fail"; it now says the collector skipped the X page (check X sign-in), or "not signed in to X" when the last background run reported it (`isServerXRateLimit`, `collector.lastJobErrors`).
- ✅ X backup: no more 2-s retry on 429; after a 429 the adapter stops calling X until x-rate-limit-reset (else 15 min) and reports RATE_LIMITED "not called" (per worker instance). Stops ~100 back-to-back 429s on the account.
- Tests: collection-stall +2, tests/x-rate-limit.test.mts (4).
- ❌ Human: sign the collector browser back in to X (x.com), then "Collect now" on /extension.

## v4.96.2 — Empty reads no longer count as collection (2026-12-10)
- ✅ The "Data collection stopped" alert only counts a run as a read when the collector saw at least one post (`itemsProcessed > 0`). Amphasys 12-08: 12/12 companies "no posts found on the page" still counted as reads, so two weeks of nothing never looked like a stall. Rule: `isRealRead` in collection-stall-core.ts; both DB queries in collection-stall.ts apply it. Tests: collection-stall (+2), full npm test, tsc clean.
- ❌ Expect more stall alerts at first (clients whose pages load empty). Root cause for Amphasys/PhiTech is on the client browser (LinkedIn pages show no posts): check LinkedIn sign-in and keep the collection tab open.

## v4.96.0 — Attainment, compliance and monthly campaign figures use Publish-only (2026-12-09)
- Olivier 2026-12-09 ("Attainment too"): from 2026-12-01 only posts published through Publish count as our work; posts the company made itself are not our job. Months before Dec 2026 keep the old rule.
- ✅ One shared rule `src/lib/publish-only.ts` (`splitOurWork`, `splitByClient`, `loadDeliveries`; matching = `postKey` of promote/published.ts, same as Social's feed and Social Tracking v0.10.0). Applies to CAMPAIGN and INTERNAL companies only.
- ✅ DailyCompliance (`compliance/engine.ts`): a day is GREEN only with a Publish post (a delivery not collected yet still counts). Result now also returns `companyPosts` and `rowsChanged`. No schema change.
- ✅ /api/campaigns/attainment: pct from the recomputed DailyCompliance; new `companyPosts` per period/campaign (not in pct).
- ✅ /api/campaigns/monthly + /r/<token> report data: postsPublished, engagement, attainment Publish-only; new `companyPosts` per company and in totals (API version unchanged, additive field; NOT shown in client pages).
- ✅ posting-alerts (internal Monday alert) derived fallback uses the same rule.
- ✅ Recompute path for stored Dec rows: GET /api/cron/recompute-publish-only (Bearer CRON_SECRET, from >= 2026-12-01 only) + workflow `recompute-publish-only.yml` (manual). Updates derived numbers, deletes nothing; prints rowsChanged.
- Tests: tests/publish-only.test.mts (8: Dec Publish counts; Dec non-Publish not counted but in company list; November unchanged; uncollected delivery; other company's delivery). tsc clean, npm test green, next build ok.
- ✅ Merged (PR #80) and live: /api/ping build 544, commit 53d34d4. Recompute run 48397159816 (Dec 1-9, 25 CAMPAIGN/INTERNAL companies, 0 failed): 30 stored rows changed, 163 company-made posts left out of the counts. Nothing deleted.
- ❌ Not covered: engine-level test (needs a database). Client-facing: next client monthly (Dec) sends 2027-01-01; client.gershon.ai/Promote pulls /api/campaigns/attainment and /monthly on demand.

## v4.95.2 / v4.95.3 — Daily Sync: which clients "fail" and why (2026-12-09)
- Olivier: which clients fail in the Daily Sync legacy batches, and why.
- ✅ v4.95.2 (PR #78, live build 541, commit cf48f95): legacy batches now return and the workflow prints `{client, platform, error}` per failure (errors sanitized: tokens masked, 200 chars). Run 48391765834 (manual, SUCCESS) gave the evidence: 45 failures, ALL on X/Twitter, none on LinkedIn.
  - 26 client records: "Skipped — no working X / Twitter credentials in Settings" (the workspace has no X session; X is deliberately not fetched). Not a failure.
  - 17 client records: X answered 429 "Rate limit exceeded" (10x Genomics, Accenture, BCG, Beckman Coulter Life Sciences, ImplementaSur, Leica Microsystems, McKinsey, PROMETRIKA, Quanterix, Quanticate, Sartorius, Phastar, Veramed, Bain, Bruker Spatial Biology, Cytel, Deloitte). Server-side X fetch is only a backup to the Chrome collector.
  - 3 real: X handle cannot be resolved: ChemoMetec (@ChemoMetec), MabDesign (@MabDesign_fr), Earth Angel (@earthangelnyc).
- ✅ v4.95.3: skipped and rate-limited are listed but no longer counted as failures (`classifyFailure`); X adapter retries once after 2 s on 429 and reports it as RATE_LIMITED. Response has `skipped` / `rateLimited` counts. No schema change, no data touched.
- ✅ Live (build 542, commit c99950f). Run 48393830008 (SUCCESS): failures 45 -> 3 (the 3 handles below); 25 skipped; 47 rate-limited (X 429 got heavier on the second run, retry-once does not clear it; it is the server-side backup path, the Chrome collector is the real one; run takes ~12 min instead of ~6).
- ❌ Human: correct or remove the X handle of ChemoMetec, MabDesign and Earth Angel (Social > Companies > the company > X / Twitter handle or account URL). Not done here.

## v4.95.1 — Daily Sync no longer times out (HTTP 524) (2026-12-08)
- Cause: after the 401 fix, /api/cron/daily-sync ran legacy fetch + compliance recompute for ~294 clients in ONE request and hit Cloudflare's 100 s limit.
- ✅ `/api/cron/daily-sync` now one stage per call: `?stage=prep` (one-shots only), `?stage=legacy&limit=10` (legacy fetch + followers per client, cursor), then `?stage=compliance&limit=25` (max 50, 60 s budget, returns `next` cursor or null). Mirror-sync no longer called from it (workflow step does it). No schema change, no data deleted. Logic `src/lib/jobs/daily-sync-batch.ts`.
- ✅ `.github/workflows/cron-sync.yml` loops prep then batches (max 40, each curl capped at 95 s) and fails on any non-200.
- Tests: tests/daily-sync-batch.test.mts (8). tsc clean, npm test green.
- First manual run after merge of #75 still timed out in `prep` (legacy fetch for all clients was inside it): split out as `legacy` stage; no per-batch SyncJob row is written any more.
- ✅ Live (build 539, commit 2452f48). Manual Daily Sync run 2026-12-09 03:14 UTC (run 48219446300): mirror-sync 200, prep 200, legacy batches all 200, compliance batches 200, workflow SUCCESS, no 524. Some clients report sync failures inside legacy batches (counted, not fatal).

## v4.95.0 — Why 8 clients had no data + per-client "Data collection stopped" alert (2026-12-08)
- Olivier: PhiTech, Amphasys, Meteor Biotech, Gershon Consulting, Urban Factory, MAbSilico, Valos, Altavia — no data although Internal / Competitors / Partners lists are filled in.
- Cause 1 (client workspaces): their companies are mirrors of Gershon-workspace sources; posts only reach them through /api/cron/mirror-sync, which was only called by daily-sync. `.github/workflows/cron-sync.yml` used `secrets.CRON_SECRET` (every other workflow uses `CF_CRON_SECRET`): every daily-sync run since at least 2026-11-08 returned HTTP 401, so mirror-sync never ran.
- Cause 2 (all, incl. Gershon Consulting): the Gershon Chrome collector (extension 0.29.0 is installed) stopped after Dec 4 21:09 ET ("tabs.update failed: No tab with id …" = collector tab closed); Daily briefs Dec 5 and Dec 6 = 0 posts. Collection resumed Dec 8 (508 posts in 24 h at 18:40 UTC).
- Cause 3: the old health-check watched ONE platform-wide signal (newest post anywhere), so one client read = "healthy" for everyone; it could never fire per client.
- ✅ cron-sync.yml: `CF_CRON_SECRET`, plus its own mirror-sync step (runs even if daily-sync fails), 06:07 UTC.
- ✅ Per-client alert: `src/lib/alerts/collection-stall(-core).ts`, `/api/cron/collection-stall` (GET preview / POST send, Bearer CRON_SECRET), `.github/workflows/collection-stall.yml` hourly at :23. Unit = client workspace (named by its INTERNAL company) or a CAMPAIGN/INTERNAL company of the Gershon workspace + its Competitor Watch. Stalled = its own company or all its companies without a successful read for 24 weekday hours (Sat/Sun New York not counted; env COLLECTION_STALL_HOURS). Mirrored companies count as read only up to the last mirror-sync. ONE email per stalled client per New York day to tools@gershonconsulting.com (internal only; env COLLECTION_STALL_TO accepts only @gershonconsulting.com), subject `Social by Gershon.AI - <Client> - Data collection stopped - ⚠ last read <date> · <reason>`. Reasons: mirror copy not run / Gershon collector offline (version) / job stuck / no collector in workspace / reads fail (last error). POST also runs mirror-sync when its last run is older than 6 h (`Setting mirror_sync_last`, stamped by mirror-sync). No weekend emails.
- Tests: tests/collection-stall.test.mts (11). tsc clean, npm test green.
- ✅ Live (build 535, commit 062e74a). Daily Sync run by hand 2026-12-08 18:54 UTC: mirror-sync HTTP 200, 36 mirrors, 68 posts copied into client workspaces, 0 errors.
- ❌ daily-sync itself now gets through auth but times out (HTTP 524, Cloudflare 100 s limit: recompute of compliance for ~294 clients). This was hidden behind the 401. Mirror-sync does not depend on it any more. Needs splitting into batches.
- ❌ First hourly alert run not seen yet (GitHub schedules can run late). No test email was sent.
- ❌ Duplicate Amphasys company in the Gershon workspace: "Amphasys" (cmv6rya4i…, 0 posts) and "Amphasys Bioprocessing" (cmwjfoooj…, posts). Merge/archive one in Companies (admin), not done here (data change).
- ❌ Collector tab keeps getting closed in Browser 1 (Dec 4 and Nov 25): keep the Chrome with the Social extension open and do not let other sessions close its tab.
- ❌ cron-worker (Cloudflare) not extended: the alert runs on GitHub Actions only.

## v4.94.0 — Gershon's own Social status in the weekly platform report (2026-12-07)
- Olivier: "Social is working for me" but the W49 report showed Gershon Consulting "0 companies watched (need 10)".
- Cause: /api/matrix-stats counted only competitors linked to the row's company + a client's own workspace; Gershon's competitors sit unlinked in the primary workspace, so client 1 was always 0.
- ✅ Agency row (INTERNAL company of the primary workspace, or the workspace name) now graded on Gershon's own watch list: competitors linked to its INTERNAL companies, its other INTERNAL brands, and COMPETITION companies not linked to any client (`src/lib/matrix/agency-watch.ts`, tests/agency-watch.test.mts). Clients unchanged.
- ❌ Live check pending: not yet seen on the live feed (needs the merge + deploy).

## v4.93.2 — Start and check a client workspace's collection from Gershon (2026-12-02)
- Olivier: "Make sure we collect content for all the existing companies" (Valos, LinkedIn only for now; Valos has no working X account).
- ✅ /api/admin/workspaces/collectors: POST { orgId } queues a collection of every company in that workspace (picked up by its own Chrome collector within a minute); GET now gives per company/platform post count, newest post, last saved and saved in the last 24 h.

## v4.93.1 — See a client workspace's collectors (2026-12-02)
- ✅ GET /api/admin/workspaces/collectors?orgId= (platform admin, read-only): that workspace's Chrome collectors (version, last check-in, listening), recent collection jobs, and last read per company/platform. /api/collect/queue only shows your own workspace, so Dmitri's Flexidesktop (VALOS) was invisible from Gershon.

## v4.93.0 + extension 0.29.0 — Collector saves as it goes, can't get stuck (2026-12-02)
- Olivier: "I'm on Social for Dmitri and I don't see any data." Cause: since 20 Nov only CAMPAIGN and INTERNAL companies were saved. The extension sent the whole run (~250 companies) to /api/extension/ingest in ONE request at the end; the server works through it in list order and ran out of its per-request budget after the first companies, so CLIENT/PARTNER/PROSPECT/COMPETITION (incl. the 93 competitor sources added 23 and 27 Nov, Valos' 11 among them) were never saved. On 2 Dec ~02:00 UTC a scrape that never returned then left the extension stuck, with every later collection queued behind it.
- ✅ `extension-src/sync-core.js`: results go to the server 5 companies at a time during the run (INGEST_CHUNK); a page scrape is cut off after 3 min (15 min for full history) and that company is skipped; server calls time out after 2 min. Run log gets ingest:chunk / scrape-timeout steps.
- ✅ `extension-src/gx-collect.js`: a run that lasts more than 5 h is stopped so the queue (daily, catch-up, Collect button) moves on.
- Tests: tests/collector-robust.test.mjs.
- ❌ The extension is unpacked from a folder on Olivier's PC: 0.29.0 has to be copied there and the stuck 0.28.1 reloaded before collection resumes. Then: collect Valos' 11 competitors and run mirror-sync so they show in Dmitri's workspace.

## v4.91.0 — Competitive report e-mail: new subject, clearer structure, source-only links (2026-12-01)
- Olivier: subject "Social by Gershon.ai — Meteor Biotech — Amos Lee — Competitive report — <Major highlights> — <date>" ✅ `src/lib/reports/ops/competitive-subject.ts` (person = workspace's first active admin; dropped on Gershon's own workspace; "⚠ " when nothing posted). Review-hold prefix moved from the subject to a yellow note at the top of the body.
- ✅ Body in 5 numbered parts: Major highlights → Suggested actions → What they posted → Company by company → Collection data.
- ✅ No Draft it / Done / Dismiss buttons in Competitive or Intelligence e-mails (the /actions page still has them).
- ✅ Client workspaces (no access to Social yet): no link into social.gershon.ai — only links to the source posts.
- ✅ Every action shows its source ("Source: Cradle · Competitor · LinkedIn · date"), the original post text and "How to use it" (`src/lib/actions/source.ts`; AI prompt asks for #id + howToUse; Intelligence cache key ops_intel:v4).
- Tests: tests/competitive-subject.test.mts, tests/action-source.test.mts. ❌ Not yet seen on a real Friday send.

## v4.90.0 — Promote feed: posts published through Publish only (2026-12-01)
- Olivier: "Valos — we are collecting all posts, not just the posts we created. We should only use Publish from December on."
- ✅ GET /api/report/promote?resource=published&clientId=&from=&to= (same PROMOTE_API_KEY): ScheduledPost POSTED per ET day + per platform; engagement from the matching collected SocialPost (LinkedIn activity id / X status id). Pure logic `src/lib/promote/published.ts`, tests/promote-published.test.mts. Read-only.
- client.gershon.ai uses it for Promote from Dec 2026 on (months before stay on collected posts).

## v4.89.0 — Competition list shows only the workspace's own competitors (2026-11-30)
- Cause: since v4.86.0 every client's competitors (WALLIX, VALOS, Meteor, Altavia… ~85) are created in Gershon's workspace as collection sources, then mirrored to the client's own workspace; they showed in Gershon's Competition list.
- ✅ `src/lib/competitors/source-only*.ts`: a COMPETITION company linked (Competitor Watch) only to non-INTERNAL companies is hidden from /api/clients (Companies list, Competition tab), dashboard ecosystem frames and analytics categories. Still collected by the extension and mirrored. Admin page passes `?includeSources=1` and still lists them. tests/source-only.test.mts.
- ❌ Unlinked COMPETITION companies stay visible (could be Gershon's own); link Gershon's real competitors to the Gershon Consulting company via Competitor Watch.

## v4.88.0 — Collected vs Posted menus (2026-11-30)
- Olivier: "I don't understand if we collect or if the company does not post." New menu group "Activity": /collected (14-day grid per company: read with posts / read, nothing new / striped = not read, our side) and /posted (Posting / Slowing 15–30d / Silent 30+d, judged ONLY on companies read; the rest in a dashed "Unknown" box, never called silent). Design: Claude Design canvas "Social Tracking — We didn't collect vs They didn't post", option C.
- ✅ GET /api/tracking/grid (SyncJob POST_SYNC rows = reads, kept 14 days; SocialPost counts per ET day). Pure logic `src/lib/tracking/grid.ts`, tests/tracking-grid.test.mts. Category tabs on both pages.
- ❌ Reads before v4.74.0 / older than 14 days are not stored, so the grid can't look further back.

## v4.87.2 + extension 0.28.1 — X "no tweet cards found" (nightly 2026-11-26)
- Cause: when an X profile showed no tweet cards, the reader only checked the first 400 characters of the page (X's sidebar fills them) for straight-apostrophe wording X no longer uses ("doesn't exist", "this account is private"; X prints U+2019 and "These posts are protected"), and had no "hasn't posted" case. Never-posted, renamed/deleted, suspended, protected and signed-out profiles all came back as "no tweet cards found (selectors may have changed)" and counted as failures (6 profiles incl. PhiTech, Enzymicals, Amphasys, Meteor Biotech, AmericanAbroad).
- ✅ `twitterDomScraper` reads the empty-state / main column: never posted → 0 posts, no error; `X_PROFILE_UNAVAILABLE:` (renamed/deleted/suspended), `X_PROFILE_PROTECTED:`, "login wall", "X timeline did not load"; clicks "Yes, view profile"; up to 4×2 s extra wait before calling it a selector change. tests/x-empty-profile.test.mjs.
- ❌ Owner: after installing 0.28.1, check the 6 profiles' new errors — X_PROFILE_UNAVAILABLE means the stored X handle must be fixed.

## v4.87.1 — daily brief counted other workspaces' failures (nightly 2026-11-26)
- Cause: "Failed collection attempts" (51 on 11-24, 77 on 11-23) came from ONE global heartbeat shared by every workspace, and counts one per company per run (13 runs → a dead link counts 13). "Connections in error" / "LinkedIn links to fix" queried all workspaces (cron = unscoped client), so competitors moved to client workspaces by v4.86.0 (Integer Group, Mars United, Geometry Global, Green Shot …) showed in Gershon's brief; the digest (scoped) did not list them.
- ✅ Per-workspace heartbeat (OrgSetting `collection_heartbeat`, written from `recordExtensionSyncLog`; global row still written; first day falls back to global). Day keeps distinct failed profiles → hint "counted once per run · N distinct profiles". Both brief lists scoped to the workspace. `heartbeat-core.ts`, `reports/collection-scope.ts`, tests/heartbeat-scope.test.mts.
- ❌ Real failures left: closed collector tab (extension 0.28.0 not yet installed — brief says 0.27.0), X "no tweet cards found" (6 profiles), 2 dead LinkedIn links (MMI, Dyadic).

## v4.87.0 + extension 0.28.0 — false "LinkedIn collection is not working" (2026-11-25)
- Cause: at 16:04 UTC the collector's tab in Browser 1 was closed mid-run; every following company failed with "tabs.update failed: No tab with id …" (19 LinkedIn + 5 X), was recorded as 0 posts, and the red strip blamed LinkedIn. LinkedIn's pages were checked live: the 0.27.0 reader still reads them.
- ✅ Extension 0.28.0: `scrapeKeepingTab()` in sync-core.js opens a fresh tab and retries the company when the tab is gone. tests/tab-reopen.test.mjs.
- ✅ Server: browser-side errors (closed tab, removed frame, unscriptable page) no longer count toward the LinkedIn alarm (`src/lib/collection-health-errors.ts`), also for entries already stored. tests/collection-health.test.mts.
- ❌ What closes the collector's tab is not identified (another Claude-in-Chrome session using the same Chrome is the likely suspect).

## v4.86.1 — exact-post links (PR #44 rebuilt 2026-11-25)
- ✅ /clients/<id>?post=<postId> opens Collected posts on "All time", scrolls to that post and outlines it in red. Used by Social Tracking v0.9.0 weekly report "View in Social" buttons.

## Deploy route
Push / merge to `claude/social-campaign-verification-jiG5E` (the default branch) → `.github/workflows/deploy.yml` → Cloudflare Pages `gershoncrm-social`.
Commits with `[skip-db-push]` in the message skip `prisma db push` (code-only changes).
Live check: `GET https://social.gershon.ai/api/ping` → `commit` = deployed SHA, `build` = run number.

## Current — v4.85.0 (Posting report: new subject, weekdays only)
- ✅ Olivier 2026-11-23: subject "Social by Gershon.ai — <Workspace> — Master Posting report W<ISO week>" (week of the report's last day); title "Master Posting Report — W<n>"; grid shows Mon–Fri only (Sat/Sun hidden). `src/lib/reports/ops/posting-subject.ts`, tests/posting-subject.test.mts.

## Previous — v4.82.0 (on top of v4.81.0 #42) (report bundling: fewer emails)
- ✅ Olivier 2026-11-23 "Too many reports … consolidate" → option 1. Setting `report_bundling` (default on; "off" = old separate emails; `?separate=1` per call).
- ✅ Daily brief: POST /api/report/daily sends ONE email = Collection + Posting + Competitive + Intelligence + Digest (each section only if due in Settings → Reports), alerts banner (collection, extension, LinkedIn signed out). To = union of the five reports' recipients (report@, sales@, Aina). Sections fetched from their own GET endpoints (own Worker request each). Idempotent per ET day (`daily_brief_sent` + Resend key). `src/lib/reports/bundle/*`.
- ✅ Digest POST no longer emails (section of the brief); its fallback sends the brief; it also flushes an unsent Friday pack the day after.
- ✅ LinkedIn sign-out email skipped for Gershon's workspace (banner in the brief + extension voice); other workspaces unchanged.
- ✅ Friday: each ?client= call stages a row in `friday_pack:<Friday>`; the call completing the list sends ONE pack (per client: numbers + 3 report links). ?flush=1 manual. Was 3 emails × 14 clients.
- ✅ Monthly: all category reports in ONE email, every PDF attached (was 8). Client company reports unchanged.
- ✅ Weekly/monthly posting alerts to social@ default OFF (Social Tracking's Monday weekly + monthly cover them); switch back on in Settings.
- ✅ Unchanged: client workspace Competitive (Fridays, review hold), monthly client reports + Bcc, collection-stalled alert.
- tests/bundle.test.mts; tsc + npm test + next build green.

## Previous — v4.81.0 (fewer emails)
- ✅ v4.81.0 (Olivier 2026-11-14 "Too many emails sent. Review and re organize the emails from this platform"): from ~80 emails a week to ~26.
  - Daily: ONE email — Social Collection Report (keeps the "collector did not run" alarm). Posting, Competitive, Intelligence and Digest now default to WEEKLY (Monday). `src/lib/reports/settings.ts` defaults; a frequency saved in Settings → Reports still wins.
  - Friday client pack: ONE email per client ("Client report" = Company + Competitive + Intelligence stacked) instead of three — 45 → 15. `combineFridayHtml` / `fridayPackSubject` in `friday/pack.ts`, `sendFridayPack` in `friday/send.ts`; same sent-marker + idempotency key as the old Company email. Previews stay one page per report.
  - tsc + npm test green (new `tests/friday-pack.test.mts` 5/5).
- ❌ Still several separate Monday emails (Posting, Competitive, Intelligence, Digest) — could become one "Monday pack".

## Previous — v4.80.2 (digest says "No collection")
- ✅ v4.80.2 (nightly 2026-11-20): internal daily digest no longer looks like a quiet day when nothing was collected. Headline + subject: "⚠ No collection on <day> — 0 posts (collector did not run / collector failed: N runs, F failed, 0 stored; top error …)". New "Collection status" block on every digest: heartbeat runs/attempted/stored/failed, last successful collection date, profiles missing X of 120 with top reasons, top current collection errors. Normal-day subject unchanged. `src/lib/reports/digest-headline.ts`, `tests/digest-headline.test.mts`; tsc + npm test green.
- ❌ Separate "⛔ NO COLLECTION" mail NOT merged: it is the daily Social Collection Report itself (scorecard + links to fix); dropping it on bad days would lose that. Both now carry the same verdict.
- ❌ Root cause of the 0-post days: collector runs (11-18: 13 runs, 20 failed) but LinkedIn harvest reads nothing ("LinkedIn layout changed again" / "no posts found"), extension 0.27.0 — needs a new extension release with updated LinkedIn selectors (live DOM needed). Report sends land ~7-8h after their cron time (digest cron 13:00Z, sent ~21:10Z) — check Actions schedule.

## Previous — v4.80.1 (GC sender on internal emails)
- ✅ v4.80.1 (nightly 2026-11-19): emails whose To/Cc are ALL Gershon addresses (gershonconsulting.com / gershon.ai) go out as "GC Social" (was "Social.gershon.ai") and Talking Points relay mails as "GC Talking Points" (was "Talking Points"). Any client recipient → sender unchanged. Address never changes. One hook: `internalSender()` in `src/lib/email/sender.ts`, applied in `withAuditBcc()`. `tests/internal-sender.test.mts`; tsc + npm test green.
- ❌ Subjects still carry no task/report number: no number is assigned to Social's reports in any registry — Olivier to assign.

## Open ❌
- Resend retry not yet on the LinkedIn sign-out alert (`api/extension/linkedin-session`) and `workspaces/import-radar-competitors` ❌
- `.github/workflows/friday-reports.yml`: remove the spent one-off line `0 19 14 11 *` + guard step, add `concurrency: friday-reports` (the nightly GitHub App has no `workflows` permission; harmless meanwhile; exact edit in PR #38 body) ❌
- E-mail sender name: internal-only emails now "GC Social" (v4.80.1, audit option "GC + number for internal only"); client emails still "Social.gershon.ai"; subject numbers not assigned yet ❌
- #18 v4.70.0 Actions (per-workspace competitive report to client admins) ❌
- #20 v4.71.0 Settings → Reports ❌
- GET /api/report/ops?kind=… previews readable without sign-in ❌
- `src/lib/reports/et-days.ts` tzOffsetMs parses locale strings: the "DST end day is 25 hours" test fails when the process TZ is America/New_York (passes in UTC = CI/Cloudflare). Harden with Intl formatToParts ❌

- ✅ 2026-12-07 (Olivier: "Don't create report for week-ends"): no Daily brief / Collection report / Digest for a Saturday or Sunday (ET reported day), on every path (cron, digest fallback). ?weekend=1 or an explicit ?to= overrides. 1st-of-month and Friday sends untouched. `isWeekendReportDay` / `isWeekendDayKey` in src/lib/reports/et-days.ts, tests/et-days.test.mts.
