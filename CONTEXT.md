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
A user who can read and contribute to a Workspace. The Owner is always a Member, plus anyone listed in `workspace_members`. Defined in code by `is_workspace_member(_workspace_id)`. Members are added in two ways: (1) Owner enters an existing user's email — direct insert into `workspace_members`; (2) Owner enters a new email — Clerk invitation is sent, and the webhook `/api/clerk-webhooks` creates the `workspace_members` row when the invitee accepts. See **Workspace Invitation**.
_Avoid_: Collaborator, participant

**Workspace Invitation**:
A pending invite for a new email to join a Workspace as a Member. One row in `workspace_invitations` per active invite, paired 1:1 with a Clerk-side invitation via `clerk_invitation_id`. Lifecycle: created when the Owner invites an unknown email (Clerk sends the email; local row tracks state); accepted when the invitee signs up via the Clerk link (`/api/clerk-webhooks` reconciles by upserting `users`, inserting `workspace_members`, and stamping `accepted_at` + `accepted_user_id`); or revoked when the Owner clicks "revogar" (calls Clerk + sets `revoked_at`). Only one active invitation per `(workspace_id, email)` at a time — enforced by a partial unique index. Re-inviting after revoke/accept inserts a fresh row.
_Avoid_: Pending member, invite request

**Initiative**:
A unit of work inside a Workspace grouping one or more Tasks toward a shared outcome. Sized-neutral: an Initiative may be a one-off operational request (a single Task that gets done in an afternoon) or a multi-week implementation with discovery, impact analysis, and rollout. Sits between Workspace and Task in the hierarchy: a Workspace has many Initiatives; an Initiative has one-or-more Tasks. UI label in pt-BR is "Iniciativa". Holds a simple `status` of `open` / `done` / `archived` — **no explicit phase column**: the "current phase" of a long Initiative (discovery / impact / planning) is **derived** from which Initiative File categories are populated, not stored. Also owns the **Model Preference** at the provider tier: `preferred_provider` locks which Chat Provider every Task under this Initiative uses, and `default_model` is the model new Tasks inherit when they pick "Herdar da iniciativa".
_Avoid_: Project, Frente, Demanda, Engagement, Workstream

**Initiative Status**:
Simple lifecycle marker on an Initiative: `open` (active work), `done` (delivered, kept visible in Context Catalog for institutional memory), `archived` (closed chapter, still in Context Catalog). Default on create: `open`. Distinct from "phase" — phase is derived from file presence, status is an explicit user-set flag.
_Avoid_: Initiative state, lifecycle stage

**Initiative Owner**:
The user who created the Initiative (`initiatives.created_by`). Conceptually the person accountable for the Initiative's delivery; Tasks inside automatically inherit the Initiative's owner. Granular per-Initiative/per-Task ownership is **deferred to v1.5+** — in v1 the column exists and is populated, but no policy or UI surfaces it. Today, ownership semantics live at the Workspace level (Workspace Owner manages members; Workspace Members can create/edit anything inside).
_Avoid_: Initiative lead, accountable user

**Task**:
A unit of implementation work inside an Initiative. Backed by one Claude conversation with full history.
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

**Workspace File**:
A file attached somewhere in a Workspace, classified by **category** (`context`, `discovery`, `output`, `test-data`). Categories carry semantics, not just labels:
- `context` — human-provided inputs Claude reads as source-of-truth (transcripts, business-rules, org charts, credentials).
- `discovery` — intermediate artifacts produced during investigation (raw API responses, findings.md, impact-analysis.md). Claude both reads and may write here.
- `output` — final deliverables shared with the Client (implementation-plan.md, migration-checklist.md, de-para tables, walkthroughs). Claude produces these.
- `test-data` — disposable samples used to test ideas. Read like context but never treated as source-of-truth.

**Location is an attribute, not a separate type** (see ADR 0005). A File with `initiative_id IS NULL` lives at the Workspace root (Client-wide, shared across every Initiative); a File with `initiative_id` set lives inside that Initiative. Both share one table (`workspace_files`), one bucket (`workspace-files`), and one module (`src/lib/workspace-files/`). Storage path: `{workspaceId}/{initiativeId or "_root"}/{fileId}/{filename}`. Curated by any Workspace Member (write-once: replace = delete + re-upload). UI label in pt-BR is "Arquivo".
_Avoid_: Asset, attachment, document, Workspace Context File, Initiative File

**Workspace Context File** _(Deprecated — see "Workspace File")_:
A file attached at the Workspace level (Word, Excel, CSV, MD, TXT, PDF, transcription) — Client-wide info shared across all Initiatives: existing-business-rules, org chart, account credentials. Lives in Supabase Storage; metadata in `workspace_context_files`. Curated by any Workspace Member. Superseded by **Workspace File** with `initiative_id IS NULL`; ADR 0005 unifies the two file concepts.
_Avoid_: Asset, attachment, document

