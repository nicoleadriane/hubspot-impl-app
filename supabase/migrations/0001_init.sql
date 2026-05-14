-- =============================================================================
-- 0001_init.sql — Initial schema for hubspot-impl-app
--
-- Auth model: Clerk via Supabase Third Party Auth.
-- The current Clerk user id is read from the JWT 'sub' claim
-- (see public.current_clerk_user_id()).
-- =============================================================================


-- =============================================================================
-- Shared functions
-- =============================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.current_clerk_user_id()
returns text
language sql
stable
as $$
  select coalesce(auth.jwt() ->> 'sub', '')
$$;


-- =============================================================================
-- Tables
-- =============================================================================

-- users: local cache of Clerk users. Primary key is the Clerk user id (user_xxx).
create table public.users (
  id text primary key,
  email text not null unique,
  name text,
  avatar_url text,
  role text not null default 'member'
    check (role in ('admin', 'member', 'viewer')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_users_updated_at
  before update on public.users
  for each row execute function public.set_updated_at();


-- clients: HubSpot client accounts we're implementing for.
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  hubspot_portal_id text unique,
  hubspot_access_token text,           -- TODO: encrypt via pgcrypto
  hubspot_refresh_token text,
  hubspot_token_expires_at timestamptz,
  created_by text not null references public.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_clients_updated_at
  before update on public.clients
  for each row execute function public.set_updated_at();


-- workspaces: one per client.
create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  name text not null,
  context text,                        -- audit summary + extra context for Claude
  created_by text not null references public.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_workspaces_updated_at
  before update on public.workspaces
  for each row execute function public.set_updated_at();

create index idx_workspaces_client_id on public.workspaces(client_id);


-- workspace_members: who can read/edit each workspace.
-- The workspace creator is implicitly a member (handled in is_workspace_member()).
create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id text not null references public.users(id) on delete cascade,
  role text not null default 'editor'
    check (role in ('editor', 'viewer')),
  added_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create index idx_workspace_members_user_id on public.workspace_members(user_id);


-- tasks: one Claude conversation per task.
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null,
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'done', 'archived')),
  created_by text not null references public.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_tasks_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

create index idx_tasks_workspace_id on public.tasks(workspace_id);


-- messages: immutable chat history per task.
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  attachments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index idx_messages_task_id on public.messages(task_id);
create index idx_messages_task_created on public.messages(task_id, created_at);


-- =============================================================================
-- RLS helpers
-- =============================================================================

-- Is the current Clerk user a member (or owner) of the given workspace?
-- security definer so policies can call it without recursion on workspace_members.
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
  ) or exists (
    select 1 from public.workspaces w
    where w.id = _workspace_id
      and w.created_by = public.current_clerk_user_id()
  );
$$;


-- =============================================================================
-- Row Level Security
-- =============================================================================

alter table public.users             enable row level security;
alter table public.clients           enable row level security;
alter table public.workspaces        enable row level security;
alter table public.workspace_members enable row level security;
alter table public.tasks             enable row level security;
alter table public.messages          enable row level security;


-- users: each user sees and manages only their own row.
create policy "users_select_own" on public.users
  for select to authenticated
  using (id = public.current_clerk_user_id());

create policy "users_insert_own" on public.users
  for insert to authenticated
  with check (id = public.current_clerk_user_id());

create policy "users_update_own" on public.users
  for update to authenticated
  using (id = public.current_clerk_user_id())
  with check (id = public.current_clerk_user_id());


-- clients: any authenticated user can read; creator manages.
create policy "clients_select_authenticated" on public.clients
  for select to authenticated using (true);

create policy "clients_insert_authenticated" on public.clients
  for insert to authenticated
  with check (created_by = public.current_clerk_user_id());

create policy "clients_update_creator" on public.clients
  for update to authenticated
  using (created_by = public.current_clerk_user_id())
  with check (created_by = public.current_clerk_user_id());

create policy "clients_delete_creator" on public.clients
  for delete to authenticated
  using (created_by = public.current_clerk_user_id());


-- workspaces: members read; any authenticated inserts (as themselves); creator manages.
create policy "workspaces_select_member" on public.workspaces
  for select to authenticated
  using (public.is_workspace_member(id));

create policy "workspaces_insert_authenticated" on public.workspaces
  for insert to authenticated
  with check (created_by = public.current_clerk_user_id());

create policy "workspaces_update_creator" on public.workspaces
  for update to authenticated
  using (created_by = public.current_clerk_user_id())
  with check (created_by = public.current_clerk_user_id());

create policy "workspaces_delete_creator" on public.workspaces
  for delete to authenticated
  using (created_by = public.current_clerk_user_id());


-- workspace_members: user sees own memberships; workspace creator manages all rows.
create policy "wm_select" on public.workspace_members
  for select to authenticated
  using (
    user_id = public.current_clerk_user_id()
    or exists (
      select 1 from public.workspaces w
      where w.id = workspace_members.workspace_id
        and w.created_by = public.current_clerk_user_id()
    )
  );

create policy "wm_insert_owner" on public.workspace_members
  for insert to authenticated
  with check (
    exists (
      select 1 from public.workspaces w
      where w.id = workspace_members.workspace_id
        and w.created_by = public.current_clerk_user_id()
    )
  );

create policy "wm_update_owner" on public.workspace_members
  for update to authenticated
  using (
    exists (
      select 1 from public.workspaces w
      where w.id = workspace_members.workspace_id
        and w.created_by = public.current_clerk_user_id()
    )
  );

create policy "wm_delete_owner" on public.workspace_members
  for delete to authenticated
  using (
    exists (
      select 1 from public.workspaces w
      where w.id = workspace_members.workspace_id
        and w.created_by = public.current_clerk_user_id()
    )
  );


-- tasks: members read/insert; creator updates/deletes.
create policy "tasks_select_member" on public.tasks
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "tasks_insert_member" on public.tasks
  for insert to authenticated
  with check (
    public.is_workspace_member(workspace_id)
    and created_by = public.current_clerk_user_id()
  );

create policy "tasks_update_creator" on public.tasks
  for update to authenticated
  using (created_by = public.current_clerk_user_id())
  with check (created_by = public.current_clerk_user_id());

create policy "tasks_delete_creator" on public.tasks
  for delete to authenticated
  using (created_by = public.current_clerk_user_id());


-- messages: members of the parent workspace read/insert. Immutable: no update/delete.
create policy "messages_select_member" on public.messages
  for select to authenticated
  using (
    exists (
      select 1 from public.tasks t
      where t.id = messages.task_id
        and public.is_workspace_member(t.workspace_id)
    )
  );

create policy "messages_insert_member" on public.messages
  for insert to authenticated
  with check (
    exists (
      select 1 from public.tasks t
      where t.id = messages.task_id
        and public.is_workspace_member(t.workspace_id)
    )
  );
