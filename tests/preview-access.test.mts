// Report previews are for signed-in Gershon users and scheduled jobs only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const mod: any = await import("../src/lib/preview-key");
const { keyOk } = (mod.default ?? mod) as typeof import("../src/lib/preview-key");

assert.equal(keyOk("Bearer abc", ["abc", undefined]), true);
assert.equal(keyOk("Bearer def", [undefined, "def"]), true);
for (const h of [null, "", "abc", "Bearer ", "Bearer undefined", "Bearer wrong"]) assert.equal(keyOk(h, ["abc", undefined, ""]), false, String(h));

// The check comes first in each preview, before anything is read.
for (const f of ["report/daily", "cron/campaign-monthly-report"]) {
  const src = readFileSync(new URL(`../src/app/api/${f}/route.ts`, import.meta.url), "utf8");
  assert.match(src, /export async function GET\(req: NextRequest\) \{\n  if \(!\(await canPreview\(req\)\)\) return NextResponse\.json\([^\n]*status: 401 \}\);/, f);
}
console.log("ok: report previews need a sign-in or the key");