**Initiative File** _(Deprecated — see "Workspace File")_:
A file attached to a specific Initiative, classified by **category** (`context`, `discovery`, `output`, `test-data`). Storage path: `{workspaceId}/{initiativeId}/{fileId}/{filename}`. Metadata in `initiative_files`. Superseded by **Workspace File** with `initiative_id` set; ADR 0005 unifies the two file concepts. The four-category semantic survives unchanged.
_Avoid_: Initiative attachment, task file

**Context Catalog**:
The listing of files visible to a Task's Claude conversation, injected into the system prompt so the model can decide which to read. Scope is **Workspace-wide**: every Workspace File in the Workspace (both `initiative_id IS NULL` Files at the Workspace root and Files of every Initiative), regardless of which Initiative owns the Task. Each entry carries uniform shape: `{file_id, name, mime_type, size_bytes, category, initiative: {name, status} | null}` — `initiative` is null for Workspace-level Files; for Initiative-level Files it carries name + status so Claude can weight recency. This Workspace-wide scope is intentional: the implementer's institutional memory across Initiatives (e.g. "we did this migration last year, the mapping is in that Initiative's output") must be passively available to Claude without explicit re-injection. See ADR 0002 (scope decision) and ADR 0005 (uniform entry shape).
_Avoid_: Knowledge base, file list

**Client Context**:
The per-Client durable memory Claude curates: the `workspaces.context` markdown column. Read-only for users in v1 (edits flow through the `update_client_context` tool). Cap 45 KB. Always injected into the system prompt.
_Avoid_: Notes, summary, client profile

**Workspace Bundle**:
The per-request, auth-gated, partial view of a Workspace returned by `loadWorkspaceBundle` in `src/lib/workspace/load-workspace-bundle.ts`: `{ workspace, client, hubspot, files }`. Goes through `requireWorkspaceMember` and adds three enrichment reads in parallel. `files` carries every Workspace File in the Workspace (Workspace-level + every Initiative-level File) with the Initiative join — per ADR 0005, the Catalog assembly in the chat route uses this single source instead of two queries. Workspace-page renderers filter `f.initiative === null` when they only want Workspace-level Files. Partial-by-design: a missing Client (rare), a missing or revoked HubSpot Connection (normal), or an empty Catalog (normal) are not errors.
_Avoid_: Workspace context, workspace state, workspace view, workspace snapshot

**Active HubSpot Connection**:
The "useful-for-API-calls" projection of a `hubspot_connections` row exposed by the Workspace Bundle: `{ hub_id, hub_domain }`. Null when the Connection is missing OR revoked — the bundle collapses the two states so chat/template callers don't need to re-check `revoked_at`. UI callers that need to distinguish disconnected vs revoked (for the Connect/Reconnect button) still use `getHubspotConnectionStatus`.
_Avoid_: HubSpot context, connection record

**Synthetic Message**:
A `messages` row with `role=user` and `synthetic=true` whose `content` is a `tool_result` block array generated by the server, not the human. Renders as a tool card merged into the prior assistant turn, never a standalone user bubble.
_Avoid_: Tool response, system message, fake message

**Pending Write Approval**:
A short-lived row in `pending_write_approvals` linking a Claude dry-run preview to its eventual real execution. Matched by `(workspace_id, tool_name, input_hash)` where `input_hash` is SHA-256 over canonical JSON of the tool input minus `dry_run`. TTL 10 minutes. Approval is just a normal user chat message ("Aprovado, prossiga.") — no separate endpoint exists.
_Avoid_: Confirmation, intent, request

**Audit Log Row**:
A row in `audit_log` recording one tool execution — local or hosted, read or write, dry-run or real. The source of truth for "what did Claude do for this workspace and when". Cross-references the originating assistant message via `claude_message_id`.
_Avoid_: Trace, event, log entry

**Prompt Cache Marker (M1–M4)**:
A `cache_control: { type: "ephemeral" }` annotation applied at a specific position in the Claude request. M1 = persona+ref (after layer 1.5), M2 = tools (last tool def), M3 = workspace+task (last system block), M4 = penultimate message (set dynamically when `messages.length >= 2`). All 5-min in v1; M1/M2 candidate for promotion to 1h once hit-rate data accumulates. Applied internally by the `AnthropicProvider`; non-Anthropic providers ignore the concept.
_Avoid_: Cache breakpoint, ephemeral marker

**Provider Adapter / Chat Provider**:
The provider boundary (`src/lib/claude/providers/`) every model API call routes through. `ProviderAdapter` is the internal contract ([ADR 0007](docs/adr/0007-provider-adapter-contract.md)); `ChatProvider` remains a backwards-compatible alias while terminology migrates. The contract defines `streamChatTurn`, `createMessage`, `computeCostMicroUsd`, and a `capabilities` flag set. Each implementation (`AnthropicProvider` in v1; future Vertex/Ollama adapters; Bedrock runtime adapter in `bedrock.ts`) translates between the app request (`SystemPromptBlock[]` + app wire message blocks + tool defs) and the provider's native protocol, then translates responses back into the app's current Anthropic-compatible wire format so the SSE route and UI stay provider-agnostic. Anthropic-specific concerns (cache markers, beta headers, hosted `web_search` injection) live inside `AnthropicProvider`, never leak to callers. Known-but-unavailable providers may live in the catalog/schema with `PROVIDER_AVAILABLE[id] = false`; `getProvider(id)` blocks them until an adapter and credentials exist. `BedrockProvider` now imports `@aws-sdk/client-bedrock-runtime`, creates a `BedrockRuntimeClient` when env config is complete, and still accepts an injected Converse client for tests; it remains unavailable until real credential smoke tests, streaming, and pricing are complete.
_Avoid_: AI provider, model provider, model client

