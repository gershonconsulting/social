/**
 * Monthly report — build and deliver.
 *
 *   • one report per client category (Campaigns, Clients, Partners, …) → GC report inbox
 *     (Campaigns also → sales@, the audience of the older campaign report)
 *   • one report per CAMPAIGN company → report@ ONLY, as a draft for the team to review.
 *     2026-12-01: the app NEVER e-mails a client — the Gershon team sends client reports.
 *
 * Each email carries the full report in the body AND the same one-page PDF as
 * an attachment (the Linalysis pattern). Idempotent PER ITEM in
 * settings.monthly_report_sent, so a retry only sends what is still missing
 * and nobody ever gets the same month twice.
 */
import { gaSubject, withSubjectFooter } from "@/lib/email/ga-subject";
import { reportPlan } from "../settings";
import prisma from "@/lib/db";
import { categoryModel, companyModel, type CategoryModel, type CompanyModel, type MonthWindow } from "./model";
import { categoryPdf, companyPdf } from "./render-pdf";
import { categoryHtml, companyHtml } from "./render-html";
import { categoryReportType, monthlySubject } from "@/lib/email/subject";
import { loadCategories, loadCompanyExtras, monthWindow, primaryOrgId } from "./data";
import { APP_VERSION } from "@/lib/extension-version";
import { competitionHtml, competitionModel, competitionPdf, type CompetitionModel } from "./competition";
import { withAuditBcc } from "@/lib/mail-bcc";
import { sendResend } from "@/lib/resend-send";
import { bundlingOn } from "../bundle/mode";
import { combineEmail, slugId } from "../bundle/combine";

export const MONTHLY_SENT_KEY = "monthly_report_sent";
const REPORT_INBOX = "report@gershonconsulting.com";
const SALES_INBOX = "sales@gershonconsulting.com";
// Sender naming rule: Gershon-internal reports carry the "GC" prefix; the
// client-facing one keeps the product name. gershon.ai is the only verified domain.
// 2026-11-09: one sender name for every e-mail, internal or client-facing.
const FROM_INTERNAL = "Social.gershon.ai <reports@gershon.ai>";
// No client sender: the app never e-mails clients (2026-12-01).

export function buildLabel(): string {
  const sha = (process.env.NEXT_PUBLIC_APP_VERSION || "").slice(0, 7);
  return [`Social v${APP_VERSION}`, sha].filter(Boolean).join(" · ");
}

