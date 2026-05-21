-- =============================================================================
-- 0014_workspace_invitations.sql
--
-- Pending invites for adding new colleagues to a Workspace as Members. Each
-- invitation has a Clerk-side counterpart (clerk_invitation_id) created via
-- the Clerk Invitations API; this table mirrors the lifecycle locally so the
-- UI can list/revoke without round-tripping to Clerk.
--
-- Flow:
--   1. Owner submits email → server checks `users` for an existing match.
--      a. If found: insert directly into workspace_members (no invite row).
--      b. If not found: clerk.invitations.createInvitation(...) → insert a
--         row here with clerk_invitation_id + email + workspace_id.
--   2. Invitee accepts Clerk invite → Clerk fires user.created webhook →
--      our /api/clerk-webhooks handler upserts the users row (already done
--      by requireUser flow) and creates the workspace_members row, marking
--      the invitation accepted_at + accepted_user_id.
--   3. Owner can revoke a pending invite at any time → server calls
--      clerk.invitations.revokeInvitation + sets revoked_at locally.
--
-- The Owner of `workspaces.created_by` is implicit-Member via
-- is_workspace_member() — they never need a row in workspace_members.
-- =============================================================================

create table public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null,
  clerk_invitation_id text not null,
  invited_by text not null references public.users(id),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  accepted_at timestamptz,
  accepted_user_id text references public.users(id),
  unique (clerk_invitation_id)
);

create index idx_workspace_invitations_workspace
  on public.workspace_invitations(workspace_id);

create index idx_workspace_invitations_email
  on public.workspace_invitations(email)
  where revoked_at is null and accepted_at is null;

-- At most one active (non-revoked, non-accepted) invitation per
-- (workspace_id, email) pair. Re-inviting the same email after revoke or
-- accept is fine — those rows fall out of the partial index.
create unique index idx_workspace_invitations_active_unique
  on public.workspace_invitations(workspace_id, email)
  where revoked_at is null and accepted_at is null;


-- =============================================================================
-- RLS — Members can SELECT (so the panel shows "X pending invites" to everyone
-- in the workspace). INSERT / UPDATE / DELETE are service-role only — they
-- flow through server actions + the webhook handler, which use the admin
-- client and validate Owner via requireWorkspaceOwner.
-- =============================================================================

alter table public.workspace_invitations enable row level security;

create policy "wi_select_member" on public.workspace_invitations
  for select using (public.is_workspace_member(workspace_id));