**Model Preference**:
The (Chat Provider, model) pair a Task runs with. Resolved at request time from three layers: `tasks.preferred_model` (per-Task override) → `initiatives.default_model` (Initiative default for child Tasks) → the provider's hardcoded default model from `getDefaultModel()`. Provider is chosen one level higher — at the Initiative — so all Tasks under the same Initiative share a single provider (avoiding the persona-drift hazard the original D-PV4 raised). Model can vary per Task within the locked provider. The resolver `resolveModel({initiative, task})` is the single source of truth and silently drops a Task's `preferred_model` if it doesn't belong to the Initiative's current provider — see ADR 0003 ("Lazy fallback") for rationale.
_Avoid_: AI choice, workspace model, provider setting

## Relationships

- A **Client** has exactly one **Workspace** (enforced by `UNIQUE (client_id)` + `trg_clients_create_workspace`).
- A **Workspace** has at most one **HubSpot Connection** (enforced by `UNIQUE (workspace_id)` on `hubspot_connections`).
- A **HubSpot Connection** binds a **Workspace** to a **Portal** (via `hub_id`).
- A **Workspace** has one **Workspace Owner** and zero-or-more additional **Workspace Members**.
- A **Workspace** has many **Initiatives**. A Workspace may start with zero Initiatives — there is **no default Initiative** auto-created on Workspace creation. The empty state is intentional and routes the user to create their first Initiative.
- An **Initiative** has one-or-more **Tasks**, ordered by `created_at` ascending. A **Task cannot exist without an Initiative** (`tasks.initiative_id NOT NULL`). Even small operational work — a single client meeting, a one-off request — lives inside an Initiative.
- A **Task** has many **Messages**.
- A **Workspace** has many **Workspace Files**. Each File's location is determined by `initiative_id`: `NULL` means the File lives at the Workspace root (Client-wide); a set value means the File belongs to that Initiative.
- The **Context Catalog** of any Task spans every Workspace File in the Workspace, regardless of which Initiative owns the Task.
- Every Initiative has an **Initiative Owner** (its creator); per-Initiative policy semantics are deferred to v1.5+.
- **Workspace Member** ⊇ **Workspace Owner**: ownership implies membership; the policy helper `is_workspace_member()` returns true for both.
- **Task Member** is derived: `is_task_member(t)` ≡ `is_workspace_member(t.workspace_id)`.

## Authorization predicates (SQL)

These are the only places membership/ownership is computed. App code and RLS policies both go through them; no inline `EXISTS` over `workspaces` / `workspace_members` / `tasks` / `initiatives` should be added.

- `current_clerk_user_id()` → the Clerk `sub` claim of the calling user.
- `is_workspace_owner(_workspace_id)` → caller created this Workspace.
- `is_workspace_member(_workspace_id)` → caller is in `workspace_members` OR is the Owner.
- `is_initiative_member(_initiative_id)` → caller is a Workspace Member of the Initiative's Workspace.
- `is_task_member(_task_id)` → caller is a Workspace Member of the Task's Workspace.

## Operational invariants

Rules that are not enforced by types or RLS but **must** hold for the system to be correct. Violating these is a bug, regardless of what the code allows.

