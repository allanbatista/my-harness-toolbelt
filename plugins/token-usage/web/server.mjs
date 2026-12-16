import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { aggregate, distinctModels, distinctProviders, FILTER_FIELDS, GROUP_FIELDS } from "../core/aggregate.mjs";
import { ingestCodex } from "../core/ingest-codex.mjs";
import { readRecords } from "../core/store.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(body);
}

export function createHandler({ dir, ingest = true, sessionsDir } = {}) {
  return (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
        const html = fs.readFileSync(path.join(HERE, "index.html"), "utf8");
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(html);
        return;
      }
      if (req.method === "GET" && url.pathname === "/api/usage") {
        if (ingest) ingestCodex({ sessionsDir });
        const groupBy = (url.searchParams.get("groupBy") ?? "date")
          .split(",")
          .map((value) => value.trim())
          .filter((value) => GROUP_FIELDS.includes(value));
        const filters = {};
        for (const field of FILTER_FIELDS) {
          const value = url.searchParams.get(field);
          if (value) filters[field] = value;
        }
        for (const bound of ["from", "to"]) {
          const value = url.searchParams.get(bound);
          if (value) filters[bound] = value;
        }
        const records = readRecords(dir ? { dir } : undefined);
        const result = aggregate(records, { groupBy, filters });
        sendJson(res, 200, {
          ...result,
          filters,
          facets: { provider: distinctProviders(records), model: distinctModels(records) },
          fields: { group: GROUP_FIELDS, filters: FILTER_FIELDS },
        });
        return;
      }
      sendJson(res, 404, { error: "not found" });
    } catch (error) {
      console.error("[token-usage] request failed:", error);
      sendJson(res, 500, { error: error.message });
    }
  };
}

export function startServer({ port = 4317, host = "127.0.0.1", ...options } = {}) {
  const server = http.createServer(createHandler(options));
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      const address = server.address();
      resolve({ server, url: `http://${host}:${address.port}/` });
    });
  });
}
