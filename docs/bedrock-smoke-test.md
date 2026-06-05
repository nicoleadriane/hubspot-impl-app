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
BEDROCK_AWS_REGION=us-east-1
BEDROCK_CLAUDE_SONNET_MODEL_ID=
BEDROCK_CLAUDE_HAIKU_MODEL_ID=
```

Credentials may come from AWS env vars, AWS profile, web identity, or the
runtime default credential chain. For local env credentials:

```env
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_SESSION_TOKEN=
```

Never commit real credential values.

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
