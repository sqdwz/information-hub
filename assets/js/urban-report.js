const dayMs = 86400000;

export function urbanReportStatus(data, now = Date.now()) {
  const date = String(data.date || data.generated_at || "").slice(0, 10);
  // Compare calendar days in China, as in the source repository's freshness check.
  const today = new Date(now + 8 * 3600000).toISOString().slice(0, 10);
  const age = (Date.parse(today) - Date.parse(date)) / dayMs;
  const stale = !(age >= 0 && age <= 1);
  const summary = data.summary || {};
  const partial = Boolean(data.scan_status && data.scan_status !== "province_complete") ||
    summary.jurisdictions_incomplete > 0;
  const activeUnknown = summary.active_core === null || (summary.active_core == null && (partial || !Array.isArray(data.items)));
  const newUnknown = summary.new_today === null || (summary.new_today == null && (partial || !Array.isArray(data.items)));
  return {
    date, stale, partial, activeUnknown, newUnknown,
    addedLabel: date === today ? "今日新增" : "本期新增",
    note: stale ? "日报已过期，当前招标和截止情况待核验。" : partial ? "本期仅完成部分巡检，未核定的项目数以待核验标示。" : ""
  };
}

export function urbanSourceState(status) {
  if (status === "source_error" || status === "source_unavailable") return "本轮读取异常，待复核";
  if (status === "partial" || status === "searched_partial" || status === "in_progress") return "仅部分核查";
  if (status === "not_started") return "尚未核查";
  if (status === "searched_no_new_core") return "已巡检，未发现新增核心记录";
  return status === "complete" || status === "zero_verified" || status === "searched" ? "已核查" : "待复核";
}

export function mergeUrbanHistory(history, extras) {
  // Several authorities link all notices to one listing page. A URL alone cannot identify an event.
  const seen = new Set();
  return [...history, ...extras].filter(item => {
    const keys = [];
    if (item.id) keys.push(`id:${item.id}`);
    if (item.title && item.publish_date) {
      keys.push(JSON.stringify([item.title, item.publish_date, item.project_id, item.lot_id]));
    }
    if (keys.some(key => seen.has(key))) return false;
    keys.forEach(key => seen.add(key));
    return true;
  }).sort((a, b) => String(b.publish_date || "").localeCompare(String(a.publish_date || "")));
}
