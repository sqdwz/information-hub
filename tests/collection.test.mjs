import { test } from "node:test";
import assert from "node:assert/strict";
import { compile } from "../src/collection.js";

const sample = { id: "hn-1", title: "海南省城市更新支持措施政策解读",
  url: "https://example.org/news?a=1&utm_source=test", publisher: "测试机构",
  published: "2026-12-28", kind: "news", scope: "hainan", evidence: "lead" };
const batch = (items, results = []) => JSON.stringify({ items, results });
const run = (items, results, more = {}) => compile({ "2026-12-29/0610.json": batch(items, results), ...more });
const stored = { id: sample.id, channel: "brief", status: "stored", sha: "a".repeat(40),
  path: "data/daily/2026-12-29.json" };

test("one discovery supplies both the brief and policy review without auto-publication", () => {
  const { queues, records, issues } = run([sample]);
  assert.deepEqual(issues, []);
  assert.equal(records.length, 1);
  assert.equal(queues.policy.pending[0].id, queues.brief.pending[0].id);
  assert.equal(queues.policy.pending[0].sources[0].evidence, "lead");
  assert.equal(queues.policy.stored, 0);
  assert.equal(queues.urban.pending.length, 0);
  assert.equal(queues.airspace.pending.length, 0);
});

test("a failed policy write leaves its retry open without reopening the brief", () => {
  const fail = { id: sample.id, channel: "policy", status: "retry", note: "source unavailable" };
  const { queues } = run([sample], [stored, fail, { ...fail, channel: "brief" }]);
  assert.equal(queues.brief.stored, 1);
  assert.equal(queues.brief.pending.length, 0);
  assert.equal(queues.policy.pending[0].retry, fail.note);
  const ok = { ...stored, channel: "policy", path: "data/records/hn-1.json" };
  const fixed = run([sample], [stored, fail], { "2026-12-30/1610.json": batch([], [ok]) });
  assert.equal(fixed.queues.policy.pending.length, 0);
  assert.equal(fixed.queues.policy.stored, 1);
});

test("tracking links merge, original query IDs survive, different stages stay distinct", () => {
  const tender = { ...sample, title: "地块 1 招标公告", kind: "procurement" };
  const report = run([tender, { ...tender, id: "alias", url: "https://example.org/news?a=1" },
    { ...tender, id: "correction", title: "地块 1 更正公告" }]);
  assert.equal(report.records.length, 2);
  assert.equal(report.records[0].sources.length, 1);
  assert.equal(report.records[0].sources[0].url, "https://example.org/news?a=1");
  assert.equal(report.queues.urban.pending.length, 2);
});

test("explicit same-event keys join multiple publishers and keep the official evidence", () => {
  const a = { ...sample, event: "HN-1/解读" };
  const b = { ...a, title: "转载标题", publisher: "其他", id: "alternate", url: "https://example.org/b", evidence: "official" };
  const result = run([a,b], [{ ...stored, id: b.id }]);
  assert.equal(result.records.length, 1);
  assert.equal(result.records[0].sources.length, 2);
  assert.equal(result.queues.brief.stored, 1);
});

test("weather and flight restrictions remain distinct from procurement and nonlocal news", () => {
  const row = (id,kind,title,scope="hainan") => ({ ...sample,id,kind,title,scope });
  const { queues } = run([row("flight","restriction","无人机临时管控公告"),
    row("storm","weather","海上热带低压"),row("bid","procurement","机场无人机管控系统采购公告"),
    row("outside","industry","外地无人机临时管控公告","other"),row("ai","industry","模型发布")]);
  assert.deepEqual(queues.airspace.pending.map(x => x.id), ["flight","storm"]);
  assert.deepEqual(queues.urban.pending.map(x => x.id), ["bid"]);
  assert.deepEqual(queues.brief.pending.map(x => x.id), ["flight","outside","ai"]);
});

test("malformed input, a wrong repository path or an ID collision cannot close a valid queue", () => {
  const result = run([sample, { ...sample, url: "javascript:alert(1)" },
    { ...sample, title: "different" }, { ...sample, published: "2026-02-30" }],
    [{ ...stored, path: "data/records/file.json" }], { "2026-12-30/1210.json": "bad" });
  assert.equal(result.issues.length, 5);
  assert.equal(result.queues.brief.pending.length, 1);
  assert.equal(result.queues.policy.pending.length, 1);
});

test("expired weekly material leaves the brief but remains in policy review", () => {
  const report = run([sample], [], { "2027-01-05/0610.json": batch([],[]) });
  assert.equal(report.queues.brief.expired, 1);
  assert.equal(report.queues.policy.pending.length, 1);
});

test("order of input files cannot change first seen or delivery", () => {
  const first = ["2026-12-28/0810.json", batch([sample])];
  const next = ["2026-12-29/1010.json", batch([sample], [stored])];
  const a = compile(Object.fromEntries([first,next]));
  const b = compile(Object.fromEntries([next,first]));
  assert.deepEqual(a,b);
  assert.equal(a.records[0].first_seen, "2026-12-28");
  assert.equal(a.records.length, 1);
});
