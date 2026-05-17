# hubspot-impl-app

SaaS workspace for HubSpot implementers. One **Workspace** per **Client**; each task inside a workspace is a focused Claude conversation with persistent context.

## Language

**Client**:
A HubSpot customer account that an implementer is configuring. Has exactly one connected HubSpot portal.
_Avoid_: Account, customer, tenant

**Workspace**:
The container for all implementation work on a Client. Holds tasks, files, generated documents, and audit context. Exactly one per Client.
_Avoid_: Project, board

**Workspace Owner**:
The user who created the Workspace (`workspaces.created_by`). Always implicitly a Workspace Member. Has exclusive rights to update/delete the Workspace and manage its Members.
_Avoid_: Admin, manager

**Workspace Member**:
A user who can read and contribute to a Workspace. The Owner is always a Member, plus anyone listed in `workspace_members`. Defined in code by `is_workspace_member(_workspace_id)`.
_Avoid_: Collaborator, participant

**Task**:
A unit of implementation work inside a Workspace. Backed by one Claude conversation with full history.
_Avoid_: Ticket, item, job

**Task Member**:
A user who is a Workspace Member of the Workspace that owns the Task. Defined in code by `is_task_member(_task_id)`. Used to gate read/write on `messages`.
_Avoid_: Task participant, task viewer

**Message**:
One turn (user / assistant / system) inside a Task's Claude conversation. Immutable after insert.
_Avoid_: Chat entry, conversation item

**Portal**:
The HubSpot-side concept — a HubSpot customer's account on hubspot.com. Lives on HubSpot's servers, not ours. One Portal per Client.
_Avoid_: HubSpot account, instance

**Hub ID**:
HubSpot's identifier for a Portal (called `portalId` in v1 of their API, `hubId` in v3). Stored as `hubspot_connections.hub_id`. The canonical column name in this project is `hub_id`.
_Avoid_: portalId, portal_id

**HubSpot Connection**:
Our local record of the OAuth-authorized link between a Workspace and a Portal — one row in `hubspot_connections`. Owns the access/refresh tokens (encrypted at rest), expiry, scopes, `hub_domain` (human-readable portal identifier), and refresh metadata. One Connection per Workspace.
_Avoid_: Portal connection, OAuth record, integration

**Workspace Context File**:
A file attached to a Workspace (Word, Excel, CSV, MD, TXT, PDF, transcription) that all Tasks in the Workspace can read. Lives in Supabase Storage; metadata in `workspace_context_files`. Curated by any Workspace Member.
_Avoid_: Asset, attachment, document

**Context Catalog**:
The listing of all Workspace Context Files of a Workspace, injected into a Task's Claude conversation as part of the system prompt so the model can decide which to read.
_Avoid_: Knowledge base, file list

## Relationships

- A **Client** has exactly one **Workspace** (enforced by `UNIQUE (client_id)` + `trg_clients_create_workspace`).
- A **Workspace** has at most one **HubSpot Connection** (enforced by `UNIQUE (workspace_id)` on `hubspot_connections`).
- A **HubSpot Connection** binds a **Workspace** to a **Portal** (via `hub_id`).
- A **Workspace** has one **Workspace Owner** and zero-or-more additional **Workspace Members**.
- A **Workspace** has many **Tasks**.
- A **Task** has many **Messages**.
- **Workspace Member** ⊇ **Workspace Owner**: ownership implies membership; the policy helper `is_workspace_member()` returns true for both.
- **Task Member** is derived: `is_task_member(t)` ≡ `is_workspace_member(t.workspace_id)`.

## Authorization predicates (SQL)

These are the only places membership/ownership is computed. App code and RLS policies both go through them; no inline `EXISTS` over `workspaces` / `workspace_members` / `tasks` should be added.

- `current_clerk_user_id()` → the Clerk `sub` claim of the calling user.
- `is_workspace_owner(_workspace_id)` → caller created this Workspace.
- `is_workspace_member(_workspace_id)` → caller is in `workspace_members` OR is the Owner.
- `is_task_member(_task_id)` → caller is a Workspace Member of the Task's Workspace.

## Operational invariants

