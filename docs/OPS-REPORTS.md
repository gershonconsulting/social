# Daily operations reports (v4.49.0, Intelligence v4.50.0)

Four separate emails to report@gershonconsulting.com every morning at 08:00 ET,
from "GC Social <reports@gershon.ai>". All are features of the app (no Claude task).

| # | Email | Question it answers | Route |
|---|-------|---------------------|-------|
| 1 | Social Collection Report | Is the Chrome extension collecting? (heartbeat, volume, extension version) | `/api/report/daily` |
| 2 | Social Posting Report | Did every campaign / internal company post? 7-day grid vs its posts-per-week target, missed/failed publishes | `/api/report/ops?kind=posting` |
| 3 | Social Content Ready Report | Approved content ready per company, days covered (target 7), runs-out date, drafts / with client / changes | `/api/report/ops?kind=content` |
| 5 | Social Intelligence Report (to **sales@gershonconsulting.com**) | Cloudflare Workers AI reads the week's competitor/partner posts and gives insights, actions per our company, posts to engage with, post ideas. Cached per day; rule-based fallback | `/api/report/ops?kind=intelligence` |
| 4 | Social Competitive Report | Competitor + partner posts collected per day (7 d) and per week (4 wk), topics, format, hashtags, words, top posts, per company | `/api/report/ops?kind=competitive` |

- GET = preview in the browser, `&format=json` = numbers. POST = send (Bearer CRON_SECRET).
- Schedule: `.github/workflows/daily-report.yml` POSTs `/api/report/daily`, which sends #1 and then chains #2–#4 (`?only=1` sends #1 alone).
- Each email is idempotent per ET day (`settings.ops_reports_sent`); `?force=1` resends, `?to=` redirects for testing.
- Code: `src/lib/reports/ops/{shell,posting,content,competitive,index}.ts`.

## v4.70.0 — Actions, for every workspace

Olivier, 2026-11-04: "The social competitive report is a great tool. We should have that for all users on social.gershon.ai. How can we turn this knowledge into actions?"

- **Action cards** (`src/lib/actions/*`): every day's Intelligence run becomes cards in the three campaign pillars — **Promote** (post on what works for competitors or on what they leave out), **Network** (reach out to the people/partners behind it), **Engage** (comment on / share the posts that matter). Stored per workspace in OrgSetting `intel_actions` (no schema change). Stable id per day + text, so re-runs never duplicate and statuses survive.
- **One click**: the Competitive email (and the Intelligence email to sales@) carries `Draft it` / `✓ Done` / `Dismiss` under every action. Done/Dismiss are signed links (`/api/report/action`, HMAC with NEXTAUTH_SECRET — no sign-in needed, one card, one status). `Draft it` opens **/actions** (new menu item), where Intelligence writes the post / comment / note, the user edits, copies, or — for a campaign/internal company's post — **Send to Publish** (creates a DRAFT ContentItem; same database, validated in Publish).
- **Results**: "Last week's actions — what happened" in the email and on /actions — suggested / done / dismissed per pillar, and for each action marked done, the company's posts and engagement per post in the 7 days after it vs its usual week.
- **Every workspace**: the morning cron (`/api/report/daily` → `sendOps`) now also sends each other workspace that watches ≥1 competitor/partner its own Competitive report with its own actions, to that workspace's ADMIN users, from "Social by Gershon.AI <reports@gershon.ai>". Each workspace is built in its own request (`POST /api/report/ops?kind=competitive&workspace=<orgId>`). Client workspaces get no links to Gershon's internal reports, an AI prompt framed around their own company, and their own Intelligence cache (`ops_intel:v3:<orgId>:<day>`).
- **Setup**: /welcome step 3 now needs **at least 3 competitors** (default category Competitor); /actions shows the same nudge.
- Browser preview `GET /api/report/ops?kind=…` shows the signed-in user's own workspace (no session = Gershon's, as before).
- Test: `NEXTAUTH_SECRET=x npx tsx --tsconfig tests/tsconfig.test.json tests/actions.test.mts`.

## v4.82.0 — report bundling (one email per mailbox per cadence)

| Before | After |
|---|---|
| 5 daily emails (Collection, Posting, Competitive, Intelligence→sales@, Digest) | 1 **Daily brief** (POST /api/report/daily) to all their recipients, alerts banner on top |
| 3 Friday emails × every client | 1 **weekly client pack**, Mondays since v4.100.0 (rows + 3 report links per client) |
| 8 monthly category emails | 1 monthly email, every PDF attached |
| Weekly + monthly posting alert → social@ | off by default (Social Tracking covers them) |
| LinkedIn signed-out email (Gershon workspace) | banner in the Daily brief |

Switch: Setting `report_bundling` = `off` restores every separate email; `?separate=1` on a POST does it for one run.
Code: `src/lib/reports/bundle/{combine,mode,daily-brief,friday-pack}.ts`. Test: `tests/bundle.test.mts`.

### Weekly e-mails (v4.99.0, Mondays since v4.100.0)

Every weekly report goes out on Monday (New York) for the calendar week that just ended, Mon–Sun:
client workspaces' Competitive report with the 11:41 UTC brief, the client pack from `friday-reports.yml`
(13:17 UTC; the Tuesday digest sends it if that run failed), the weekly posting alert (off by default).

`src/lib/reports/weekly/`: `kit.ts` (look + content rules), `pack-data.ts` + `pack-email.ts` (weekly client pack),
`client-data.ts` + `client-email.ts` (client workspaces' weekly Competitive report). Test: `tests/weekly-emails.test.mts`.

- Grade = planned days with a post sent through Publish / the client's weekly target: 100% A, 80% B, 60% C, less D, none F.
- An action needs a source post and is dropped when it is vague ("research…"), built on a greeting, or courts a competitor.
- Reactions = likes + comments + shares. Volumes compare publication dates, never collection dates.
- What the reviewer must know (unread companies, last read) is in the yellow box only, not in the report.

