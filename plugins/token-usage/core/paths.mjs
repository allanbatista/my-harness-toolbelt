import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function usageDir() {
  return process.env.MHT_TOKEN_USAGE_DIR || path.join(os.homedir(), ".mht", "token_usage");
}

export function eventsDir() {
  return path.join(usageDir(), "events");
}

export function stateDir() {
  return path.join(usageDir(), "state");
}

export function pricingFile() {
  return fileURLToPath(new URL("../pricing.json", import.meta.url));
}

export function dayOf(ts) {
  const date = new Date(ts);
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function dayFile(ts) {
  return path.join(eventsDir(), `${dayOf(ts)}.jsonl`);
}
