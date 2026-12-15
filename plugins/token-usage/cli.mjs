#!/usr/bin/env node
import { ingestCodex } from "./core/ingest-codex.mjs";
import { startServer } from "./web/server.mjs";

function flag(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index !== -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const [command] = process.argv.slice(2);

if (command === "ingest") {
  const result = ingestCodex();
  console.log(`codex: ${result.added} registros novos de ${result.files} arquivos`);
} else if (command === "serve") {
  const { url } = await startServer({
    port: Number(flag("port", 4317)),
    host: flag("host", "127.0.0.1"),
  });
  console.log(`Token usage: ${url}`);
} else {
  console.error("uso: token-usage <ingest|serve> [--port 4317] [--host 127.0.0.1]");
  process.exitCode = 1;
}