Rules that are not enforced by types or RLS but **must** hold for the system to be correct. Violating these is a bug, regardless of what the code allows.

- **HubSpot tokens are AES-256-GCM ciphertext at rest.** `hubspot_connections.access_token` and `refresh_token` are written by `src/lib/crypto/token-cipher.ts` only. Never insert plaintext, never read these columns from the dashboard SQL editor expecting them to be readable.
- **Encryption key lives in `HUBSPOT_TOKEN_ENCRYPTION_KEY`** (32 bytes, base64). Rotating this invalidates every existing HubSpot Connection — handle via re-OAuth, not in-place rewrite.
- **`hubspot_connections` is service-role only.** RLS denies all access to `authenticated` and `anon`. App code reaches it via `createSupabaseAdminClient()` in `src/lib/supabase/admin.ts`. Server actions and Server Components must never use the regular server client to query this table.
- **HubSpot OAuth uses the v3 token endpoint** (`https://api.hubapi.com/oauth/v3/token`). The v1 token endpoint is deprecated. The token introspection endpoint (`/oauth/v1/access-tokens/{token}`) is still v1 by design — HubSpot has not migrated it.
- **Workspace creation goes through the trigger.** Insertions into `workspaces` from app code are fallback-only; the canonical path is "insert client → trigger fires → workspace exists".
- **OAuth scopes have two sources of truth** that must stay in sync: `hubspot/implementation-app/src/app/app-hsmeta.json` (used by `hs project upload`) and `src/lib/hubspot/scopes.ts` (sent in the authorize URL). Changing one without the other = silent drift; HubSpot will deny scopes the app didn't register.
- **OAuth state cookie** is HMAC-SHA256 signed (`OAUTH_STATE_SECRET`), TTL 10 minutes, SameSite=Lax, single-use (cleared on callback). Carries `workspaceId` + a CSRF nonce. Verified with `timingSafeEqual` against the nonce returned by HubSpot in `?state=`. **Distinct key from `HUBSPOT_TOKEN_ENCRYPTION_KEY`** — different crypto primitive (HMAC vs AES-GCM), separate rotation lifecycle.
- **OAuth callback error codes** the UI must map (PT-BR): `access_denied`, `invalid_grant`, `state_mismatch`, `forbidden`, `missing_workspace`, `persist_failed`. Unknown codes fall through to a generic message.
- **HubSpot API calls go through `hubspotFetch`** in [src/lib/hubspot/api.ts](src/lib/hubspot/api.ts). It applies proactive token refresh (5-minute buffer before `expires_at`), a single 401 safety-net retry, and normalizes failures into the `ApiError` discriminated union (`not_connected | reconnect_required | not_found | rate_limited | hubspot_error | network_error`). New endpoint functions live in sibling files in `src/lib/hubspot/` and accept a single-object input — that contract lets each be wrapped as a Claude tool with ~6 lines when the task slice lands.
- **Token refresh acquires a per-process lock** keyed by `workspace_id` (`Map<workspaceId, Promise<void>>` in `api.ts`). Concurrent callers wait on one in-flight refresh instead of racing. The lock is per-process; multi-instance deployments would race across processes — see Deferred to prod hardening.
- **Authorization seam** lives in [src/lib/auth/](src/lib/auth/). `requireUser` resolves the Clerk user and reconciles the `users` row; `requireWorkspaceOwner` mirrors `is_workspace_owner` (used for structural actions: OAuth connect, delete workspace, manage members); `requireWorkspaceMember` mirrors `is_workspace_member` (used for collaborative actions: workspace page render, context file CRUD). No inline Clerk+Supabase+compare elsewhere — all gates go through these.
- **Workspace Context Files live in Supabase Storage bucket `workspace-context`.** Path convention is `{workspaceId}/{contextFileId}/{filename}`; the first path segment is what the bucket-level RLS policies read via `storage.foldername(name)[1]::uuid` to call `is_workspace_member`. Metadata lives in `public.workspace_context_files` with parallel RLS. Both layers must move together — never insert into one without the other (`uploadContextFile` enforces this with best-effort orphan cleanup if the metadata write fails).
- **Accepted MIME whitelist** at upload time (enforced in [src/lib/workspace-context/types.ts](src/lib/workspace-context/types.ts)): `text/plain`, `text/markdown`, `text/csv`, `application/json`, `application/pdf`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `application/vnd.ms-excel`. DOCX intentionally absent — conversion to PDF/text is deferred. Per-file cap: **25 MB** (`MAX_FILE_BYTES`). Anthropic Files API ceiling is 500 MB but our budget and parsing assumptions stay well below.
- **Workspace Context module is agnostic of Claude.** `src/lib/workspace-context/` exposes `uploadContextFile`, `listContextFiles`, `readContextFile`, `deleteContextFile` — all returning `ContextResult<T>` with a tagged `ContextError`. The future task slice owns the MIME-based dispatch (text-inline / Anthropic Files API / container_upload + code execution) on top of `readContextFile`'s raw bytes.

## Deferred to prod hardening

Known gaps that are acceptable for the current pre-prod stage but must be addressed before real customer data flows through the system:

- **Distributed refresh lock.** Current lock is per-process (`Map<workspaceId, Promise>` in [api.ts](src/lib/hubspot/api.ts)). Multi-instance Railway scale-out would let two processes refresh the same token simultaneously, with one losing the rotated `refresh_token` race. Fix: Redis or Postgres advisory lock keyed by `workspace_id`. Becomes urgent the moment we add a second instance.
- **Distributed token cache.** Decrypting tokens on every HubSpot API call is acceptable at low volume; at scale, an in-memory or Vercel KV cache keyed by `workspace_id` with TTL aligned to `expires_at` will be needed.
- **Key rotation procedure.** No documented or tooled flow for rotating `HUBSPOT_TOKEN_ENCRYPTION_KEY`. A future migration helper will need to re-encrypt all rows with the new key.
- **Supabase API key migration.** We use the legacy `anon` / `service_role` JWT keys. Supabase deprecated this format and offers `sb_publishable_…` / `sb_secret_…` as replacements; the legacy keys work until end of 2026. Migration requires updating env var values (and possibly names — e.g. `SUPABASE_SERVICE_ROLE_KEY` → `SUPABASE_SECRET_KEY`) plus verifying `createSupabaseAdminClient()` still bypasses RLS with the new format (per docs, the new `sb_secret_…` key authorizes via the same built-in `service_role` Postgres role, so RLS bypass behavior is preserved). Defer until either (a) end-of-2026 deadline approaches, or (b) a security audit demands the newer keys' improved revocation/rotation story.

Resolved:
- ~~Refresh token rotation handler~~ — `refreshHubspotToken` in [src/lib/hubspot/refresh-token.ts](src/lib/hubspot/refresh-token.ts) persists any rotated `refresh_token`. `hubspotFetch` triggers refresh proactively (5-min buffer) and on 401 safety-net retry.
- ~~`invalid_grant` recovery~~ — `refreshHubspotToken` sets `revoked_at` when HubSpot returns the RFC 6749 `invalid_grant` error, which surfaces "Reconnect" on the next status read.

## Example dialogue

> **Dev:** "Can a **Workspace Member** delete a **Task** someone else created?"
> **Domain expert:** "No — only the **Task** creator can delete or update it. Members can read all Tasks and post **Messages** to them, but Task ownership is per-row, not inherited from Workspace Owner."

> **Dev:** "What about the **Workspace Owner** — they manage everything, right?"
> **Domain expert:** "The Owner manages the Workspace itself and its Members. They don't automatically own other people's Tasks inside it. Owner ≠ superuser."

## Flagged ambiguities

- "creator" was used loosely for both **Workspace Owner** and **Task** creator. Resolved: **Workspace Owner** is a named role with policy implications; "Task creator" is just the value of `tasks.created_by` with no separate predicate.
- "member" historically meant only rows in `workspace_members`. Resolved: **Workspace Member** is the union with **Workspace Owner**; if you need to mean "explicitly added, not the owner", say "added member" or query `workspace_members` directly.
- "portal" was used for both the remote HubSpot account and our local record of being connected to it. Resolved: **Portal** is remote-only (HubSpot's side); **HubSpot Connection** is our local row. Don't say "the workspace's portal" — say "the workspace's HubSpot Connection."
