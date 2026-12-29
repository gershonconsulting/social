export const runtime = 'edge';
import { NextRequest, NextResponse } from "next/server";
import { canPreview } from "@/lib/preview-access";
import { buildDailyReport } from "@/lib/reports/daily-report";
import { renderDailyReportHtml } from "@/lib/reports/daily-report-render";
import { collectionReportSubject as dailyReportSubject } from "@/lib/reports/collection-subject";
import { sendDailyReport } from "@/lib/reports/daily-report-send";
import { sendOps } from "@/lib/reports/ops";
import { bundlingOn } from "@/lib/reports/bundle/mode";
import { sendDailyBrief } from "@/lib/reports/bundle/daily-brief";
import { etDayKey } from "@/lib/reports/et-days";
import { morningRun } from "@/lib/reports/ops/weekly";

/**
 * GET  /api/report/daily              — render the email in the browser (never sends)
 * GET  /api/report/daily?format=json  — the raw numbers behind it
 * POST /api/report/daily              — build AND send via Resend
 *        ?force=1                     — send even if today's report already went out
 *
 * Auth (GET): signed in to the primary workspace, or the Bearer key below.
 * Auth (POST): Bearer CRON_SECRET or DIGEST_SECRET — same secret the
 * daily digest and health check use, so no new secret to provision.
 * Recipient: REPORT_TO, defaulting to report@gershonconsulting.com per the
 * platform-report-email convention.
 */
export async function GET(req: NextRequest) {
  if (!(await canPreview(req))) return NextResponse.json({ success: false, error: "Sign in to social.gershon.ai to see this report." }, { status: 401 });
  try {
    const format = new URL(req.url).searchParams.get("format");
    const report = await buildDailyReport();
    if (format === "json") {
      return NextResponse.json({
        success: true,
        data: { subject: dailyReportSubject(report), report },
      });
    }
    return new NextResponse(renderDailyReportHtml(report), {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "report build failed";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization") || "";
  const secret = process.env.CRON_SECRET || process.env.DIGEST_SECRET;
  if (secret && auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const url = new URL(req.url);
    const force = url.searchParams.get("force") === "1";
    const to = url.searchParams.get("to") || undefined;
    // Olivier 2026-12-07: no daily report for a Saturday or Sunday (ET). ?weekend=1 overrides.
    // v4.100.4: the Monday run covers Sunday (no brief) but still sends the weekly client reports.
    const run = morningRun(new Date(), { weekend: url.searchParams.get("weekend") === "1", force });
    if (!run.brief) {
      const workspaces = run.clientReports ? await sendOps({ force, to, primary: false }) : null;
      const ok = !workspaces || workspaces.every((w) => w.sent || ("skipped" in w && w.skipped));
      return NextResponse.json({ success: ok, data: { sent: false, skipped: "weekend", day: etDayKey(1), workspaces } }, { status: ok ? 200 : 502 });
    }
    // v4.82.0: ONE Daily brief (Collection + Posting + Competitive + Intelligence + Digest)
    // instead of five emails. ?separate=1 or Setting report_bundling=off → the old separate emails.
    if (url.searchParams.get("separate") !== "1" && (await bundlingOn())) {
      const brief = await sendDailyBrief({ force, to });
      let workspaces: unknown = null;
      try {
        workspaces = await sendOps({ force, to, primary: false }); // client workspaces' Monday Competitive (review hold unchanged)
      } catch (e) {
        workspaces = { error: e instanceof Error ? e.message : String(e) };
      }
      const ok = brief.sent || brief.skipped !== null;
      return NextResponse.json({ success: ok, data: { brief, workspaces } }, { status: ok ? 200 : 502 });
    }
    const r = await sendDailyReport({ force, to });
    // v4.49.0 — the same morning cron also sends the Posting, Content Ready
    // and Competitive reports (four separate emails to report@). Each one is
    // idempotent per day, so a retry never double-sends. ?only=1 skips them.
    let ops: unknown = null;
    if (url.searchParams.get("only") !== "1") {
      try {
        ops = await sendOps({ force, to });
      } catch (e) {
        ops = { error: e instanceof Error ? e.message : String(e) };
      }
    }
    return NextResponse.json(
      {
        success: r.sent || r.skipped !== null,
        data: {
          day: r.dayKey,
          subject: r.subject,
          to: r.to,
          sent: r.sent,
          skipped: r.skipped,
          status: r.status,
          error: r.error,
          statusLevel: r.report.status.level,
          extensionLevel: r.report.extension.level,
          progress: r.report.progress,
          ops,
        },
      },
      { status: r.sent || r.skipped ? 200 : 502 },
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : "report send failed";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
