import { audit } from "../src/collection-audit.js";
import { appendFile } from "node:fs/promises";

async function get(url) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(12000),
        headers: { Accept: "application/json", "User-Agent": "SQDWZ-Information-Hub-SyncCheck/1.0" }
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      return await response.json();
    } catch (error) {
      if (attempt >= 1) throw new Error(url + " " + error.message);
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
}
const report = await audit(
  (repo, path) => get("https://raw.githubusercontent.com/" + repo + "/main/" + path),
  path => get("https://new.103535.xyz/data/" + path)
);
console.log(JSON.stringify(report, null, 2));
if (process.env.GITHUB_STEP_SUMMARY) {
  const lines = ["### 四栏对账 · " + report.today, "", "| 栏目 | 仓库 | 网站 | 需复核 |", "|---|---|---|---|"];
  for (const row of report.results) {
    const notes = row.warnings.join("、").replace(/[\r\n|]/g, " ");
    lines.push(["", row.channel, row.source, row.site, notes || "—", ""].join("|"));
  }
  lines.push("", "站点差异可能来自缓存。先核对最近一次提交与 15 分钟同步周期，再决定是否需要补查。");
  await appendFile(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
}
if (report.results.some(row => row.error)) process.exitCode = 1;