- **HubSpot tokens are AES-256-GCM ciphertext at rest.** `hubspot_connections.access_token` and `refresh_token` are written by `src/lib/crypto/token-cipher.ts` only. Never insert plaintext, never read these columns from the dashboard SQL editor expecting them to be readable.
- **Encryption key lives in `HUBSPOT_TOKEN_ENCRYPTION_KEY`** (32 bytes, base64). Rotating this invalidates every existing HubSpot Connection — handle via re-OAuth, not in-place rewrite.
- **`hubspot_connections` is service-role only.** RLS denies all access to `authenticated` and `anon`. App code reaches it via `createSupabaseAdminClient()` in `src/lib/supabase/admin.ts`. Server actions and Server Components must never use the regular server client to query this table.
- **HubSpot OAuth uses the v3 token endpoint** (`https://api.hubapi.com/oauth/v3/token`). The v1 token endpoint is deprecated. The token introspection endpoint (`/oauth/v1/access-tokens/{token}`) is still v1 by design — HubSpot has not migrated it.
- **Workspace creation goes through the trigger.** Insertions into `workspaces` from app code are fallback-only; the canonical path is "insert client → trigger fires → workspace exists".
- **Member invites reconcile via the Clerk webhook.** When the Owner invites a new email, the server creates a Clerk Invitation (publicMetadata carries `workspace_id` + `invited_by`) and inserts a `workspace_invitations` row tracking `clerk_invitation_id`. Clerk emails the invitee; when they accept and sign up, Clerk fires `user.created` to `/api/clerk-webhooks`. The handler verifies the svix signature with `CLERK_WEBHOOK_SIGNING_SECRET`, upserts the `users` row, looks up matching pending invitations by email (case-insensitive), and for each: inserts `workspace_members(workspace_id, user_id)` + marks `accepted_at` + `accepted_user_id`. A single signup accepts every workspace that invited the same email. Setup runbook: `docs/setup-member-invites.md`.
- **OAuth scopes have two sources of truth that must stay in sync, and editing them is a three-step ritual.**
  1. **Edit both files:** `hubspot/implementation-app/src/app/app-hsmeta.json` (`auth.requiredScopes` + `auth.optionalScopes`) AND `src/lib/hubspot/scopes.ts` (`HUBSPOT_REQUIRED_SCOPES` + `HUBSPOT_OPTIONAL_SCOPES`). Changing one without the other = drift; HubSpot will deny scopes the app didn't register. `scopes.test.ts` fails if the two files disagree. Optional scopes go in the install URL as `optional_scope` and are dropped by HubSpot when the Portal can't grant them (workflows = Pro/Enterprise only). If HubSpot's scope-migration tool rewrites the app config, copy its `app-hsmeta.json` back into the repo before the next upload, or HubSpot blocks deploys.
  2. **Upload + deploy the app from the project dir:** `cd hubspot/implementation-app && hs project upload --account=24158721`. The `--account=24158721` targets the `nicole-adriane-consultoria` developer account explicitly (the CLI default may point elsewhere). For Marketplace-distribution apps the upload auto-deploys — no separate `hs project deploy` needed. Until this runs, the install URL carries scopes the HubSpot-side app config doesn't know about and the OAuth redirect returns **"Authorization failed because there is a mismatch between the scopes in the install URL and the app's configured scopes."**
  3. **Re-grant on every installed Portal:** existing `hubspot_connections.access_token` rows were issued under the prior scope set — HubSpot **does not re-grant scopes silently**. Each user must reconnect via the workspace's "Reconectar HubSpot" button to pick up the new scopes. There is no programmatic shortcut.
