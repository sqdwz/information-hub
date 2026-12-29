import { isDeepStrictEqual } from "node:util";
import { targets } from "./collection.js";

const datePart = date => date.toISOString().slice(0, 10);
const check = (ok, reason) => { if (!ok) throw new Error(reason); };
const equal = (left, right, label) => check(isDeepStrictEqual(left, right), label + " 内容不一致");

export function expectedBrief(day) {
  const d = new Date(day + "T00:00:00Z");
  if (d.getUTCDay() !== 5) return { type: "daily", path: "data/daily/" + day + ".json" };
  // The ISO week belongs to the year of its Thursday, including on January 1.
  d.setUTCDate(d.getUTCDate() - 1);
  const year = d.getUTCFullYear();
  const week = Math.ceil(((d.getTime() - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7);
  return { type: "weekly", path: "data/weekly/" + year + "-W" + String(week).padStart(2, "0") + ".json" };
}

async function inspect(channel, today, read, site) {
  const source = path => read(targets[channel], path);
  const warnings = [];
  const pairs = [];
  let detail;
  if (channel === "policy") {
    const index = await source("data/index.json");
    check(Array.isArray(index.items) && index.items.length, "政策索引缺失");
    const ids = new Set();
    for (const item of index.items) {
      check(/^[a-zA-Z0-9_-]+$/.test(item.id) && !ids.has(item.id) &&
        item.record_path === "data/records/" + item.id + ".json", "政策路径或 ID 错误");
      ids.add(item.id);
      if (item.status === "review" && item.effective_at && item.effective_at <= today) {
        warnings.push("待复核 " + item.id);
      }
    }
    pairs.push(["policy/index.json", index], ["policy/categories.json", await source("data/categories.json")]);
    // Check all new/modified records and one existing detail when there are no changes.
    const changed = index.items.filter(x => x.verified_at === today);
    for (const item of changed.length ? changed : index.items.slice(-1)) {
      const doc = await source(item.record_path);
      check(doc.id === item.id && doc.title === item.title && doc.status === item.status && doc.source_url === item.source_url,
        "政策详情与索引不一致");
      pairs.push(["policy/document?path=" + item.record_path, doc]);
    }
    detail = ids.size + " 条政策，未变更时允许保留旧日期";
  } else {
    const latest = await source("data/latest.json");
    check(latest.date === today, "缺少当期数据，最近日期 " + latest.date);
    detail = latest.date;
    if (channel === "airspace") {
      const history = await source("data/history/" + today + ".json");
      equal(history, latest, "空域历史与日报");
      equal(latest.notices, (await source("data/current.json")).notices, "当前公告");
      equal(latest.typhoon, await source("data/typhoon.json"), "天气");
      if (latest.typhoon.stale) warnings.push("天气仍待核验");
      const covered = new Set((latest.sources || []).filter(s => s.region && s.official_full_verification).map(s => s.region));
      if (covered.size < 19) warnings.push("市县官方来源覆盖不完整");
      pairs.push(["airspace.json", latest]);
    } else {
      const index = await source("data/index.json");
      if (channel === "urban") {
        const path = "data/daily/" + today + ".json";
        check(index.latest?.path === path && index.latest.date === today, "城市日报索引错位");
        equal(await source(path), latest, "城市日报归档");
        const archive = await source("data/history/index.json");
        check(Number.isInteger(index.history?.total_records) &&
          index.history.total_records === archive.summary?.total_records, "城市历史总数不符");
        if (latest.scan_status?.includes("partial") || latest.summary?.new_today == null) warnings.push("城市巡检不完整");
        pairs.push(["urban-renewal/latest.json", latest], ["urban-renewal/index.json", index],
          ["urban-renewal/history?path=data/history/index.json", archive]);
      } else {
        const { type, path } = expectedBrief(today);
        check(latest.type === type && index["latest_" + type] === path && index.recent?.[0]?.path === path,
          "简报周期或索引错误");
        equal(await source(path), latest, "简报归档");
        pairs.push(["brief/latest.json", latest], ["brief/index.json", index], ["brief/archive?path=" + path, latest]);
      }
    }
  }
  for (const [path, expected] of pairs) {
    try { equal(await site(path), expected, "站点与仓库"); }
    catch (err) {
      return { channel, source: "ok", site: "unconfirmed", warnings, detail, error: path + " " + err.message };
    }
  }
  return { channel, source: "ok", site: "ok", warnings, detail };
}

export async function audit(read, site, now = new Date()) {
  const today = datePart(new Date(now.getTime() + 8 * 3600000));
  const results = [];
  for (const channel of Object.keys(targets)) {
    try { results.push(await inspect(channel, today, read, site)); }
    catch (err) { results.push({ channel, source: "unconfirmed", site: "unchecked", error: err.message, warnings: [] }); }
  }
  return { today, results };
}
