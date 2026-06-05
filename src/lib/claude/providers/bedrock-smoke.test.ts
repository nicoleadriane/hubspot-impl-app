import assert from "node:assert/strict";
import test from "node:test";
import {
  buildBedrockSmokeRequest,
  DEFAULT_BEDROCK_SMOKE_MODEL,
  DEFAULT_BEDROCK_SMOKE_PROMPT,
  extractAssistantText,
  summarizeBedrockSmokeConfig,
} from "./bedrock-smoke.ts";
import type { ProviderAssistantMessage } from "./types.ts";

const ENV = {
  AWS_REGION: "us-east-1",
  AWS_ACCESS_KEY_ID: "test-key",
  AWS_SECRET_ACCESS_KEY: "test-secret",
  BEDROCK_CLAUDE_SONNET_MODEL_ID: "anthropic.claude-sonnet-test-v1:0",
  BEDROCK_CLAUDE_HAIKU_MODEL_ID: "anthropic.claude-haiku-test-v1:0",
};

test("builds a minimal non-streaming Bedrock smoke request", () => {
  assert.deepEqual(buildBedrockSmokeRequest(), {
    model: DEFAULT_BEDROCK_SMOKE_MODEL,
    maxTokens: 64,
    systemBlocks: [
      {
        type: "text",
        text: "Você é um smoke test técnico do AWS Bedrock. Responda de forma mínima para validar conectividade.",
      },
    ],
    messages: [{ role: "user", content: DEFAULT_BEDROCK_SMOKE_PROMPT }],
  });
});

test("summarizes Bedrock smoke config without exposing secrets", () => {
  assert.deepEqual(summarizeBedrockSmokeConfig(ENV), {
    ok: true,
    model: "bedrock/claude-haiku",
    modelId: "anthropic.claude-haiku-test-v1:0",
    region: "us-east-1",
    credentialSource: "env",
    warnings: [],
  });

  assert.deepEqual(summarizeBedrockSmokeConfig({}), {
    ok: false,
    missing: [
      "AWS_REGION",
      "BEDROCK_CLAUDE_SONNET_MODEL_ID",
      "BEDROCK_CLAUDE_HAIKU_MODEL_ID",
    ],
    warnings: [
      "Nenhuma credencial AWS explícita detectada; o runtime dependerá da default credential chain.",
    ],
  });
});

test("extracts only assistant text from provider messages", () => {
  const message = {
    content: [
      { type: "text", text: "ok" },
      {
        type: "tool_use",
        id: "toolu_1",
        name: "noop",
        input: {},
      },
    ],
  } as ProviderAssistantMessage;

  assert.equal(extractAssistantText(message), "ok");
});