- **OAuth state cookie** is HMAC-SHA256 signed (`OAUTH_STATE_SECRET`), TTL 10 minutes, SameSite=Lax, single-use (cleared on callback). Carries `workspaceId` + a CSRF nonce. Verified with `timingSafeEqual` against the nonce returned by HubSpot in `?state=`. **Distinct key from `HUBSPOT_TOKEN_ENCRYPTION_KEY`** — different crypto primitive (HMAC vs AES-GCM), separate rotation lifecycle.
- **OAuth callback error codes** the UI must map (PT-BR): `access_denied`, `invalid_grant`, `state_mismatch`, `forbidden`, `missing_workspace`, `persist_failed`. Unknown codes fall through to a generic message.
- **HubSpot API calls go through `hubspotFetch`** in [src/lib/hubspot/api.ts](src/lib/hubspot/api.ts). It applies proactive token refresh (5-minute buffer before `expires_at`), a single 401 safety-net retry, and normalizes failures into the `ApiError` discriminated union (`not_connected | reconnect_required | not_found | rate_limited | hubspot_error | network_error`). New endpoint functions live in sibling files in `src/lib/hubspot/` and accept a single-object input — that contract lets each be wrapped as a Claude tool with ~6 lines when the task slice lands.
- **Token refresh acquires a per-process lock** keyed by `workspace_id` (`Map<workspaceId, Promise<void>>` in `api.ts`). Concurrent callers wait on one in-flight refresh instead of racing. The lock is per-process; multi-instance deployments would race across processes — see Deferred to prod hardening.
- **Authorization seam** lives in [src/lib/auth/](src/lib/auth/) and mirrors the SQL membership/ownership predicates 1:1 — see [ADR 0004](docs/adr/0004-auth-seam-mirrors-sql-predicates.md) for why this is not consolidated into a generator. `requireUser` resolves the Clerk user and reconciles the `users` row. `requireWorkspaceOwner` mirrors `is_workspace_owner` (structural actions: OAuth connect, delete workspace, manage members; keeps `not_found`/`forbidden` distinct, computes ownership in TS since RLS shows the row to Members too). `requireWorkspaceMember` mirrors `is_workspace_member` (collaborative actions: workspace page render, context file CRUD; RLS-gated, includes a one-shot `reconcilePendingInvitations` retry for the Clerk post-signup redirect race). `requireInitiativeMember` mirrors `is_initiative_member` (Initiative subtree: page render, file CRUD, Task creation; collapses `not_found` into `forbidden` to avoid ID probing). `requireTaskMember` mirrors `is_task_member` (Task-scoped endpoints: `/api/tasks/[taskId]/state` and `/messages`; same collapse + no-retry policy as Initiative). No inline Clerk+Supabase+compare elsewhere — all gates go through these. When a new SQL predicate is added, the matching `require*` helper ships in the same PR.
- **Workspace Files live in Supabase Storage bucket `workspace-files`** (ADR 0005). Path convention is `{workspaceId}/{initiativeId or "_root"}/{fileId}/{filename}`; the first path segment is always `workspace_id` so the bucket-level RLS policies read it via `storage.foldername(name)[1]::uuid` to call `is_workspace_member`. `_root` is the literal placeholder when a File lives at the Workspace level (`initiative_id IS NULL`); RLS never inspects that segment so the literal is purely for dashboard legibility. Metadata lives in `public.workspace_files` with parallel RLS. Both layers must move together — never insert into one without the other (`uploadFile` in `src/lib/workspace-files/` enforces this with best-effort orphan cleanup if the metadata write fails). Category is one of `context`, `discovery`, `output`, `test-data` and is required on every row.
- **Cross-table File-Initiative integrity is app-enforced.** When `workspace_files.initiative_id` is set, its parent Initiative must belong to the same Workspace (`initiatives.workspace_id = workspace_files.workspace_id`). RLS by itself does not catch the cross-Workspace pair where the caller is a member of both, so `uploadFile` checks the Initiative's `workspace_id` before insert. Same shape as the `tasks.workspace_id` denormalization invariant.
- **`tasks.initiative_id NOT NULL`** — Tasks cannot exist outside an Initiative. `tasks.workspace_id` is **denormalized** (kept alongside `initiative_id`) for RLS perf and migration ergonomics; the invariant `tasks.workspace_id = tasks.initiative.workspace_id` is maintained by app code on insert. Cross-table inconsistency here = bug.
- **Context Catalog is computed Workspace-wide.** The system prompt builder queries `workspace_files` for the entire Workspace (one SELECT with LEFT JOIN to `initiatives`), regardless of which Initiative owns the active Task. Every entry carries uniform shape — `initiative` is null for Workspace-level Files, set with `{name, status}` for Initiative-level Files. See ADR 0002 (scope rationale, preserved) + ADR 0005 (uniform entry shape) + the RAG arrival trigger (~500 entries / ~80 KB per Workspace).
- **Accepted MIME whitelist** at upload time (enforced in [src/lib/workspace-files/types.ts](src/lib/workspace-files/types.ts)): `text/plain`, `text/markdown`, `text/csv`, `application/json`, `application/pdf`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `application/vnd.ms-excel`. DOCX intentionally absent — conversion to PDF/text is deferred. Per-file cap: **25 MB** (`MAX_FILE_BYTES`). Anthropic Files API ceiling is 500 MB but our budget and parsing assumptions stay well below.
- **Workspace Files module is agnostic of Claude.** `src/lib/workspace-files/` exposes `uploadFile`, `listFiles`, `readFile`, `deleteFile` — all returning `FileResult<T>` with a tagged `FileError`. The task slice owns the MIME-based dispatch (text-inline / Anthropic Files API) on top of `readFile`'s raw bytes.
- **`messages.content` is jsonb of Anthropic content blocks**, never plain text. Every row is an array of `{type, ...}` blocks (`text`, `tool_use`, `tool_result`, `server_tool_use`, `web_search_tool_result`, `document`). The `synthetic boolean` flag distinguishes server-generated rows (tool_result wrappers) from real user input. UI derives preview text by filtering `type === "text"` and concatenating.
- **Claude tool catalog = 16 local + 1 hosted.** Local tools live in `src/lib/claude/tools/`, one file per tool, aggregated by `buildToolCatalog(ctx)` which closes `workspaceId`/`userId`/`claudeMessageId` so Claude never sees raw identifiers or tokens. Read tools (9): `read_workspace_file`, `search_hubspot_objects`, `get_hubspot_object`, `list_hubspot_properties`, `list_hubspot_owners`, `search_hubspot_lists`, `get_hubspot_list`, `list_hubspot_workflows`, `get_hubspot_workflow`. Write-capable tools (7): `update_client_context`, `create_hubspot_object`, `update_hubspot_object`, `bulk_upsert_hubspot_objects`, `create_hubspot_property`, `bulk_create_hubspot_properties`, `create_workspace_file` — policy decides whether they are direct or approval-gated. Hosted tool `web_search_20250305` is bolted in via the `tools` param of `messages.create`; its `server_tool_use` + `web_search_tool_result` blocks are intercepted in the stream for audit-log parity. JSON Schema is hand-written; migration to Zod is documented and arrival-triggered (>20 tools, drift, or copy-paste pain).
- **Tool risk policy lives in `src/lib/claude/tools/policy.ts`.** This registry is the single source of truth for target (`workspace` / `hubspot` / `external_web`), action type, risk level, approval requirement (`none` / `review` / `simple` / `strong`), HubSpot connection requirement, approval scoping, bulk/destructive flags and whether the tool writes to HubSpot. The executor, approval gate, stale-card detection, stream events, tool cards and audit logging consume this registry. Tests fail if a local tool definition has no policy.
- **HubSpot write tools always pass through a forced dry-run.** The executor asks the policy registry whether a tool routes through the write gate. HubSpot writes and `update_client_context` are gated; `create_workspace_file` is direct. For gated tools, the executor ignores any caller-supplied `dry_run` and simulates the first attempt regardless, inserting a `pending_write_approvals` row keyed by SHA-256 of canonical JSON input (minus the `dry_run` key) and waiting for the user to click the approval button in the tool card. The approval button posts metadata-only to the same chat endpoint; it does not create a visible user message. The second attempt with `dry_run: false` only succeeds if the hash matches a non-expired approval row, which is deleted on use. `audit_log.result` wraps each payload with `tool_policy` for traceability.
- **Write rate limits: 100/min, 500/hour per workspace.** Enforced in `src/lib/claude/tools/rate-limit.ts` against `workspace_rate_limits`. Bulk records count individually. Reads, dry-runs and `web_search` do not consume the budget. Fail-open on transient counter errors (the cap is a safety net, not a hard gate).
- **`workspaces.context` is Claude-curated.** Only `update_client_context` writes to it. Cap 45 KB enforced in the tool. Read-only to users in v1 — manual editing arrives only if pain shows up. Audit trail recoverable via `SELECT input->>'markdown' FROM audit_log WHERE tool_name='update_client_context' AND workspace_id=? ORDER BY executed_at DESC`. The workspace page links the latest update back to the originating Task via `workspaces.context_updated_by_message_id`.
- **System prompt is a 4-block array in `buildSystemPrompt`** (persona+ref, tools-cache anchor, workspace+task, history-cache anchor). Cache markers M1/M2/M3/M4 are applied to those positions by `cache-control.ts`. Bytes are kept stable by delegating all JSON serialization to `@anthropic-ai/sdk` — never hand-build the request body.
- **Default model = `claude-sonnet-4-6`.** Opus 4.7 is reserved for reasoning-heavy moments (dense audit plans, ambiguous migrations) and must be requested explicitly. The Opus tokenizer is ~35% denser than Sonnet's — confirm cost before promoting.
- **Anthropic Console "workspace" ≠ this app's Workspace.** The Console workspace is a cache + billing boundary on Anthropic's side; our Workspace is the per-Client container. Use exactly one Console workspace (or two: prod + dev) — the cache is isolated per Console workspace since Feb 2026, so splitting balloons cache-creation cost.
- **`web_search_20250305` audit goes through stream interception.** The chat loop's `auditServerToolUses` reads `server_tool_use` + `web_search_tool_result` blocks off each `message_stop` and inserts `audit_log` rows with `tool_name='web_search'`. It also emits synthetic `tool_executed` events to the SSE stream so the UI renders the hosted tool with the same card chrome as local tools.
- **Cleanup of expired `pending_write_approvals` runs hourly via pg_cron** (job `cleanup-expired-pending-approvals`, defined in `0009_observability_and_cleanup.sql`). The executor still filters by `expires_at > now()`, so the cron is purely housekeeping — losing it would not break correctness, only let the table grow.
- **Message history is sanitized in four passes before every Anthropic call.** Lives in [src/lib/claude/sanitize-history.ts](src/lib/claude/sanitize-history.ts) — the single function `sanitizeAnthropicHistory(messages)` is the seam every caller must go through (today: `/api/tasks/[taskId]/messages`; future server-side helpers that load + replay history must do the same). The Anthropic API enforces two invariants the persisted `messages` table can drift from: (1) every `tool_use` must be followed by a matching `tool_result`, and (2) messages must alternate between user and assistant. Old approval flows can also leave `tool_result` blocks after normal user text, which violates the immediate pairing invariant. The four passes run in sequence:
  1. **`filterObsoleteAssistantPortalGuidance`** — remove stale assistant text that says portal switching requires opening another task/session. Portal execution is now server-bound to the task's active HubSpot Connection, so old policy text must not anchor new turns.
  2. **`collapseConsecutiveUserMessages`** — concatenate the content blocks of any consecutive user-role turns into a single user message, restoring alternation and bringing delayed synthetic tool results next to their triggering assistant turn.
  3. **`repairOrphanToolUses`** — for any assistant message whose `tool_use` ids aren't all present in the immediately-following user message, prepend synthetic `tool_result` blocks of `is_error: true` so the pair is closed.
  4. **`dropInvalidToolResults`** — keep only `tool_result` blocks whose `tool_use_id` exists in the immediately previous assistant message, dedupe them, and move valid results before normal user text.
  All repairs are pure (input array not mutated) and request-shape only — persisted rows never change, so the UI keeps the original history visible (and the `IncompleteTurnBanner` keeps signalling when an orphan exists), but sending any message just works regardless of how broken the history looks.
