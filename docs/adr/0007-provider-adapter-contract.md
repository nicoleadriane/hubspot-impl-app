# ADR 0007 — Provider adapter contract

**Status:** Accepted — 2026-06-03

## Context

The app is preparing to support Anthropic, AWS Bedrock, and Vertex AI without
letting provider-specific SDK details leak through the chat loop, SSE protocol,
tool execution, usage logging, and UI rendering.

The product also has HubSpot write tools with approval gates. Those gates are
app-level safety rules, not provider-level features. A provider may ask for a
tool call, but the app decides whether the tool can run immediately, must
dry-run, or needs a user approval button.

## Decision

All model calls go through the internal `ProviderAdapter` contract in
`src/lib/claude/providers/types.ts`.

The adapter boundary owns these responsibilities:

- Map the app request into the provider's native SDK/API shape.
- Map provider responses back into the app's current Anthropic-compatible wire
  format.
- Stream assistant text/tool events through the app's existing SSE consumer.
- Return usage metadata in a format the app can price and persist.
- Expose static capability flags so UI, system prompts, and future validators
  can avoid unsupported features.

The current canonical app wire format remains Anthropic-compatible:

```ts
ProviderRequest
ProviderTurn
ProviderAssistantMessage
ProviderStreamEvent
ProviderUsage
```

These names are provider-neutral aliases today, even though they point at
Anthropic SDK types internally. Bedrock and Vertex adapters must translate their
native shapes into this contract until the app deliberately changes its wire
format.

`ChatProvider` remains as a backwards-compatible type alias while the codebase
migrates terminology to `ProviderAdapter`.

## Consequences

- `getProvider(id)` returns a `ProviderAdapter`, not a concrete SDK client.
- Registered-but-unavailable providers (`bedrock`, `vertex`, `ollama`) are
  blocked in the factory until their adapters and deployment credentials exist.
- The chat loop does not import AWS, Google, or Anthropic SDK classes directly.
- Provider-specific features, such as Anthropic cache markers and hosted
  `web_search`, stay inside the concrete adapter.
- HubSpot tool approval remains outside the provider contract.

## Next slices

1. Implement the Bedrock adapter behind this contract while keeping
   `PROVIDER_AVAILABLE.bedrock = false`. Done in the 2026-06-04 skeleton:
   `BedrockProvider` maps app requests/responses through an injected Converse
   client.
2. Add the AWS SDK runtime client and env/config validation for Bedrock
   credentials and region. Done 2026-06-04: `BedrockProvider` imports
   `@aws-sdk/client-bedrock-runtime` and creates a `BedrockRuntimeClient` when
   config is complete.
3. Add a smoke test path that exercises a non-streaming Bedrock call. Done
   2026-06-04: `npm run bedrock:smoke` calls `BedrockProvider.createMessage`
   outside the UI and documents required env in `docs/bedrock-smoke-test.md`.
4. Confirm real Bedrock credentials and model access. Done 2026-06-04 for local
   runtime: Haiku and Sonnet smoke tests passed via `us.*` inference profiles in
   `us-east-2`; matching env vars were added to Vercel Production.
5. Add a production-only Bedrock health check before exposing the provider in
   the UI. The route must be token-protected, return only non-secret metadata,
   and stay independent from `PROVIDER_AVAILABLE.bedrock`. Done 2026-06-05:
   production Sonnet health passed; Haiku is still blocked by AWS
   Marketplace/subscription access.
6. Add streaming/tool-use smoke coverage and a regional pricing table.
7. Flip Bedrock availability only after production smoke, streaming, tool use,
   and pricing are confirmed.
8. Repeat the same adapter path for Vertex AI.
