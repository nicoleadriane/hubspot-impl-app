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