- **`TRUNCATE … CASCADE` ignores `ON DELETE` clauses on inbound FKs.** Postgres `TRUNCATE CASCADE` truncates every table that has a FK pointing to the target, regardless of whether that FK declares `ON DELETE SET NULL` / `ON DELETE NO ACTION` / etc. This bit during migration 0011: a `TRUNCATE messages CASCADE` chained into `workspaces` (which has `context_updated_by_message_id REFERENCES messages`) and from there into every Workspace-child table. **In migrations that want to clear specific tables while preserving rows in tables with inbound FKs to them, use `DELETE FROM …` instead of `TRUNCATE … CASCADE`.** When using TRUNCATE, map all inbound FK edges first to know the blast radius.
- **All `messages.content` introspection routes through `src/lib/claude/message-blocks.ts`.** Six typed accessors (`getTextBlocks`, `getToolUses`, `getToolResults`, `getServerToolUses`, `getWebSearchResults`, `getToolResultMap`) plus `previewText`. Inline narrowing of jsonb blocks (e.g., `(b as { type?: string }).type === "tool_use"`) is a violation — add an accessor instead. Permissive parsing: unknown block types are silently dropped so new Anthropic block types don't break existing callsites.
- **Write-tool safety story lives in `src/lib/claude/write-approval-gate.ts`.** The executor only routes — when `tools/policy.ts` says `routesThroughWriteGate: true`, it delegates to `attemptWriteTool` and adapts the mode-tagged `AttemptResult` (`dry_run` / `executed` / `blocked`) back to a tool_result block. The gate owns dry-run forcing, canonical hashing (SHA-256 over key-sorted JSON minus `dry_run`), the `pending_write_approvals` handshake, rate limiting (100/min, 500/hour; bulk records count individually), portal-scoped approvals for HubSpot writes, and the `audit_log` rows for write executions. The chat Server Component reaches the gate via `pairApprovalsWithMessages` to decorate persisted tool_use blocks with their pending-approval state — the hash is never exposed outside the gate.
- **All model API calls route through a `ProviderAdapter`.** `chat.ts` (the multi-turn loop) and helper modules (`generate-task-title`) import `getProvider(id)` from `src/lib/claude/providers/`, never the SDK directly. The wire format between the chat loop and the SSE consumer is Anthropic-compatible content blocks and `RawMessageStreamEvent`s regardless of provider — non-Anthropic providers translate at their own boundary so the UI never branches on provider id. `BedrockProvider` maps text/tool messages to Bedrock Converse and owns the AWS SDK runtime client internally while `PROVIDER_AVAILABLE.bedrock` stays false. `client.ts` still exports the raw `anthropic` SDK client for the narrow set of capability-gated paths that need Anthropic-specific APIs the provider boundary intentionally does not expose (Files API uploads in `tools/read-workspace-file.ts`); reaching into the SDK from any other module is a violation.
- **Model Preference resolution chain.** Provider lives at the Initiative (`initiatives.preferred_provider`, default `'anthropic'`, CHECK enum prepared for `'anthropic' | 'ollama' | 'bedrock' | 'vertex'`). Runtime availability is separate: `PROVIDER_AVAILABLE` gates whether a provider can be selected/executed. Model lives at both levels: `initiatives.default_model` is the default new Tasks inherit; `tasks.preferred_model` is the per-Task override. `resolveModel({initiative, task})` in `src/lib/claude/providers/` is the only resolver — every entrypoint (chat-loop POST, helpers when they become Task-aware) routes through it. Drift between Task's `preferred_model` and Initiative's current available provider is **silently** fallen back: the resolver returns `initiative.default_model` (or the provider default) and the Task row is left untouched. If a persisted Initiative references a known-but-unavailable provider (Bedrock/Vertex before adapters, or a provider temporarily disabled), resolution falls back to Anthropic rather than crashing the chat loop.
- **Form-submit `(provider, model)` validation lives in two functions** in [src/lib/claude/providers/index.ts](src/lib/claude/providers/index.ts): `validateInitiativeProviderModel` (Initiative actions — user picks both fields; `allowLoose: true` toggles whether a model-only patch is accepted as defer-to-resolver) and `validateTaskModel` (Task actions — provider is fixed at the Initiative, only model is validated against it). Every server action that touches a `preferred_provider` / `default_model` / `preferred_model` column routes through one of these — no inline `isProviderId` + `isModelValidForProvider` pair elsewhere. The validators own the PT-BR error messages so wording stays consistent across the 4 callers (`createInitiativeAction`, `updateInitiativeAction`, `createTaskAction`, `updateTaskModelAction`) and reject known providers while `PROVIDER_AVAILABLE[id] === false`. The form/`""`-as-clear sentinel is handled inside the validators: empty string returns `{ ok: true, model: null }` (clear column); absent field returns `{ ok: true }` (no change).

