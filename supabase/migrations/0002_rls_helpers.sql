-- =============================================================================
-- 0002_rls_helpers.sql — Consolidate RLS predicates
--
-- Introduces is_workspace_owner() and is_task_member() so every membership /
-- ownership check has a single definition. The 4 workspace_members policies
-- and the 2 messages policies are recreated to call them.
-- =============================================================================


-- =============================================================================
-- Helpers
-- =============================================================================

create or replace function public.is_workspace_owner(_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.workspaces w
    where w.id = _workspace_id
      and w.created_by = public.current_clerk_user_id()
  );
$$;


-- Refactor: delegate the owner branch to is_workspace_owner().
create or replace function public.is_workspace_member(_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id = _workspace_id
      and wm.user_id = public.current_clerk_user_id()
  ) or public.is_workspace_owner(_workspace_id);
$$;


create or replace function public.is_task_member(_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.tasks t
    where t.id = _task_id
      and public.is_workspace_member(t.workspace_id)
  );
$$;


-- =============================================================================
-- workspace_members policies → is_workspace_owner()
-- =============================================================================

drop policy if exists "wm_select" on public.workspace_members;
create policy "wm_select" on public.workspace_members
  for select to authenticated
  using (
    user_id = public.current_clerk_user_id()
    or public.is_workspace_owner(workspace_id)
  );

drop policy if exists "wm_insert_owner" on public.workspace_members;
create policy "wm_insert_owner" on public.workspace_members
  for insert to authenticated
  with check (public.is_workspace_owner(workspace_id));

drop policy if exists "wm_update_owner" on public.workspace_members;
create policy "wm_update_owner" on public.workspace_members
  for update to authenticated
  using (public.is_workspace_owner(workspace_id));

drop policy if exists "wm_delete_owner" on public.workspace_members;
create policy "wm_delete_owner" on public.workspace_members
  for delete to authenticated
  using (public.is_workspace_owner(workspace_id));


-- =============================================================================
-- messages policies → is_task_member()
-- =============================================================================

drop policy if exists "messages_select_member" on public.messages;
create policy "messages_select_member" on public.messages
  for select to authenticated
  using (public.is_task_member(task_id));

drop policy if exists "messages_insert_member" on public.messages;
create policy "messages_insert_member" on public.messages
  for insert to authenticated
  with check (public.is_task_member(task_id));
