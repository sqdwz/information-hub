import test from "node:test";
import assert from "node:assert/strict";
import { audit, expectedBrief } from "../src/collection-audit.js";

test("Friday publication follows the ISO week year at New Year", () => {
  assert.equal(expectedBrief("2027-01-01").path, "data/weekly/2026-W53.json");
  assert.equal(expectedBrief("2027-01-08").path, "data/weekly/2027-W01.json");
  assert.equal(expectedBrief("2027-01-02").path, "data/daily/2027-01-02.json");
});

const today = "2026-12-29";
const now = new Date("2026-12-28T17:00:00Z");
const path = "data/daily/" + today + ".json";
const air = { date: today, notices: [], typhoon: { stale: true }, sources: [] };
const policy = { id: "law", record_path: "data/records/law.json", title: "A", status: "review",
  effective_at: "2027-01-01", verified_at: "2026-08-01", source_url: "https://example.org" };
const urban = { date: today, scan_status: "partial", summary: {new_today:null} };
const brief = { type: "daily", date: today };
const files = {
  "urban-renewal/latest.json": urban,
  "urban-renewal/index.json": {latest:{path,date:today}, history:{total_records:3}},
  "urban-renewal/history?path=data/history/index.json": {summary:{total_records:3}},
  "brief/latest.json": brief,
  "brief/index.json": {latest_daily:path,recent:[{path}]},
  ["brief/archive?path=" + path]: brief,
  "policy/index.json": {items:[policy]},
  "policy/categories.json": {},
  "policy/document?path=data/records/law.json": policy,
  "airspace.json": air
};
function read(repo, key) {
  if (repo.endsWith("hainan-airspace")) return key === "data/typhoon.json" ? air.typhoon : air;
  if (repo.endsWith("policy-library")) return key === policy.record_path ? policy : files[key.replace("data/", "policy/")];
  if (repo.endsWith("industry-brief")) return key === path ? brief : files[key.replace("data/", "brief/")];
  if (key.endsWith("history/index.json")) return files["urban-renewal/history?path=" + key];
  return key === path ? urban : files[key.replace("data/", "urban-renewal/")];
}
test("unchanged policies stay valid, incomplete sources get explicit warnings", async () => {
  const report = await audit(read, k => files[k], now);
  assert.equal(report.today, today);
  assert.equal(report.results.length, 4);
  assert.ok(report.results.every(r => r.site === "ok" && !r.error));
  assert.deepEqual(report.results.map(r => r.warnings.length), [1,0,2,0]);
});

test("a stale source and a delayed website are separate, remaining repositories still run", async () => {
  const result = await audit((repo,k) => repo.endsWith("urban-renewal") ? { date: "2026-12-27" } : read(repo,k),
    k => k === "brief/index.json" ? {} : files[k], now);
  const [u,b,a,p] = result.results;
  assert.equal(u.source, "unconfirmed");
  assert.equal(u.site, "unchecked");
  assert.equal(b.source, "ok");
  assert.equal(b.site, "unconfirmed");
  assert.equal(a.site, "ok");
  assert.equal(p.site, "ok");
});
