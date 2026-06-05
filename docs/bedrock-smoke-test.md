# Bedrock non-streaming smoke test

This smoke test validates only the AWS Bedrock runtime path:

- env/config loading
- AWS SDK client construction
- `ConverseCommand`
- request/response mapping back into the app provider contract

It does **not** enable Bedrock in the UI. `PROVIDER_AVAILABLE.bedrock` must stay
`false` until non-streaming smoke, streaming smoke, tool-use smoke, pricing, and
production envs are confirmed.

## Required env

Configure these in `.env.local` for local smoke, and later in Vercel before a
production smoke:

```env
BEDROCK_AWS_REGION=us-east-2
BEDROCK_CLAUDE_SONNET_MODEL_ID=
BEDROCK_CLAUDE_HAIKU_MODEL_ID=
```

For Anthropic models that require cross-region inference profiles, use the
profile ID instead of the base model ID:

```env
BEDROCK_CLAUDE_HAIKU_MODEL_ID=us.anthropic.claude-haiku-4-5-20251001-v1:0
BEDROCK_CLAUDE_SONNET_MODEL_ID=us.anthropic.claude-sonnet-4-5-20250929-v1:0
```

Credentials may come from AWS env vars, AWS profile, web identity, or the
runtime default credential chain. For local env credentials:

```env
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_SESSION_TOKEN=
```

Never commit real credential values.

## IAM policy notes

For the current `us-east-2` setup, the IAM policy must allow invoking the
`us.*` inference profile ARNs in the AWS account and the underlying Anthropic
foundation model ARNs in the routed US regions. Keep the policy scoped to the
specific Haiku/Sonnet model IDs instead of granting broad Bedrock access.

The app has production Vercel env vars configured, but Bedrock remains disabled
in the UI until a production-only health check, streaming smoke, tool-use smoke,
and pricing are complete.

The production health route is protected by a bearer token:

```env
BEDROCK_HEALTH_TOKEN=
```

Do not put this token in the URL. Pass it through the `Authorization: Bearer`
header or use the production smoke script below.

## Run

Default model alias is `bedrock/claude-haiku`:

```bash
npm run bedrock:smoke
```

Use Sonnet:

```bash
npm run bedrock:smoke -- --model=bedrock/claude-sonnet
```

Custom prompt:

```bash
npm run bedrock:smoke -- --prompt="Responda apenas: ok"
```

Success means the app can complete one non-streaming Bedrock call. The next
slice after this is streaming/tool-use smoke, not UI activation.

## Production smoke

After Vercel has `BEDROCK_HEALTH_TOKEN` and the Bedrock runtime envs configured,
and after the health route is deployed, run:

```bash
npm run bedrock:prod-smoke
npm run bedrock:prod-smoke -- --model=haiku
```

The script calls `GET /api/internal/bedrock-health` with an authorization header.
The route returns only non-secret health metadata and remains separate from the
provider availability flag.

The production route defaults to Sonnet because it is the primary high-quality
model. Haiku remains explicitly testable with `model=haiku`.

## Current validation

2026-06-04 local smoke results:

- `bedrock/claude-haiku`: passed with response `ok`
- `bedrock/claude-sonnet`: passed with response `ok`
- Region: `us-east-2`
- Credential source: env

2026-06-05 production smoke results:

- Deployment: `https://hubspot-impl-app.vercel.app`
- `bedrock/claude-sonnet`: passed with HTTP 200 and response `ok`
- `bedrock/claude-haiku`: blocked by AWS Marketplace/subscription access for
  the runtime IAM user
- Bedrock remains disabled in the product UI
