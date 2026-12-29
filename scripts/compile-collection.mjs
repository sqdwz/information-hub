import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "../src/collection.js";

const root = fileURLToPath(new URL("../collection/", import.meta.url));
const input = join(root, "batches");
const files = {};
for (const day of await readdir(input, { withFileTypes: true })) {
  if (!day.isDirectory()) continue;
  for (const entry of await readdir(join(input, day.name), { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
    files[day.name + "/" + entry.name] = await readFile(join(input, day.name, entry.name), "utf8");
  }
}
const { records, queues, issues, inputs } = compile(files);
if (!inputs.length || !records.length) throw new Error("Refusing to replace the pool with an empty input");
const out = join(root, "generated");
await mkdir(join(out, "pool"), { recursive: true });
async function write(path, value) {
  await writeFile(join(out, path), JSON.stringify(value, null, 2) + "\n", "utf8");
}
const totals = {};
for (const [channel, queue] of Object.entries(queues)) {
  const { pending, stored, skipped, expired } = queue;
  totals[channel] = { pending: pending.length, stored, skipped, expired };
  await write(channel + ".json", queue);
}
const days = new Map();
for (const item of records) {
  if (!days.has(item.first_seen)) days.set(item.first_seen, []);
  days.get(item.first_seen).push(item);
}
for (const [day, rows] of days) await write("pool/" + day + ".json", rows);
const status = {
  batches: inputs.length, recent: inputs.slice(-24), events: records.length,
  multi_channel: records.filter(r => r.channels.length > 1).length, totals, issues
};
await write("index.json", status);
console.log(JSON.stringify(status));
