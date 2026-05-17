-- =============================================================================
-- 0006_workspace_context_files.sql
--
-- Workspace Context Files: documents attached to a Workspace that all Tasks
-- inside can read. Curated by any Workspace Member (CRUD; no UPDATE — files
-- are write-once, "replace" = delete + re-upload).
--
-- Blob storage lives in Supabase Storage bucket `workspace-context`; this
-- table holds metadata only. Path convention is:
--   {workspace_id}/{context_file_id}/{filename}
-- so the bucket-level RLS policies can extract workspace_id from the path
-- via storage.foldername(name)[1].
-- =============================================================================


-- 1. Metadata table.
create table public.workspace_context_files (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,                       -- original filename (e.g. "PLANO_SYNC.md")
  mime_type text not null,                  -- canonical MIME from upload
  size_bytes bigint not null,
  storage_path text not null,               -- full path inside the bucket
  uploaded_by text not null references public.users(id),
  uploaded_at timestamptz not null default now(),
  unique (workspace_id, storage_path)
);

create index idx_workspace_context_files_workspace
  on public.workspace_context_files (workspace_id);


-- 2. RLS: Workspace Members have full CRUD; UPDATE is not granted (write-once).
alter table public.workspace_context_files enable row level security;

create policy "wcf_select" on public.workspace_context_files
  for select using (public.is_workspace_member(workspace_id));

create policy "wcf_insert" on public.workspace_context_files
  for insert with check (
    public.is_workspace_member(workspace_id)
    and uploaded_by = public.current_clerk_user_id()
  );

create policy "wcf_delete" on public.workspace_context_files
  for delete using (public.is_workspace_member(workspace_id));


-- 3. Storage bucket. Private (not publicly accessible by URL); access goes
--    through Supabase Storage RLS policies below.
insert into storage.buckets (id, name, public)
values ('workspace-context', 'workspace-context', false)
on conflict (id) do nothing;


-- 4. Storage RLS on storage.objects for the workspace-context bucket.
--    The first path segment is the workspace_id; we cast and pipe through
--    is_workspace_member to reuse the consolidated predicate.
create policy "ws_ctx_select" on storage.objects
  for select using (
    bucket_id = 'workspace-context'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );

create policy "ws_ctx_insert" on storage.objects
  for insert with check (
    bucket_id = 'workspace-context'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );

create policy "ws_ctx_delete" on storage.objects
  for delete using (
    bucket_id = 'workspace-context'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );
