import assert from "node:assert/strict";
import test from "node:test";
import { mergeUrbanHistory, urbanReportStatus, urbanSourceState } from "../assets/js/urban-report.js";

test("shared listing URLs do not hide separate notices, lots, or later awards", () => {
  const notice = { id: "a", title: "项目", publish_date: "2026-09-14", source_url: "https://example.org/list" };
  const award = { ...notice, id: "b", publish_date: "2026-09-24", title: "项目成交公告" };
  const lot = { ...notice, id: "c", lot_id: "2" };
  const records = mergeUrbanHistory([notice, award, lot, { ...notice }], [{ ...notice, title: "候选" }, { ...lot, id: "d" }]);
  assert.deepEqual(records, [award, notice, lot]);
});

test("partial scans with unconfirmed counts never imply zero results", () => {
  const result = urbanReportStatus({
    date: "2026-11-23", scan_status: "partial_incomplete_mandatory_sources",
    summary: { new_today: null, active_core: null }, items: []
  }, Date.parse("2026-11-23T12:10:00+08:00"));
  assert.equal(result.newUnknown, true);
  assert.equal(result.activeUnknown, true);
  assert.match(result.note, /部分巡检/);
  assert.equal(urbanSourceState("partial"), "仅部分核查");
  assert.match(urbanSourceState("source_unavailable"), /异常/);
  assert.equal(urbanSourceState("complete"), "已核查");
});

test("the report date changes at Beijing midnight and stale reports are flagged after one day", () => {
  const report = { date: "2026-12-28", summary: { active_core: 0, new_today: 0 } };
  const sameDay = urbanReportStatus(report, Date.parse("2026-12-28T15:59:59Z"));
  assert.equal(sameDay.addedLabel, "今日新增");
  assert.equal(sameDay.activeUnknown, false);
  assert.equal(sameDay.newUnknown, false);
  const yesterday = urbanReportStatus(report, Date.parse("2026-12-28T16:00:00Z"));
  assert.equal(yesterday.addedLabel, "本期新增");
  assert.equal(yesterday.stale, false);
  const older = urbanReportStatus(report, Date.parse("2026-12-29T16:00:00Z"));
  assert.equal(older.stale, true);
  assert.match(older.note, /已过期/);
  assert.equal(urbanReportStatus({}).stale, true);
});
