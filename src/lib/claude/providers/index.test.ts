import assert from "node:assert/strict";
import test from "node:test";
import {
  getDefaultModel,
  getFastModel,
  isModelValidForProvider,
  isProviderAvailable,
  PROVIDER_AVAILABLE,
  PROVIDER_CAPABILITIES,
  PROVIDER_IDS,
  PROVIDER_LABELS,
  PROVIDER_MODELS,
  resolveModel,
  validateInitiativeProviderModel,
  validateTaskModel,
} from "./registry.ts";
import type { ProviderAdapter, ProviderAssistantMessage, ProviderRequest } from "./types.ts";

test("declares catalog metadata for every provider id", () => {
  for (const providerId of PROVIDER_IDS) {
    assert.ok(PROVIDER_LABELS[providerId], `${providerId} should have label`);
    assert.equal(typeof PROVIDER_AVAILABLE[providerId], "boolean");
    assert.ok(PROVIDER_CAPABILITIES[providerId], `${providerId} should have capabilities`);
    assert.ok(
      PROVIDER_MODELS[providerId].some((model) => model.id === getDefaultModel(providerId)),
      `${providerId} default model should be in catalog`,
    );
    assert.ok(
      PROVIDER_MODELS[providerId].some((model) => model.id === getFastModel(providerId)),
      `${providerId} fast model should be in catalog`,
    );
  }
});

test("keeps Bedrock and Vertex registered but unavailable until adapters exist", () => {
  assert.equal(PROVIDER_IDS.includes("bedrock"), true);
  assert.equal(PROVIDER_IDS.includes("vertex"), true);
  assert.equal(isProviderAvailable("bedrock"), false);
  assert.equal(isProviderAvailable("vertex"), false);
  assert.equal(isModelValidForProvider("bedrock", "bedrock/claude-sonnet"), true);
  assert.equal(isModelValidForProvider("vertex", "vertex/gemini-pro"), true);
});

test("falls back to Anthropic when a persisted initiative references an unavailable provider", () => {
  assert.deepEqual(
    resolveModel({
      initiative: {
        preferred_provider: "bedrock",
        default_model: "bedrock/claude-sonnet",
      },
      task: { preferred_model: null },
    }),
    { provider: "anthropic", model: "claude-sonnet-4-6" },
  );
});

test("server validation rejects unavailable providers even when schema knows them", () => {
  assert.deepEqual(validateInitiativeProviderModel({ provider: "bedrock", model: "" }), {
    ok: false,
    error: "Provider AWS Bedrock ainda não está disponível.",
  });

  assert.deepEqual(
    validateTaskModel({
      lockedProvider: "vertex",
      model: "vertex/gemini-pro",
    }),
    {
      ok: false,
      error: "Provider Vertex AI ainda não está disponível.",
    },
  );
});

test("provider adapter contract exposes the methods the chat loop depends on", async () => {
  const assistantMessage = {
    id: "msg_test",
    type: "message",
    role: "assistant",
    content: [],
    model: "test-model",
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1 },
  } as ProviderAssistantMessage;

  const provider: ProviderAdapter = {
    id: "anthropic",
    capabilities: PROVIDER_CAPABILITIES.anthropic,
    streamChatTurn() {
      return {
        events: {
          async *[Symbol.asyncIterator]() {
            // no stream events needed for this contract test
          },
        },
        finalMessage: async () => assistantMessage,
      };
    },
    createMessage: async () => assistantMessage,
    computeCostMicroUsd: () => 0,
  };

  assert.equal(provider.id, "anthropic");
  assert.deepEqual(provider.capabilities, PROVIDER_CAPABILITIES.anthropic);
  assert.equal(typeof provider.streamChatTurn, "function");
  assert.equal(typeof provider.createMessage, "function");
  assert.equal(typeof provider.computeCostMicroUsd, "function");
  assert.equal((await provider.createMessage({} as ProviderRequest)).id, "msg_test");
});