## Deferred to prod hardening

Known gaps that are acceptable for the current pre-prod stage but must be addressed before real customer data flows through the system:

- **Distributed refresh lock.** Current lock is per-process (`Map<workspaceId, Promise>` in [api.ts](src/lib/hubspot/api.ts)). On Vercel ([ADR 0008](docs/adr/0008-hosting-on-vercel.md)) functions scale out automatically, so two instances can refresh the same token simultaneously, with one losing the rotated `refresh_token` race. Fix: Redis or Postgres advisory lock keyed by `workspace_id`. Already relevant in production, since parallel instances are normal on Vercel.
- **Distributed token cache.** Decrypting tokens on every HubSpot API call is acceptable at low volume; at scale, an in-memory or Vercel KV cache keyed by `workspace_id` with TTL aligned to `expires_at` will be needed.
- **Key rotation procedure.** No documented or tooled flow for rotating `HUBSPOT_TOKEN_ENCRYPTION_KEY`. A future migration helper will need to re-encrypt all rows with the new key.
- **Supabase API key migration.** We use the legacy `anon` / `service_role` JWT keys. Supabase deprecated this format and offers `sb_publishable_…` / `sb_secret_…` as replacements; the legacy keys work until end of 2026. Migration requires updating env var values (and possibly names — e.g. `SUPABASE_SERVICE_ROLE_KEY` → `SUPABASE_SECRET_KEY`) plus verifying `createSupabaseAdminClient()` still bypasses RLS with the new format (per docs, the new `sb_secret_…` key authorizes via the same built-in `service_role` Postgres role, so RLS bypass behavior is preserved). Defer until either (a) end-of-2026 deadline approaches, or (b) a security audit demands the newer keys' improved revocation/rotation story.

