import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";

const index = "data/history/index.json";
const shard = "data/history/projects-2026.json";
const key = path => `urban-renewal:history:${path}`;
const report = total => JSON.stringify({
  summary: { total_records: total },
  datasets: [{ path: shard, total_records: total }]
});
const oldDate = "2026-08-27T08:08:09.795Z";

function fixture(t, upstream) {
  const cache = new Map();
  const kv = {
    async get(k) { return cache.get(k)?.value ?? null; },
    async getWithMetadata(k) { return cache.get(k) ?? { value: null, metadata: null }; },
    async put(k, value, { metadata }) { cache.set(k, { value, metadata }); }
  };
  const env = { INDUSTRY_BRIEF_DATA: kv, AIRSPACE_DATA: kv };
  const calls = [];
  t.mock.method(globalThis, "fetch", async url => {
    calls.push(url);
    return new Response(url.includes("/data/history/") ? upstream : "{}");
  });
  t.mock.method(console, "log", () => {});
  t.mock.method(console, "error", () => {});
  return {
    cache, calls,
    seed(path, value, syncedAt = oldDate) {
      cache.set(key(path), { value, metadata: { syncedAt, path } });
    },
    read(path) {
      return worker.fetch(new Request("https://example.org/data/urban-renewal/history?path=" + encodeURIComponent(path)), env);
    },
    tick() { return worker.scheduled({ cron: "*/15 * * * *", noRetry() {} }, env, {}); }
  };
}

test("cron refreshes the history manifest under the same key used by the site", async t => {
  const f = fixture(t, report(213));
  f.seed(index, report(86));
  await f.tick();
  const refreshed = f.cache.get(key(index));
  assert.equal(refreshed.value, report(213));
  assert.equal(refreshed.metadata.path, index);
  assert.notEqual(refreshed.metadata.syncedAt, oldDate);
  assert.equal(await (await f.read(index)).text(), report(213));
  await f.tick();
  assert.equal(f.cache.get(key(index)), refreshed, "an unchanged manifest should not be rewritten by cron");
  assert.equal(f.calls.filter(url => url.includes("/data/history/")).length, 2);
});

test("an old manifest is repaired on read even before the next cron", async t => {
  const f = fixture(t, report(213));
  f.seed(index, report(86));
  const response = await f.read(index);
  assert.equal(await response.text(), report(213));
  assert.equal(f.cache.get(key(index)).value, report(213));
});

test("an invalid manifest cannot overwrite the last good copy", async t => {
  const f = fixture(t, '{"datasets":[{"path":"../bad.json"}]}');
  f.seed(index, report(86));
  await f.tick();
  const response = await f.read(index);
  assert.equal(response.headers.get("X-Data-Storage"), "cloudflare-kv-stale");
  assert.equal(response.headers.get("X-Data-Synced-At"), oldDate);
  assert.equal(await response.text(), report(86));
  assert.equal(f.cache.get(key(index)).value, report(86));
});

test("unchanged history files are rechecked once and keep their original sync date", async t => {
  const body = '{"records":[]}';
  const f = fixture(t, body);
  f.seed(shard, body);
  for (let i = 0; i < 2; i++) {
    const response = await f.read(shard);
    assert.equal(response.headers.get("X-Data-Synced-At"), oldDate);
    assert.equal(await response.text(), body);
  }
  assert.equal(f.calls.length, 1);
  assert.equal((await f.read("../index.json")).status, 400);
  assert.equal(f.calls.length, 1);
});

test("same-day history corrections refresh after fifteen minutes", async t => {
  const f = fixture(t, '{"records":[1,2,3]}');
  f.seed(shard, '{"records":[1,2]}', new Date(Date.now() - 16 * 60 * 1000).toISOString());
  assert.deepEqual(await (await f.read(shard)).json(), { records: [1,2,3] });
  assert.equal(f.calls.length, 1);
});

test("brief archive refreshes corrections, caches unchanged checks and retains good data on failure", async t => {
  const path = 'data/daily/2026-12-29.json';
  const cacheKey = 'industry-brief:archive:' + path;
  let stored = { value: '{"items":[1]}', metadata: { syncedAt: oldDate } };
  let calls = 0;
  const env = { INDUSTRY_BRIEF_DATA: {
    async getWithMetadata() { return stored; },
    async put(k, value, { metadata }) { assert.equal(k, cacheKey); stored = { value, metadata }; }
  } };
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async () => { calls++; return new Response('{"items":[1,2]}'); });
  const read = () => worker.fetch(new Request('https://example.org/data/brief/archive?path=' + path), env);
  assert.deepEqual(await (await read()).json(), { items: [1,2] });
  const syncedAt = stored.metadata.syncedAt;
  await read(); assert.equal(calls, 1);
  stored.metadata.checkedAt = oldDate;
  await read(); assert.equal(calls, 2); assert.equal(stored.metadata.syncedAt, syncedAt);
  await read(); assert.equal(calls, 2);
  stored.metadata.checkedAt = oldDate;
  globalThis.fetch.mock.mockImplementation(async () => new Response('Missing', { status: 404 }));
  const stale = await read();
  assert.equal(stale.headers.get('X-Data-Storage'), 'cloudflare-kv-stale');
  assert.deepEqual(await stale.json(), { items: [1,2] });
  stored = { value: null, metadata: null };
  assert.equal((await read()).status, 502);
});

test("invalid upstream JSON on a cold cache gives a JSON error, never the SPA", async t => {
  const f = fixture(t, "<html>unavailable</html>");
  const response = await f.read(index);
  assert.equal(response.status, 502);
  assert.ok((await response.json()).error);
  assert.equal(f.cache.size, 0);
});

test("cron limits parallel requests, retries transient GitHub errors once and isolates a missing file", async t => {
  const f = fixture(t, report(213));
  let active = 0, peak = 0, historyAttempts = 0, missingAttempts = 0, networkAttempts = 0;
  globalThis.fetch.mock.mockImplementation(async url => {
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setTimeout(resolve, 2));
    active--;
    if (url.endsWith(index)) {
      if (++historyAttempts === 1) return new Response("Unavailable", { status: 503 });
      return new Response(report(213));
    }
    if (url.endsWith("/categories.json")) {
      missingAttempts++;
      return new Response("Missing", { status: 404 });
    }
    if (url.includes("hainan-airspace") && ++networkAttempts === 1) throw new TypeError("Network connection lost");
    return new Response("{}");
  });
  await f.tick();
  assert.equal(peak, 2);
  assert.equal(historyAttempts, 2);
  assert.equal(networkAttempts, 2);
  assert.equal(missingAttempts, 1);
  assert.equal(f.cache.get(key(index)).value, report(213));
  assert.ok(f.cache.has("airspace:latest"));
  assert.ok(f.cache.has("showcase:index"));
  assert.deepEqual(console.error.mock.calls.at(-1).arguments[1].failures, [
    { dataset: "policyCategories", error: "Error: GitHub returned HTTP 404" }
  ]);
});
