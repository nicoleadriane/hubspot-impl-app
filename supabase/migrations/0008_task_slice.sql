-- =============================================================================
-- 0008_task_slice.sql
--
-- Schema infrastructure for the Task slice (Claude chat per Task). Covers:
--   - messages.content text -> jsonb (Anthropic content blocks array)
--   - messages.synthetic flag (tool_result / tool_use rows server-generated)
--   - messages.metadata for instrumentation (template origin, etc.)
--   - workspaces.context tracking columns + seed template on insert
--   - tasks.description for richer Task scope
--   - audit_log: per-execution log of every tool call (read and write)
--   - workspace_rate_limits: per-workspace write throttling counters
--   - pending_write_approvals: dry-run -> real-execution handshake
--   - claude_usage_metrics: input/output/cache token usage per call
--   - pgvector extension (RAG infra prepared; no tables created yet)
--
-- Order matters: the new tables reference messages(id), so the messages
-- migration must land first.
-- =============================================================================


-- =============================================================================
-- 1. messages: jsonb content + synthetic + metadata
-- =============================================================================

-- Convert each existing text row into a single-block text array so the
-- pre-existing rows replay cleanly through the Anthropic API.
alter table public.messages
  alter column content type jsonb
  using jsonb_build_array(jsonb_build_object('type', 'text', 'text', content));

-- synthetic = true marks rows the server generated (tool_result wrappers,
-- assistant tool_use turns). UI renders these as collapsed tool cards instead
-- of chat bubbles. Default false because every pre-existing row is a real
-- human/assistant turn.
alter table public.messages
  add column synthetic boolean not null default false;

-- metadata captures non-conversation origin info, e.g.
-- { "source": "template", "template_id": "audit-duplicate-contacts" }.
-- Read by analytics; ignored by the chat loop and the API replay.
alter table public.messages
  add column metadata jsonb;

-- Note: the existing messages.attachments column is orphaned after this
-- migration (content blocks now live in content). Kept in place to avoid
-- coupling this migration with cleanup; future migration drops it once
-- confirmed idle in app code.


-- =============================================================================
-- 2. workspaces: context tracking
-- =============================================================================

alter table public.workspaces
  add column context_updated_at timestamptz,
  add column context_updated_by_message_id uuid references public.messages(id) on delete set null;


-- =============================================================================
-- 3. tasks: description column
-- =============================================================================

alter table public.tasks
  add column description text;


-- =============================================================================
-- 4. Seed workspaces.context with PT-BR template on Client insert.
--    Replaces the prior create_workspace_for_client() body. Backfills the
--    same template into existing workspaces with NULL context.
-- =============================================================================

create or replace function public.create_workspace_for_client()
returns trigger
language plpgsql
as $func$
declare
  v_context_template constant text := $tmpl$# Contexto do cliente

## Sobre o cliente
(ainda não registrado)

## Restrições e preferências
(ainda não registrado)

## Decisões tomadas
(ainda não registrado)

## Pendências e itens em aberto
(ainda não registrado)
$tmpl$;
begin
  insert into public.workspaces (client_id, name, created_by, context)
  values (new.id, new.name, new.created_by, v_context_template);
  return new;
end;
$func$;

-- Backfill: existing workspaces created before this migration have NULL
-- context. Seed them with the same template so the Workspace page renders
-- consistently regardless of when the row was inserted.
update public.workspaces
set context = $tmpl$# Contexto do cliente

## Sobre o cliente
(ainda não registrado)

## Restrições e preferências
(ainda não registrado)

## Decisões tomadas
(ainda não registrado)

## Pendências e itens em aberto
(ainda não registrado)
$tmpl$
where context is null;


-- =============================================================================
-- 5. audit_log: every tool execution (read and write, dry-run and real,
--    success and failure). Members of the workspace read; service role writes.
-- =============================================================================

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id text not null,
  tool_name text not null,
  input jsonb not null,
  result jsonb,
  is_error boolean not null default false,
  duration_ms integer,
  executed_at timestamptz not null default now(),
  claude_message_id uuid references public.messages(id) on delete set null
);

create index idx_audit_log_workspace_time
  on public.audit_log (workspace_id, executed_at desc);

create index idx_audit_log_tool_name
  on public.audit_log (workspace_id, tool_name, executed_at desc);

alter table public.audit_log enable row level security;

create policy "audit_log_select_member" on public.audit_log
  for select using (public.is_workspace_member(workspace_id));

-- No INSERT/UPDATE/DELETE policies: service role bypasses RLS,
-- authenticated and anon are denied.


-- =============================================================================
-- 6. workspace_rate_limits: per-workspace write throttling counters.
--    Updated by the tool executor before each write tool attempt.
-- =============================================================================

create table public.workspace_rate_limits (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  writes_this_minute integer not null default 0,
  writes_this_hour integer not null default 0,
  reset_minute_at timestamptz not null default now(),
  reset_hour_at timestamptz not null default now()
);

alter table public.workspace_rate_limits enable row level security;

create policy "rate_limits_select_member" on public.workspace_rate_limits
  for select using (public.is_workspace_member(workspace_id));


-- =============================================================================
-- 7. pending_write_approvals: server-forced dry-run handshake.
--    First write attempt forces dry_run=true and inserts a row here keyed by
--    input_hash. Real execution (dry_run=false) only proceeds when a matching
--    non-expired row exists. TTL 10 minutes.
-- =============================================================================

create table public.pending_write_approvals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  claude_message_id uuid not null references public.messages(id) on delete cascade,
  tool_name text not null,
  input_hash text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '10 minutes')
);

-- Note: lookup index is not partial. A WHERE expires_at > now() predicate
-- would require an IMMUTABLE function (Postgres rejects now() in index
-- predicates). The executor filters expires_at > now() in the SELECT itself.
create index idx_pending_approvals_lookup
  on public.pending_write_approvals (workspace_id, tool_name, input_hash);

create index idx_pending_approvals_cleanup
  on public.pending_write_approvals (expires_at);

alter table public.pending_write_approvals enable row level security;

create policy "pending_approvals_select_member" on public.pending_write_approvals
  for select using (public.is_workspace_member(workspace_id));


-- =============================================================================
-- 8. claude_usage_metrics: per-call token/cache breakdown for cost analysis.
--    Populated after each Anthropic message_stop event from response.usage.
-- =============================================================================

create table public.claude_usage_metrics (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete set null,
  message_id uuid references public.messages(id) on delete set null,
  model text not null,
  input_tokens integer not null,
  output_tokens integer not null,
  cache_creation_input_tokens integer not null default 0,
  cache_read_input_tokens integer not null default 0,
  stop_reason text,
  created_at timestamptz not null default now()
);

create index idx_claude_usage_workspace_time
  on public.claude_usage_metrics (workspace_id, created_at desc);

alter table public.claude_usage_metrics enable row level security;

create policy "usage_metrics_select_member" on public.claude_usage_metrics
  for select using (public.is_workspace_member(workspace_id));


-- =============================================================================
-- 9. pgvector: extension installed now so RAG migration in v1.5+ is additive.
--    No tables created yet — workspace_content_chunks ships when RAG triggers
--    fire (see plan section D10).
-- =============================================================================

create extension if not exists vector;