Resolved:
- ~~Refresh token rotation handler~~ — `refreshHubspotToken` in [src/lib/hubspot/refresh-token.ts](src/lib/hubspot/refresh-token.ts) persists any rotated `refresh_token`. `hubspotFetch` triggers refresh proactively (5-min buffer) and on 401 safety-net retry.
- ~~`invalid_grant` recovery~~ — `refreshHubspotToken` sets `revoked_at` when HubSpot returns the RFC 6749 `invalid_grant` error, which surfaces "Reconnect" on the next status read.

## Roadmap (v1.5+)

Capabilities deliberately deferred past v1. Each entry names its arrival trigger so we know when to start, and a one-paragraph design preview so we don't redesign from scratch when the trigger fires.

- **RAG over Workspace Files.** v1 reads docs end-to-end via the Anthropic Files API + prompt caching, which is fine while clients have ≲dozens of file reads per session. The `pgvector` extension is already installed in `0008_task_slice.sql` so the migration path is purely additive (new table + new tool, no refactor). Arrival triggers (revisit after 8 weeks of production data): typical workspace with >5 files >2 MB AND average per-turn cost consistently >2× the median, OR 2+ clients reporting "Claude forgot part of the doc", OR explicit cross-workspace search demand, OR Files API usage >50% of the 500 GB org cap. Design preview: Voyage AI embeddings (`voyage-3-large`+) isolated in `src/lib/rag/embeddings/voyage.ts`, pgvector vector store, table `workspace_content_chunks(id, workspace_id, file_id, chunk_text, embedding vector(N), chunk_index, metadata jsonb)` with `is_workspace_member` RLS, chunking by headers (markdown) or pages (PDF) with overlap, NEW tool `search_workspace_content({ query, top_k? })`. XLSX/CSV stay on the existing tabular path — they don't chunk well.
- **File-based bulk operations for >500 records.** v1 caps `bulk_upsert_hubspot_objects` at 100 records/call and redirects larger volumes to HubSpot's native Import UI. The principle is "raw content never enters Claude's context"; Claude manipulates references (`file_id`, `job_id`), not bytes. Arrival triggers: real client requests for >500-record imports with rising frequency, or 3+ large migrations in a month, or bulk-related token cost crossing budget threshold. Design preview: new tables `import_jobs` + `generated_files`, a background worker (host to be decided in a new ADR when the trigger fires; Vercel has no always-on process, see [ADR 0008](docs/adr/0008-hosting-on-vercel.md)), new tools `generate_import_csv` / `preview_import_csv` / `execute_bulk_import` / `get_import_status`, completion webhook. Backwards-compatible with everything in v1.
- **Observability deck UI.** v1 ships SQL views (`v_claude_workspace_daily`, `v_audit_write_volume_7d`, `v_audit_write_errors_24h`) in `0009_observability_and_cleanup.sql` that Supabase Studio can query directly. A real deck (`/observability` page or Grafana wiring) waits until 4 weeks of `claude_usage_metrics` data accumulates and a cache-cost decision (M1/M2 → 1h promotion) actually depends on it.

## Example dialogue

> **Dev:** "Can a **Workspace Member** delete a **Task** someone else created?"
> **Domain expert:** "No — only the **Task** creator can delete or update it. Members can read all Tasks and post **Messages** to them, but Task ownership is per-row, not inherited from Workspace Owner."

> **Dev:** "What about the **Workspace Owner** — they manage everything, right?"
> **Domain expert:** "The Owner manages the Workspace itself and its Members. They don't automatically own other people's Tasks inside it. Owner ≠ superuser."

## Flagged ambiguities

- "creator" was used loosely for both **Workspace Owner** and **Task** creator. Resolved: **Workspace Owner** is a named role with policy implications; "Task creator" is just the value of `tasks.created_by` with no separate predicate.
- "member" historically meant only rows in `workspace_members`. Resolved: **Workspace Member** is the union with **Workspace Owner**; if you need to mean "explicitly added, not the owner", say "added member" or query `workspace_members` directly.
- "portal" was used for both the remote HubSpot account and our local record of being connected to it. Resolved: **Portal** is remote-only (HubSpot's side); **HubSpot Connection** is our local row. Don't say "the workspace's portal" — say "the workspace's HubSpot Connection."
