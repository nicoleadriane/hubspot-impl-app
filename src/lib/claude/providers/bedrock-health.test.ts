import assert from "node:assert/strict";
import test from "node:test";
import {
  parseBedrockHealthModel,
  runBedrockHealthCheck,
  sanitizeBedrockHealthError,
  verifyBedrockHealthAuth,
} from "./bedrock-health.ts";

const ENV = {
  AWS_REGION: "us-east-1",
  AWS_ACCESS_KEY_ID: "test-key",
  AWS_SECRET_ACCESS_KEY: "test-secret",
  BEDROCK_CLAUDE_SONNET_MODEL_ID: "anthropic.claude-sonnet-test-v1:0",
  BEDROCK_CLAUDE_HAIKU_MODEL_ID: "anthropic.claude-haiku-test-v1:0",
};

test("verifies Bedrock health bearer token without exposing the configured value", () => {
  assert.deepEqual(
    verifyBedrockHealthAuth({
      authorizationHeader: "Bearer expected",
      env: { BEDROCK_HEALTH_TOKEN: "expected" },
    }),
    { ok: true },
  );
  assert.deepEqual(
    verifyBedrockHealthAuth({
      authorizationHeader: null,
      env: { BEDROCK_HEALTH_TOKEN: "expected" },
    }),
    { ok: false, status: 401, code: "missing_token" },
  );
  assert.deepEqual(
    verifyBedrockHealthAuth({
      authorizationHeader: "Bearer wrong",
      env: { BEDROCK_HEALTH_TOKEN: "expected" },
    }),
    { ok: false, status: 401, code: "invalid_token" },
  );
  assert.deepEqual(
    verifyBedrockHealthAuth({
      authorizationHeader: "Bearer expected",
      env: {},
    }),
    { ok: false, status: 503, code: "not_configured" },
  );
});

test("parses Bedrock health model aliases", () => {
  assert.equal(parseBedrockHealthModel(null), "bedrock/claude-sonnet");
  assert.equal(parseBedrockHealthModel("haiku"), "bedrock/claude-haiku");
  assert.equal(parseBedrockHealthModel("bedrock/claude-haiku"), "bedrock/claude-haiku");
  assert.equal(parseBedrockHealthModel("sonnet"), "bedrock/claude-sonnet");
  assert.equal(parseBedrockHealthModel("bedrock/claude-sonnet"), "bedrock/claude-sonnet");
  assert.equal(parseBedrockHealthModel("opus"), null);
});

test("runs Bedrock health check with an injected provider", async () => {
  const result = await runBedrockHealthCheck({
    env: ENV,
    provider: {
      async createMessage() {
        return {
          id: "msg_1",
          type: "message",
          role: "assistant",
          model: "bedrock/claude-sonnet",
          content: [{ type: "text", text: "ok" }],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 44, output_tokens: 4 },
        };
      },
    },
  });

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.model, "bedrock/claude-sonnet");
  assert.equal(result.modelId, "anthropic.claude-sonnet-test-v1:0");
  assert.equal(result.responsePreview, "ok");
  assert.equal(result.inputTokens, 44);
  assert.equal(result.outputTokens, 4);
});

test("reports incomplete config before invoking Bedrock", async () => {
  const result = await runBedrockHealthCheck({ env: {} });

  assert.deepEqual(result, {
    ok: false,
    provider: "bedrock",
    model: "bedrock/claude-sonnet",
    stage: "config",
    status: 500,
    message: "Configuração Bedrock incompleta.",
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

test("redacts AWS identifiers from health errors", () => {
  const sanitized = sanitizeBedrockHealthError(
    new Error(
      "User arn:aws:iam::123456789012:user/example cannot invoke arn:aws:bedrock:us-east-1::foundation-model/example",
    ),
  );

  assert.equal(sanitized, "User [aws-arn-redacted] cannot invoke [aws-arn-redacted]");
});
