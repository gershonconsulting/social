// Cron Worker test: the Cloudflare cron calls the same daily brief / digest endpoints as the GitHub
// workflows, with the same bearer secret; 5xx/network are retried, 401 is not; crons in
// wrangler.toml and SCHEDULE agree; the GitHub workflows still target the same URLs.
// Run: node tests/cron-worker.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import worker, { SCHEDULE, BASE, REPORT_DIGEST, PUBLISH_SWEEP, pathsFor, callEndpoint, runSchedule } from '../cron-worker/worker.mjs'

let passed = 0
const t = async (name, fn) => { await fn(); passed++; console.log('ok -', name) }
const quiet = () => { console.log = () => {}; console.warn = () => {}; console.error = () => {} }
const log = console.log, warn = console.warn, err = console.error
const loud = () => { console.log = log; console.warn = warn; console.error = err }

function mock(steps) {
  const calls = []
  const impl = async (url, init) => {
    calls.push({ url, init })
    const s = steps[Math.min(calls.length - 1, steps.length - 1)]
    if (s === 'network') throw new TypeError('fetch failed')
    return new Response(JSON.stringify({ ok: s < 300 }), { status: s })
  }
  return { calls, impl }
}
const env = { CRON_SECRET: 's3cret', REPORT_DIGEST_KEY: 'r3port' }
const sleep = async () => {}

await t('wrangler.toml crons == SCHEDULE keys', () => {
  const toml = readFileSync(new URL('../cron-worker/wrangler.toml', import.meta.url), 'utf8')
  const crons = JSON.parse(toml.match(/^crons\s*=\s*(\[.*\])/m)[1])
  assert.deepEqual(crons.sort(), Object.keys(SCHEDULE).sort())
})

await t('crons -> same endpoints and times as the GitHub workflows', () => {
  const brief = readFileSync(new URL('../.github/workflows/daily-report.yml', import.meta.url), 'utf8')
  const digest = readFileSync(new URL('../.github/workflows/daily-digest.yml', import.meta.url), 'utf8')
  assert.deepEqual(pathsFor('41 11 * * *'), ['/api/report/daily'])
  assert.deepEqual(pathsFor('43 12 * * *'), ['/api/digest/daily'])
  assert.ok(brief.includes(BASE + '/api/report/daily') && !/^\s*schedule:/m.test(brief) && /^\s*workflow_dispatch:/m.test(brief))
  assert.ok(digest.includes(BASE + '/api/digest/daily') && !/^\s*schedule:/m.test(digest) && /^\s*workflow_dispatch:/m.test(digest))
  assert.deepEqual(pathsFor('0 6 * * *'), [])
})

await t('POST with Bearer CRON_SECRET, one call on 200', async () => {
  const m = mock([200]); quiet()
  const r = await callEndpoint('/api/report/daily', env, { fetchImpl: m.impl, sleep }); loud()
  assert.equal(r.ok, true); assert.equal(m.calls.length, 1)
  assert.equal(m.calls[0].url, 'https://social.gershon.ai/api/report/daily')
  assert.equal(m.calls[0].init.method, 'POST')
  assert.equal(m.calls[0].init.headers.Authorization, 'Bearer s3cret')
})

await t('5xx and network errors retried (endpoint idempotent), then ok', async () => {
  const m = mock([502, 'network', 200]); quiet()
  const r = await callEndpoint('/x', env, { fetchImpl: m.impl, sleep }); loud()
  assert.equal(r.ok, true); assert.equal(r.attempts, 3); assert.equal(m.calls.length, 3)
})

await t('401 not retried', async () => {
  const m = mock([401]); quiet()
  const r = await callEndpoint('/x', env, { fetchImpl: m.impl, sleep }); loud()
  assert.equal(r.ok, false); assert.equal(m.calls.length, 1)
})

await t('gives up after 4 attempts on persistent 500', async () => {
  const m = mock([500]); quiet()
  const r = await callEndpoint('/x', env, { fetchImpl: m.impl, sleep }); loud()
  assert.equal(r.ok, false); assert.equal(m.calls.length, 4)
})

await t('missing secret: nothing called', async () => {
  const m = mock([200]); quiet()
  const r = await callEndpoint('/x', {}, { fetchImpl: m.impl, sleep }); loud()
  assert.equal(r.ok, false); assert.equal(m.calls.length, 0)
})

await t('runSchedule: unknown cron calls nothing; scheduled() uses waitUntil', async () => {
  const m = mock([200]); quiet()
  assert.deepEqual(await runSchedule('5 5 5 5 5', env, { fetchImpl: m.impl, sleep }), [])
  assert.equal(m.calls.length, 0)
  const res = await runSchedule('41 11 * * *', env, { fetchImpl: m.impl, sleep }); loud()
  assert.equal(res.length, 1); assert.equal(m.calls.length, 1)
  let waited = null
  const realFetch = globalThis.fetch
  globalThis.fetch = mock([200]).impl; quiet()
  await worker.scheduled({ cron: '41 11 * * *' }, env, { waitUntil: p => { waited = p } })
  await waited; loud(); globalThis.fetch = realFetch
  assert.ok(waited instanceof Promise)
  const page = await worker.fetch()
  assert.equal(page.status, 200)
})

await t('report digest: Mon-Fri morning + evening, own key, never CRON_SECRET', async () => {
  assert.deepEqual(pathsFor('43 11 * * MON-FRI'), ['https://report.gershoncrm.com/api/digest?mode=morning'])
  assert.deepEqual(pathsFor('47 22 * * MON-FRI'), ['https://report.gershoncrm.com/api/digest?mode=evening'])
  const m = mock([200]); quiet()
  const r = await callEndpoint(REPORT_DIGEST + '?mode=morning', env, { fetchImpl: m.impl, sleep }); loud()
  assert.equal(r.ok, true)
  assert.equal(m.calls[0].url, 'https://report.gershoncrm.com/api/digest?mode=morning')
  assert.equal(m.calls[0].init.headers.Authorization, 'Bearer r3port')
  const m2 = mock([200]); quiet()
  const r2 = await callEndpoint(REPORT_DIGEST + '?mode=evening', { CRON_SECRET: 's3cret' }, { fetchImpl: m2.impl, sleep }); loud()
  assert.equal(r2.ok, false); assert.equal(m2.calls.length, 0)
})

await t('publish sweep: every 15 min on weekdays, same URL and secret as publish-sweep.yml', async () => {
  const cron = '*/15 11-23 * * MON-FRI'
  assert.deepEqual(pathsFor(cron), [PUBLISH_SWEEP])
  const gh = readFileSync(new URL('../.github/workflows/publish-sweep.yml', import.meta.url), 'utf8')
  assert.ok(gh.includes(`"${PUBLISH_SWEEP}"`) && gh.includes('secrets.CF_CRON_SECRET'))
  const m = mock([200]); quiet()
  const [r] = await runSchedule(cron, env, { fetchImpl: m.impl, sleep }); loud()
  assert.equal(r.ok, true); assert.equal(m.calls.length, 1)
  assert.equal(m.calls[0].url, 'https://publish.gershon.ai/api/cron/publish-sweep')
  assert.equal(m.calls[0].init.method, 'POST')
  assert.equal(m.calls[0].init.headers.Authorization, 'Bearer s3cret')
})

console.log(`cron-worker.test: ${passed}/10 passed`)
