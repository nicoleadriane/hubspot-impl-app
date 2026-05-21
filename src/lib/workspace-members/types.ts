import type { Database } from "@/lib/supabase/types";

// =============================================================================
// Workspace Members + Invitations types. The Owner (workspaces.created_by)
// never has a row in workspace_members — they're implicit-Member via
// is_workspace_member(). The UI surfaces them at the top of the member list
// using the workspace.created_by user_id; nothing here represents the Owner.
// =============================================================================

export type WorkspaceMemberRow =
  Database["public"]["Tables"]["workspace_members"]["Row"];

export type WorkspaceInvitationRow =
  Database["public"]["Tables"]["workspace_invitations"]["Row"];

// What the UI consumes for the member list. Joined with the users row so the
// panel can show name + email without a second lookup per row.
export type MemberWithUser = {
  user_id: string;
  email: string;
  name: string | null;
  avatar_url: string | null;
  added_at: string;
  is_owner: boolean;
};

export type MemberResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: MemberError };

export type MemberError =
  | { kind: "not_signed_in" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "validation"; message: string }
  | { kind: "already_member"; email: string }
  | { kind: "already_invited"; email: string }
  | { kind: "clerk_error"; message: string }
  | { kind: "db_error"; message: string };

// Bifurcation result returned by inviteMember — the UI uses it to render the
// right confirmation message ("Adicionado" vs "Convite enviado por email").
export type InviteOutcome =
  | { kind: "direct_add"; userId: string; email: string }
  | { kind: "invite_sent"; invitationId: string; email: string };
