// Pure compiler. Collection records are untrusted data. No HTTP requests or publication here.
export const targets = {
  urban: "sqdwz/urban-renewal",
  brief: "sqdwz/industry-brief",
  airspace: "sqdwz/hainan-airspace",
  policy: "sqdwz/policy-library"
};
const channels = Object.keys(targets);
const allowedPaths = {
  urban: /^data\/(?:daily\/\d{4}-\d\d-\d\d|history\/[\w.-]+|queues\/(?:source-retry|official-backfill)|watchlist\/projects)\.json$/,
  brief: /^data\/(?:daily\/\d{4}-\d\d-\d\d|weekly\/\d{4}-W\d\d)\.json$/,
  airspace: /^data\/(?:history\/\d{4}-\d\d-\d\d|archive\/\d{4}|current|typhoon)\.json$/,
  policy: /^data\/records\/[\w-]+\.json$/
};
const kinds = ["procurement", "policy", "restriction", "weather", "industry", "news"];
const scopes = ["hainan", "national", "other"];
const levels = ["official", "authoritative", "lead"];
const dayMs = 86400000;

function requireField(ok, name) {
  if (!ok) throw new Error(name);
}
function str(x, field, max = 300) {
  requireField(typeof x === "string" && x.trim() && x.length <= max && !/[\u0000-\u001f]/.test(x), field);
  return x.trim();
}
function isoDay(value) {
  requireField(typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value, "date");
  return value;
}
function identifier(value) {
  requireField(/^[a-z0-9][a-z0-9_-]{0,111}$/.test(str(value, "id")), "id");
  return value;
}
function normalize(s) {
  return s.normalize("NFKC").toLowerCase().replace(/[\s“”"'《》]/g, "");
}
function sourceLink(value) {
  const url = new URL(str(value, "url", 2048));
  requireField(["http:", "https:"].includes(url.protocol) && !url.username && !url.password, "url");
  for (const k of [...url.searchParams.keys()]) {
    requireField(!/^(?:token|key|api_key|access_token|authorization|signature|x-amz-.+)$/i.test(k), "private parameter");
    if (/^(?:utm_.+|fbclid|gclid)$/i.test(k)) url.searchParams.delete(k);
  }
  if (/^#(?:top|section-\d+)$/i.test(url.hash)) url.hash = "";
  return url.href;
}

function itemFields(row, day) {
  const { id, kind, scope, evidence } = row;
  identifier(id);
  requireField(kinds.includes(kind) && scopes.includes(scope) && levels.includes(evidence), "kind/scope/evidence");
  const published = isoDay(row.published);
  requireField(published <= day, "future publication");
  const title = str(row.title, "title");
  const publisher = str(row.publisher, "publisher", 200);
  const url = sourceLink(row.url);
  const summary = row.summary ? str(row.summary, "summary", 500) : "";
  const event = row.event ? str(row.event, "event", 160) : "";
  return { id, title, published, kind, scope, event, source: { url, publisher, evidence, summary } };
}

// Multi-label suggestions, never authorization to publish. A policy interpretation still
// needs its own government original. Geography and the event type constrain sensitive queues.
export function classify(item) {
  const hn = item.scope === "hainan";
  const policyArea = hn || item.scope === "national";
  const text = [item.title, ...item.sources.map(s => s.summary)].join(" ");
  const renewal = /城市更新|城市体检|城中村|老旧小区|老旧街区|棚改|征收补偿|征拆|安置房|新型城镇化|历史文化保护|完整社区|土地政策|规划用地/;
  const rule = /政策|办法|若干措施|十条措施|实施意见|条例|细则|规划|指导意见|行动方案|新规|清单/;
  const trade = /招标|比选|中选|成交|采购|更正公告|中标|磋商公告|遴选|流标|招募/;
  const flight = /临时禁飞|禁飞区|低慢小|空域管[制控]|净空保护|飞行管制|禁止.{0,8}无人机|无人机.{0,8}(?:管控|禁飞)|禁止.{0,8}空飘物/;
  const tech = /GIS|人工智能|无人机|测绘|遥感|大模型|生成式AI|低空经济|卫星导航|三维地理/i;
  const policy = item.kind === "policy";
  const tender = item.kind === "procurement" || (item.kind === "news" && trade.test(item.title));
  const out = [];
  if (hn && tender) out.push("urban");
  if (policyArea && (policy || (!tender && item.kind !== "weather" && renewal.test(text) && rule.test(text)))) out.push("policy");
  if (hn && (["weather", "restriction"].includes(item.kind) || (!tender && flight.test(text)))) out.push("airspace");
  if (item.kind === "industry" || (!tender && item.kind !== "weather" &&
      (renewal.test(text) || tech.test(text)))) out.push("brief");
  return out;
}

function addItem(row, day, records, aliases, identities) {
  const { id, source, ...fields } = itemFields(row, day);
  // Never use the URL alone. Listing pages may serve distinct tender stages.
  const key = JSON.stringify([fields.kind, fields.scope, fields.published,
    fields.event ? "event:" + normalize(fields.event) : "title:" + normalize(fields.title) + "|" + normalize(source.publisher)]);
  const previous = aliases.get(id);
  const found = identities.get(key);
  if (previous) requireField(previous === found, "id conflicts with another event");
  const current = found || { id, ...fields, first_seen: day, sources: [], outcomes: {} };
  if (!found) {
    records.push(current);
    identities.set(key, current);
  }
  aliases.set(id, current);
  const existing = current.sources.find(s => s.url === source.url);
  if (!existing) current.sources.push(source);
  else if (levels.indexOf(source.evidence) < levels.indexOf(existing.evidence)) {
    Object.assign(existing, source);
  }
}

function settle(row, day, aliases) {
  const item = aliases.get(identifier(row.id));
  const { channel, status } = row;
  requireField(item && item.first_seen <= day && item.channels.includes(channel), "unknown event or incorrect channel");
  requireField(["stored", "skipped", "retry"].includes(status), "status");
  const result = { day, status };
  if (status === "stored") {
    requireField(typeof row.sha === "string" && /^[0-9a-f]{40}$/.test(row.sha) &&
      allowedPaths[channel].test(str(row.path, "path")), "commit or path");
    Object.assign(result, { sha: row.sha, path: row.path });
  } else result.note = str(row.note, "note", 240);
  const last = item.outcomes[channel];
  if (last?.status === "stored" && status !== "stored") return;
  item.outcomes[channel] = result;
}

export function compile(files) {
  const records = [], aliases = new Map(), identities = new Map();
  const issues = [], inputs = [], batches = [];
  function guard(file, field, fn) {
    try { fn(); }
    catch (err) { issues.push({ file, field, reason: err instanceof SyntaxError ? "invalid JSON" : err.message.slice(0,90) }); }
  }
  for (const file of Object.keys(files).sort()) {
    guard(file, "batch", () => {
      const match = /^(\d{4}-\d\d-\d\d)\/(seed|(?:[01]\d|2[0-3])[0-5]\d)\.json$/.exec(file);
      requireField(match, "batch path");
      const day = isoDay(match[1]);
      const data = JSON.parse(files[file]);
      requireField(Array.isArray(data.items) && Array.isArray(data.results), "items/results");
      batches.push({ day, file, data });
      inputs.push(file);
      data.items.forEach((row, i) => guard(file, "items." + i, () =>
        addItem(row, day, records, aliases, identities)));
    });
  }
  const asOf = inputs.at(-1)?.slice(0,10);
  for (const item of records) {
    item.channels = classify(item);
    if (!item.channels.length) issues.push({ id: item.id, reason: "needs classification" });
  }
  for (const {day, file, data} of batches) {
    data.results.forEach((row, i) => guard(file, "results." + i, () => settle(row, day, aliases)));
  }
  const queues = {};
  for (const channel of channels) {
    const pending = [];
    let stored = 0, skipped = 0, expired = 0;
    for (const item of records.filter(r => r.channels.includes(channel))) {
      const outcome = item.outcomes[channel];
      if (outcome?.status === "stored") { stored++; continue; }
      if (outcome?.status === "skipped") { skipped++; continue; }
      if (channel === "brief" && Date.parse(asOf) - Date.parse(item.published) > 7 * dayMs) { expired++; continue; }
      const { outcomes, ...details } = item;
      pending.push({ ...details, ...(outcome ? { retry: outcome.note } : {}) });
    }
    queues[channel] = { channel, repository: targets[channel], as_of: asOf, stored, skipped, expired, pending };
  }
  return { records, queues, issues, inputs };
}
