-- =============================================================================
-- 0003_workspaces_unique_and_hubspot_connections.sql
--
-- 1. Enforce 1:1 Client ↔ Workspace invariant at the schema level.
-- 2. Drop deprecated clients.hubspot_* columns (token storage moves out).
-- 3. New table public.hubspot_connections — one HubSpot Connection per
--    Workspace, tokens encrypted at rest by app code (AES-256-GCM).
-- 4. Trigger: every new Client auto-creates its Workspace.
-- =============================================================================


-- 1. Enforce 1:1 Client ↔ Workspace
alter table public.workspaces
  add constraint workspaces_client_id_unique unique (client_id);


-- 2. Drop deprecated hubspot_* columns from clients.
--    These were placeholders in 0001 and never received data; the connection
--    now lives in public.hubspot_connections.
alter table public.clients
  drop column if exists hubspot_portal_id,
  drop column if exists hubspot_access_token,
  drop column if exists hubspot_refresh_token,
  drop column if exists hubspot_token_expires_at;


-- 3. hubspot_connections: one row per Workspace; created by the OAuth callback,
--    updated on refresh, soft-deleted (revoked_at) on disconnect.
--
--    Tokens are AES-256-GCM ciphertext written by app code
--    (src/lib/crypto/token-cipher.ts). The DB never sees plaintext.
create table public.hubspot_connections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null unique references public.workspaces(id) on delete cascade,
  hub_id text not null,                          -- HubSpot portalId / hubId
  access_token text not null,                    -- AES-256-GCM ciphertext (base64)
  refresh_token text not null,                   -- AES-256-GCM ciphertext (base64)
  expires_at timestamptz not null,               -- when the access_token expires
  scopes text not null,                          -- space-separated scopes from /oauth/v3/token
  last_refreshed_at timestamptz not null default now(),
  revoked_at timestamptz,                        -- soft-delete on user disconnect; null = active
  created_at timestamptz not null default now()
);

create index idx_hubspot_connections_hub_id on public.hubspot_connections(hub_id);


-- RLS: deny everything to authenticated and anon. Only service_role touches
-- this table (it bypasses RLS by default). App code reaches it via
-- createSupabaseAdminClient() in src/lib/supabase/admin.ts.
alter table public.hubspot_connections enable row level security;
-- (no permissive policies = no access for non-superuser roles)


-- 4. Auto-create Workspace on Client insert.
--    Runs in caller's role (not security definer). The workspaces_insert_authenticated
--    RLS policy requires created_by = current_clerk_user_id(); since clients_insert
--    already enforces clients.created_by = current_clerk_user_id(), copying it here
--    satisfies that check.
create or replace function public.create_workspace_for_client()
returns trigger
language plpgsql
as $$
begin
  insert into public.workspaces (client_id, name, created_by)
  values (new.id, new.name, new.created_by);
  return new;
end;
$$;

create trigger trg_clients_create_workspace
  after insert on public.clients
  for each row execute function public.create_workspace_for_client();
