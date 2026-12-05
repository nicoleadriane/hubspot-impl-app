# ADR 0008 — Production hosting on Vercel (not Railway)

**Status:** Accepted — 2026-12-05
**Context:** Documentation audit on 2026-12-05. README, CONTEXT.md, docs and a few code comments still said the app is hosted on Railway. In reality production has been running on Vercel at `https://hubspot-impl-app.vercel.app` (the HubSpot OAuth redirect URI, the Bedrock health-check URL and the HubSpot app manifest all point there).

## Context

The early plan assumed Railway: one long-running Node server, with room for a background worker process later. The project moved to Vercel without an ADR, so the docs kept describing an architecture that is not the one in production.

Vercel runs Next.js route handlers as serverless functions (Node runtime here, see `export const runtime = "nodejs"` in the chat route). That differs from Railway in two ways that matter to this codebase:

1. **No always-on process.** There is no place to run a long-lived background worker inside the app deployment. Each request runs in a function with a maximum duration.
2. **Automatic horizontal scaling.** Vercel can run many function instances in parallel. "Single instance" is not something we control, so any per-process state (in-memory maps, locks) is per-instance, not global.

## Decision

- Production hosting is **Vercel**. Railway is not used.
- Scheduled maintenance runs in the database with **Supabase `pg_cron`** (already in place: hourly cleanup of expired `pending_write_approvals`, migration `0009_observability_and_cleanup.sql`). New periodic jobs prefer `pg_cron` (or Vercel Cron calling a protected route) over an app-side worker.
- **Background worker for file-based bulk imports (>500 records)** is not decided now. When that feature's arrival trigger fires (see CONTEXT.md "Deferred"), we choose the worker host in a new ADR. Candidates: Supabase Edge Functions + queue, Vercel Cron/Queues, or a small separate worker service.

## Consequences

- README, CONTEXT.md, `docs/backlog.md`, `docs/setup-member-invites.md`, `.env.example` and code comments now say Vercel and point here.
- **Distributed HubSpot token refresh lock is more urgent than the docs said.** `src/lib/hubspot/api.ts` uses a per-process `Map` as a refresh lock. On Vercel, parallel instances are normal, so two instances can refresh the same portal token at the same time and one can lose the rotated `refresh_token`. The backlog item's trigger ("before the second Railway instance") has effectively already fired; the fix (Postgres advisory lock keyed by portal/workspace) stays a backlog item, but it should be prioritized. No code change in this ADR.
- Long chat turns must fit the Vercel function maximum duration for the plan in use. Today's chat loop streams within one request; if turns start timing out, that is a signal to revisit (not addressed here).
- Environment variables and secrets live in Vercel project settings (Production / Preview / Development), never in the client bundle.
