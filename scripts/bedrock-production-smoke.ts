// =============================================================================
// bedrock-production-smoke.ts
//
// Calls the protected production Bedrock health route. This validates Vercel
// runtime envs without enabling Bedrock in the product UI.
//
// Usage:
//   npm run bedrock:prod-smoke
//   npm run bedrock:prod-smoke -- --model=haiku
// =============================================================================

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const DEFAULT_ENDPOINT = "https://hubspot-impl-app.vercel.app/api/internal/bedrock-health";

function loadEnvFiles() {
  for (const name of [".env.local", ".env"]) {
    const envPath = join(process.cwd(), name);
    if (!existsSync(envPath)) continue;

    const content = readFileSync(envPath, "utf-8");
    for (const line of content.split("\n")) {
      const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)=(.*)\s*$/);
      if (!m || process.env[m[1]]) continue;
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}

function readArg(name: string): string | null {
  const prefix = `--${name}=`;
  const match = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : null;
}

async function main() {
  loadEnvFiles();

  const token = process.env.BEDROCK_HEALTH_TOKEN?.trim();
  if (!token) {
    console.error("BEDROCK_HEALTH_TOKEN não configurado localmente.");
    process.exit(1);
  }

  const endpoint = process.env.BEDROCK_HEALTH_URL?.trim() || DEFAULT_ENDPOINT;
  const model = readArg("model") ?? "sonnet";
  const url = new URL(endpoint);
  url.searchParams.set("model", model);

  console.log("Bedrock production smoke");
  console.log(`Endpoint: ${url.origin}${url.pathname}`);
  console.log(`Model: ${model}`);

  const startedAt = Date.now();
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${token}` },
  });
  const elapsedMs = Date.now() - startedAt;
  const body = await response.json().catch(() => null);

  console.log(`Status: ${response.status}`);
  console.log(`Elapsed: ${elapsedMs}ms`);
  console.log(JSON.stringify(body, null, 2));

  if (!response.ok || !body?.ok) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