type Sent = Record<string, Record<string, string>>;
async function readSent(): Promise<Sent> {
  const row = await prisma.setting.findUnique({ where: { key: MONTHLY_SENT_KEY } });
  try { const v = JSON.parse(row?.value || "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; }
}
async function markSent(month: string, item: string, note: string) {
  const s = await readSent();
  s[month] = s[month] || {};
  s[month][item] = `${new Date().toISOString()} ${note}`;
  const keys = Object.keys(s).sort();
  while (keys.length > 13) delete s[keys.shift() as string];
  const value = JSON.stringify(s);
  await prisma.setting.upsert({ where: { key: MONTHLY_SENT_KEY }, update: { value }, create: { key: MONTHLY_SENT_KEY, value } });
}

async function resend(msg: { from: string; to: string[]; bcc?: string[]; subject: string; html: string; filename: string; pdf: string; more?: Array<{ filename: string; content: string }> }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, error: "RESEND_API_KEY not set" };
  try {
    // v4.78.6: retries 429/5xx/network 3x with one Idempotency-Key (lib/resend-send.ts).
    const r = await sendResend(key, withAuditBcc({
      from: msg.from, to: msg.to, bcc: msg.bcc?.length ? msg.bcc : undefined, subject: msg.subject, html: msg.html,
      attachments: [{ filename: msg.filename, content: msg.pdf }, ...(msg.more || [])],
    }), { label: "monthly-report" });
    return r.ok ? { ok: true, id: r.id } : { ok: false, status: r.status, error: (r.error || "").slice(0, 300) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export interface MonthlyBuild {
  win: MonthWindow;
  /** Workspace (company) name shown in the category / competition subjects. */
  workspace?: string;
  categories: Array<CategoryModel | CompetitionModel>;
  companies: Array<{ model: CompanyModel; recipients: string[] }>;
}

/** Build every model for a month (no sending). */
export async function buildMonthly(month?: string | null): Promise<MonthlyBuild> {
  const win = monthWindow(month);
  const orgId = await primaryOrgId();
  const workspace = await prisma.organization.findUnique({ where: { id: orgId }, select: { name: true } }).then((o) => o?.name?.trim() || undefined).catch(() => undefined);
  const cats = await loadCategories(win, orgId);
  const companies: MonthlyBuild["companies"] = [];
  for (const cat of cats.filter((c) => c.perCompany)) {
    for (const c of cat.companies) {
      if (!(c.li + c.x)) continue;
      const extras = await loadCompanyExtras(win, orgId, c);
      const model = companyModel(win, c, extras);
      if (model) companies.push({ model, recipients: extras.recipients });
    }
    cat.delivered = companies.filter((x) => x.recipients.length && cat.companies.some((c) => c.id === x.model.id)).map((x) => x.model.name);
  }
  // Competition gets its own learning report; every other category the standard one.
  const categories = cats
    .map((c) => (c.key === "COMPETITION" ? competitionModel(win, c) : categoryModel(win, c)))
    .filter((m): m is CategoryModel | CompetitionModel => !!m);
  return { win, workspace, categories, companies };
}

export function renderCategory(b: MonthlyBuild, m: CategoryModel | CompetitionModel) {
  const build = buildLabel();
  if (m.kind === "competition") {
    return { subject: monthlySubject(b.workspace, b.win, "Competitive report"), html: competitionHtml(b.win, m, build), pdf: competitionPdf(b.win, m, build), filename: `social-${b.win.key}-competition.pdf` };
  }
  return { subject: monthlySubject(b.workspace, b.win, categoryReportType(m.key, m.label)), html: categoryHtml(b.win, m, build), pdf: categoryPdf(b.win, m, build), filename: `social-${b.win.key}-${slug(m.label)}.pdf` };
}
export function renderCompany(b: MonthlyBuild, m: CompanyModel, to: string) {
  const build = buildLabel();
  return { subject: monthlySubject(m.name, b.win, "Company report"), html: companyHtml(b.win, m, build, to), pdf: companyPdf(b.win, m, build), filename: `social-${b.win.key}-${slug(m.name)}.pdf` };
}

export interface MonthlyRunResult {
  month: string;
  results: Array<{ item: string; to?: string[]; ok?: boolean; skipped?: string; error?: string; id?: string }>;
}

export async function runMonthlyReports(opts: { month?: string | null; force?: boolean; dry?: boolean } = {}): Promise<MonthlyRunResult> {
  const b = await buildMonthly(opts.month);
  const sent = opts.force ? {} : (await readSent())[b.win.key] || {};
  const out: MonthlyRunResult = { month: b.win.key, results: [] };
  // Settings → Reports (v4.71.0): category recipients + client-report copies, or Off.
  const catPlan = await reportPlan("monthly-category", [REPORT_INBOX]);
  const coPlan = await reportPlan("monthly-company", [REPORT_INBOX]);

  // 1. Each campaign company's own report first, so the category report can
  //    say who received theirs.
  for (const c of b.companies) {
    const item = `co:${c.model.id}`;
    if (!opts.force && !coPlan.due) { out.results.push({ item: c.model.name, skipped: coPlan.skipReason || "off" }); continue; }
    if (sent[item]) { out.results.push({ item: c.model.name, skipped: `already sent ${sent[item]}` }); continue; }
    // 2026-12-01 Olivier: "We are the ones sending all reports to clients. Not the app."
    // The app NEVER e-mails a client: the report goes to the team (report@) as a draft to review.
    const r = renderCompany(b, c.model, c.recipients.join(", "));
    const to = [REPORT_INBOX];
    const forWho = c.recipients.length ? c.recipients.join(", ") : "no client email on file";
    // v4.92.0 standard: the old "to review / not sent to client" subject prefix moves to the footer.
    const subject = r.subject;
    const html = withSubjectFooter(r.html, `Held, not sent to client · to review, then send to: ${forWho}`);
    if (opts.dry) { out.results.push({ item: c.model.name, to, ok: true, skipped: "dry run" }); continue; }
    const s = await resend({ from: FROM_INTERNAL, to, subject, html, filename: r.filename, pdf: r.pdf.base64() });
    out.results.push({ item: c.model.name, to, ...s });
    if (s.ok) await markSent(b.win.key, item, `review draft → ${REPORT_INBOX}`);
    await pause(700);
  }

  // 2. v4.81.0: ONE email with every category (bodies one after the other + every PDF attached)
  //    instead of one email per category. Setting report_bundling=off → the old 8 emails.
  if (await bundlingOn()) {
    const todo = b.categories.filter((m) => !sent[`cat:${m.key}`]);
    if (!opts.force && !catPlan.due) { out.results.push({ item: "Monthly categories", skipped: catPlan.skipReason || "off" }); return out; }
    if (!todo.length) { out.results.push({ item: "Monthly categories", skipped: "already sent" }); return out; }
    const to = Array.from(new Set([...catPlan.to, ...(todo.some((m) => m.key === "CAMPAIGN") ? [SALES_INBOX] : [])]));
    const rendered = todo.map((m) => ({ m, r: renderCategory(b, m) }));
    if (opts.dry) { out.results.push({ item: `Monthly categories (${todo.length})`, to, ok: true, skipped: "dry run" }); return out; }
    const html = combineEmail({
      title: `Monthly reports — ${b.win.key}`,
      subtitle: `${todo.length} category reports in one email · each one is also attached as a PDF`,
      sections: rendered.map(({ m, r }) => ({ id: slugId(m.label), title: m.label, html: r.html })),
    });
    const [first, ...rest] = rendered;
    const s = await resend({
      from: FROM_INTERNAL, to, subject: gaSubject("Social", "Gershon Consulting", `${b.win.name} ${b.win.y} monthly reports`, [`${todo.length} categories`]), html,
      filename: first.r.filename, pdf: first.r.pdf.base64(),
      more: rest.map(({ r }) => ({ filename: r.filename, content: r.pdf.base64() })),
    });
    out.results.push({ item: `Monthly categories (${todo.map((m) => m.label).join(", ")})`, to, ...s });
    if (s.ok) for (const m of todo) await markSent(b.win.key, `cat:${m.key}`, `bundle → ${to.join(",")}`);
    return out;
  }

  // 2. One report per category.
  for (const m of b.categories) {
    const item = `cat:${m.key}`;
    if (!opts.force && !catPlan.due) { out.results.push({ item: m.label, skipped: catPlan.skipReason || "off" }); continue; }
    if (sent[item]) { out.results.push({ item: m.label, skipped: `already sent ${sent[item]}` }); continue; }
    const to = m.key === "CAMPAIGN" ? Array.from(new Set([...catPlan.to, SALES_INBOX])) : catPlan.to;
    const r = renderCategory(b, m);
    if (opts.dry) { out.results.push({ item: m.label, to, ok: true, skipped: "dry run" }); continue; }
    const s = await resend({ from: FROM_INTERNAL, to, subject: r.subject, html: r.html, filename: r.filename, pdf: r.pdf.base64() });
    out.results.push({ item: m.label, to, ...s });
    if (s.ok) await markSent(b.win.key, item, to.join(","));
    await pause(700);
  }
  return out;
}
