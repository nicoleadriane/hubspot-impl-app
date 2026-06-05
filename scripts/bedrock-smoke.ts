// =============================================================================
// bedrock-smoke.ts
//
// Non-streaming smoke test for AWS Bedrock. This exercises the provider adapter
// + SDK runtime path without enabling Bedrock in the product UI.
//
// Usage:
//   npm run bedrock:smoke
//   npm run bedrock:smoke -- --model=bedrock/claude-sonnet
//   npm run bedrock:smoke -- --prompt="Responda apenas: ok"
// =============================================================================

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { BedrockProvider, type BedrockModelAlias } from "../src/lib/claude/providers/bedrock.ts";
import {
  buildBedrockSmokeRequest,
  DEFAULT_BEDROCK_SMOKE_MODEL,
  DEFAULT_BEDROCK_SMOKE_PROMPT,
  extractAssistantText,
  summarizeBedrockSmokeConfig,
} from "../src/lib/claude/providers/bedrock-smoke.ts";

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

function printHelp() {
  console.log(`Usage:
  npm run bedrock:smoke
  npm run bedrock:smoke -- --model=bedrock/claude-sonnet
  npm run bedrock:smoke -- --prompt="Responda apenas: ok"

Required env:
  BEDROCK_AWS_REGION or AWS_REGION or AWS_DEFAULT_REGION
  BEDROCK_CLAUDE_SONNET_MODEL_ID
  BEDROCK_CLAUDE_HAIKU_MODEL_ID
  AWS credentials via env, profile, web identity, or runtime default chain
`);
}

function readModelArg(): BedrockModelAlias {
  const value = readArg("model");
  if (!value) return DEFAULT_BEDROCK_SMOKE_MODEL;
  if (value === "bedrock/claude-sonnet" || value === "bedrock/claude-haiku") {
    return value;
  }
  throw new Error(`Modelo inválido para smoke Bedrock: ${value}`);
}

async function main() {
  if (process.argv.includes("--help")) {
    printHelp();
    return;
  }

  loadEnvFiles();

  const model = readModelArg();
  const prompt = readArg("prompt") ?? DEFAULT_BEDROCK_SMOKE_PROMPT;
  const config = summarizeBedrockSmokeConfig(process.env, model);

  if (!config.ok) {
    console.error("Bedrock smoke test não executado: configuração incompleta.");
    console.error(`Env faltando: ${config.missing.join(", ")}`);
    for (const warning of config.warnings) console.error(`Aviso: ${warning}`);
    process.exit(1);
  }

  console.log("Bedrock smoke test não-streaming");
  console.log(`Region: ${config.region}`);
  console.log(`Credential source: ${config.credentialSource}`);
  console.log(`Model alias: ${config.model}`);
  console.log(`Model ID: ${config.modelId}`);
  for (const warning of config.warnings) console.log(`Aviso: ${warning}`);

  const startedAt = Date.now();
  const provider = new BedrockProvider({ env: process.env });
  const message = await provider.createMessage(buildBedrockSmokeRequest({ model, prompt }));
  const text = extractAssistantText(message);
  const elapsedMs = Date.now() - startedAt;

  if (!text) {
    console.error("Falhou: Bedrock respondeu sem bloco de texto.");
    console.error(`Stop reason: ${message.stop_reason ?? "desconhecido"}`);
    process.exit(1);
  }

  console.log(`Stop reason: ${message.stop_reason ?? "desconhecido"}`);
  console.log(
    `Usage: input=${message.usage.input_tokens}, output=${message.usage.output_tokens}`,
  );
  console.log(`Elapsed: ${elapsedMs}ms`);
  console.log(`Response: ${text.slice(0, 500)}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
