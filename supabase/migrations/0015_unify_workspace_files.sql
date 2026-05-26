-- =============================================================================
-- 0015_unify_workspace_files.sql
--
-- ADR 0005 — collapses Workspace Context File + Initiative File into one
-- concept (Workspace File) with location as an attribute. Single table,
-- single bucket, single module.
--
-- This migration:
--   1. creates the new bucket `workspace-files` + its storage RLS
--   2. creates the new table `public.workspace_files` + indexes + table RLS
--   3. INSERTs from `workspace_context_files` and `initiative_files`,
--      rewriting `storage_path` to the new bucket's path convention
--      ({ws}/{init or "_root"}/{file}/{name})
--
-- The matching blob copy lives in scripts/migrate-workspace-files-storage.ts
-- and must run BEFORE app code starts reading from `workspace_files`. Between
-- this migration and the storage script completing, `workspace_files.storage_path`
-- points at blobs that don't exist yet in the new bucket. No code paths read
-- those rows in this PR window (the module switchover is the next step).
--
-- Legacy tables stay in place; they are dropped in migration 0016 once
-- the storage script is verified.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. New storage bucket
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('workspace-files', 'workspace-files', false)
on conflict (id) do nothing;


-- -----------------------------------------------------------------------------
-- 2. Storage RLS for the new bucket. Same shape as legacy buckets — the first
--    path segment is `workspace_id` (regardless of whether the file is
--    Workspace-level or Initiative-level), so the same is_workspace_member
--    check covers everything.
-- -----------------------------------------------------------------------------
create policy "wf_storage_select" on storage.objects
  for select using (
    bucket_id = 'workspace-files'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );

create policy "wf_storage_insert" on storage.objects
  for insert with check (
    bucket_id = 'workspace-files'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );

create policy "wf_storage_delete" on storage.objects
  for delete using (
    bucket_id = 'workspace-files'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );


-- -----------------------------------------------------------------------------
-- 3. Metadata table.
--
--    initiative_id is nullable:
--      NULL = Workspace-level File (previously workspace_context_files)
--      set  = Initiative-level File (previously initiative_files)
--
--    category is NOT NULL on every row — legacy Workspace Context Files
--    migrate with category='context' (their semantic was always source-of-truth).
--    Per-Workspace customisation of the category set is deferred (ADR 0005
--    alternative E).
--
--    anthropic_file_id + anthropic_uploaded_at carry over from both legacy
--    tables (migrations 0007 and 0012) so the Files API cache survives.
--
--    Cross-table integrity invariant (app-enforced, not SQL-enforced):
--      if initiative_id is set, initiatives.workspace_id MUST equal
--      workspace_files.workspace_id. Same shape as tasks.workspace_id
--      denormalisation (see CONTEXT.md operational invariants).
-- -----------------------------------------------------------------------------
create table public.workspace_files (
  id uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id)  on delete cascade,
  initiative_id uuid          references public.initiatives(id) on delete cascade,
  category text not null
    check (category in ('context', 'discovery', 'output', 'test-data')),
  name text not null,
  mime_type text not null,
  size_bytes bigint not null,
  storage_path text not null unique,
  description text,
  uploaded_by text not null references public.users(id),
  uploaded_at timestamptz not null default now(),
  anthropic_file_id text,
  anthropic_uploaded_at timestamptz
);

create index idx_workspace_files_workspace
  on public.workspace_files(workspace_id);

create index idx_workspace_files_initiative
  on public.workspace_files(initiative_id)
  where initiative_id is not null;

-- Catalog queries hit (workspace_id, category) frequently — same access pattern
-- as the legacy idx_initiative_files_workspace_category, now consolidated.
create index idx_workspace_files_workspace_category
  on public.workspace_files(workspace_id, category);


-- -----------------------------------------------------------------------------
-- 4. Table RLS. Same shape as the two legacy tables — Members have CRD,
--    no UPDATE (write-once; "replace" = delete + re-upload), and INSERT
--    is constrained to the caller (uploaded_by = current_clerk_user_id()).
-- -----------------------------------------------------------------------------
alter table public.workspace_files enable row level security;

create policy "wf_select" on public.workspace_files
  for select using (public.is_workspace_member(workspace_id));

create policy "wf_insert" on public.workspace_files
  for insert with check (
    public.is_workspace_member(workspace_id)
    and uploaded_by = public.current_clerk_user_id()
  );

create policy "wf_delete" on public.workspace_files
  for delete using (public.is_workspace_member(workspace_id));


-- -----------------------------------------------------------------------------
-- 5. Data migration from workspace_context_files.
--
--    storage_path rewrite: legacy path `{ws}/{fileId}/{name}` becomes
--    `{ws}/_root/{fileId}/{name}`. The regexp captures the first
--    `workspace_id/` prefix and appends `_root/` to it.
--
--    Default category='context' — legacy Workspace Context Files were always
--    treated as source-of-truth inputs (per CONTEXT.md "Workspace Context File"
--    description). Implementer can re-classify individual rows after migration
--    via UPDATE if any are actually discovery/output/test-data.
-- -----------------------------------------------------------------------------
insert into public.workspace_files (
  id, workspace_id, initiative_id, category,
  name, mime_type, size_bytes,
  storage_path, description,
  uploaded_by, uploaded_at,
  anthropic_file_id, anthropic_uploaded_at
)
select
  id,
  workspace_id,
  null,                          -- Workspace-level → no Initiative
  'context',                     -- default per ADR 0005
  name,
  mime_type,
  size_bytes,
  regexp_replace(storage_path, '^([^/]+)/', '\1/_root/'),
  null,                          -- legacy table has no description column
  uploaded_by,
  uploaded_at,
  anthropic_file_id,
  anthropic_uploaded_at
from public.workspace_context_files;


-- -----------------------------------------------------------------------------
-- 6. Data migration from initiative_files.
--
--    storage_path unchanged structurally: legacy path is already
--    `{ws}/{init}/{fileId}/{name}`, and the new convention keeps that exact
--    shape for Initiative-level files. Only the bucket name changes (which
--    is implicit — the path string itself does not encode the bucket).
-- -----------------------------------------------------------------------------
insert into public.workspace_files (
  id, workspace_id, initiative_id, category,
  name, mime_type, size_bytes,
  storage_path, description,
  uploaded_by, uploaded_at,
  anthropic_file_id, anthropic_uploaded_at
)
select
  id,
  workspace_id,
  initiative_id,
  category,
  name,
  mime_type,
  size_bytes,
  storage_path,
  description,
  uploaded_by,
  uploaded_at,
  anthropic_file_id,
  anthropic_uploaded_at
from public.initiative_files;


-- -----------------------------------------------------------------------------
-- 7. Sanity assertion. Both legacy tables must have been fully copied. Aborts
--    the migration if counts diverge — easier to catch here than via app-level
--    surprise later.
-- -----------------------------------------------------------------------------
do $$
declare
  legacy_total bigint;
  unified_total bigint;
begin
  select
    (select count(*) from public.workspace_context_files)
    + (select count(*) from public.initiative_files)
  into legacy_total;

  select count(*) from public.workspace_files into unified_total;

  if legacy_total <> unified_total then
    raise exception 'workspace_files row count (%) does not match legacy total (%)',
      unified_total, legacy_total;
  end if;
end
$$;


-- =============================================================================
-- End of migration 0015_unify_workspace_files.sql
--
-- Next steps (outside this migration):
--   - scripts/migrate-workspace-files-storage.ts — copy blobs to new bucket
--   - module src/lib/workspace-files/ + caller switchover
--   - migration 0016 — drop legacy tables once storage script verified
-- =============================================================================
