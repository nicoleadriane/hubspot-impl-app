-- =============================================================================
-- 0011_initiatives.sql — Introduce the Initiative level between Workspace and Task
--
-- Plan & rationale: docs/adr/0001-initiative-level-between-workspace-and-task.md
-- Context Catalog scope: docs/adr/0002-context-catalog-workspace-wide-scope.md
--
-- Domain shape after this migration:
--   Workspace (1 per Client)
--     └── Initiative (many; status open/done/archived; sized-neutral)
--           ├── Task (many; ordered by created_at; NOT NULL initiative_id)
--           │     └── Message (immutable history)
--           └── Initiative File (many; category context/discovery/output/test-data)
--
-- Pre-prod context: all existing Tasks/Messages are smoke-test data. This
-- migration RESETS them (TRUNCATE CASCADE on messages + tasks) so the new
-- NOT NULL initiative_id can land cleanly without backfill ambiguity.
-- Workspace Context Files are preserved — they're Workspace-level and untouched.
-- =============================================================================


-- =============================================================================
-- 1. Reset Tasks and Messages (pre-prod data only)
--    Cascades through: audit_log.claude_message_id (SET NULL),
--                      pending_write_approvals.claude_message_id (CASCADE),
--                      claude_usage_metrics.task_id / message_id (SET NULL).
-- =============================================================================

truncate table public.messages cascade;
truncate table public.tasks cascade;


-- =============================================================================
-- 2. initiatives table
-- =============================================================================

create table public.initiatives (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  description text,
  status text not null default 'open'
    check (status in ('open', 'done', 'archived')),
  -- Initiative Owner: who created it. Policy implications deferred to v1.5+
  -- (see CONTEXT.md "Initiative Owner"); column populated from day one.
  created_by text not null references public.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_initiatives_updated_at
  before update on public.initiatives
  for each row execute function public.set_updated_at();

create index idx_initiatives_workspace_id on public.initiatives(workspace_id);
create index idx_initiatives_workspace_status
  on public.initiatives(workspace_id, status);


-- =============================================================================
-- 3. is_initiative_member predicate
--    Mirrors the chain: caller is a Workspace Member of the Initiative's Workspace.
-- =============================================================================

create or replace function public.is_initiative_member(_initiative_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.initiatives i
    where i.id = _initiative_id
      and public.is_workspace_member(i.workspace_id)
  );
$$;


-- =============================================================================
-- 4. initiatives RLS
--    Workspace Members can CRUD Initiatives in their Workspaces. Initiative
--    Owner gets no special treatment in v1 (see ADR 0001 / deferred).
-- =============================================================================

alter table public.initiatives enable row level security;

create policy "initiatives_select_member" on public.initiatives
  for select using (public.is_workspace_member(workspace_id));

create policy "initiatives_insert_member" on public.initiatives
  for insert with check (
    public.is_workspace_member(workspace_id)
    and created_by = public.current_clerk_user_id()
  );

create policy "initiatives_update_member" on public.initiatives
  for update using (public.is_workspace_member(workspace_id));

create policy "initiatives_delete_member" on public.initiatives
  for delete using (public.is_workspace_member(workspace_id));


-- =============================================================================
-- 5. tasks: add initiative_id (NOT NULL, FK), keep workspace_id denormalized
--    Existing tasks were truncated in step 1, so NOT NULL applies cleanly.
-- =============================================================================

alter table public.tasks
  add column initiative_id uuid not null
    references public.initiatives(id) on delete cascade;

create index idx_tasks_initiative_id on public.tasks(initiative_id);
create index idx_tasks_initiative_created
  on public.tasks(initiative_id, created_at);


-- =============================================================================
-- 6. initiative_files table
--    Mirrors workspace_context_files plus:
--      - initiative_id FK
--      - category (load-bearing semantics; see CONTEXT.md "Initiative File")
--      - workspace_id denormalized for RLS perf + storage path construction
-- =============================================================================

create table public.initiative_files (
  id uuid primary key default gen_random_uuid(),
  initiative_id uuid not null references public.initiatives(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  category text not null
    check (category in ('context', 'discovery', 'output', 'test-data')),
  name text not null,
  mime_type text not null,
  size_bytes bigint not null,
  storage_path text not null,
  description text,
  uploaded_by text not null references public.users(id),
  uploaded_at timestamptz not null default now(),
  unique (initiative_id, storage_path)
);

create index idx_initiative_files_initiative
  on public.initiative_files(initiative_id);
create index idx_initiative_files_workspace
  on public.initiative_files(workspace_id);
create index idx_initiative_files_workspace_category
  on public.initiative_files(workspace_id, category);


-- =============================================================================
-- 7. initiative_files RLS
--    Same shape as workspace_context_files: Members have CRD (no UPDATE —
--    files are write-once; "replace" = delete + re-upload).
-- =============================================================================

alter table public.initiative_files enable row level security;

create policy "if_select" on public.initiative_files
  for select using (public.is_workspace_member(workspace_id));

create policy "if_insert" on public.initiative_files
  for insert with check (
    public.is_workspace_member(workspace_id)
    and uploaded_by = public.current_clerk_user_id()
  );

create policy "if_delete" on public.initiative_files
  for delete using (public.is_workspace_member(workspace_id));


-- =============================================================================
-- 8. Storage bucket for Initiative File blobs
-- =============================================================================

insert into storage.buckets (id, name, public)
values ('initiative-files', 'initiative-files', false)
on conflict (id) do nothing;


-- =============================================================================
-- 9. Storage RLS on storage.objects for the initiative-files bucket
--    Path convention: {workspaceId}/{initiativeId}/{fileId}/{filename}
--    First path segment is workspace_id, identical pattern to workspace-context.
-- =============================================================================

create policy "if_storage_select" on storage.objects
  for select using (
    bucket_id = 'initiative-files'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );

create policy "if_storage_insert" on storage.objects
  for insert with check (
    bucket_id = 'initiative-files'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );

create policy "if_storage_delete" on storage.objects
  for delete using (
    bucket_id = 'initiative-files'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );


-- =============================================================================
-- End of migration 0011_initiatives.sql
-- =============================================================================
