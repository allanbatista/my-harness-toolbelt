import fs from "node:fs";
import path from "node:path";
import { dayOf, eventsDir } from "./paths.mjs";
import { buildRecord } from "./record.mjs";

export function appendRecords(records) {
  const byDay = new Map();
  for (const input of records) {
    const record = buildRecord(input);
    const day = dayOf(record.ts);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(`${JSON.stringify(record)}\n`);
  }
  if (byDay.size === 0) return;
  fs.mkdirSync(eventsDir(), { recursive: true });
  for (const [day, lines] of byDay) {
    fs.appendFileSync(path.join(eventsDir(), `${day}.jsonl`), lines.join(""));
  }
}

export function readRecords({ dir = eventsDir() } = {}) {
  if (!fs.existsSync(dir)) return [];
  const files = fs
    .readdirSync(dir)
    .filter((name) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(name))
    .sort();
  const seen = new Map();
  for (const file of files) {
    const content = fs.readFileSync(path.join(dir, file), "utf8");
    for (const line of content.split("\n")) {
      if (!line.trim()) continue;
      let record;
      try {
        record = JSON.parse(line);
      } catch (error) {
        console.warn(`[token-usage] ignoring malformed record in ${file}: ${error.message}`);
        continue;
      }
      if (!record?.id || seen.has(record.id)) continue;
      seen.set(record.id, record);
    }
  }
  return [...seen.values()].sort((a, b) => a.ts.localeCompare(b.ts));
}
