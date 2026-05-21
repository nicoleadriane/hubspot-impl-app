import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
import type { MemberResult, MemberWithUser } from "./types";

// Lists all members of a workspace: the Owner first, then explicit members.
// Owner is derived from workspaces.created_by — they never live in
// workspace_members. Admin client because we need to join `users` rows that
// may be other people (RLS on users table would gate cross-user reads).
export async function listWorkspaceMembers(input: {
  workspaceId: string;
}): Promise<MemberResult<MemberWithUser[]>> {
  const access = await requireWorkspaceMember(input.workspaceId);
  if (!access.ok) {
    if (access.reason === "not_signed_in") return { ok: false, error: { kind: "not_signed_in" } };
    if (access.reason === "forbidden") return { ok: false, error: { kind: "forbidden" } };
    return { ok: false, error: { kind: "not_found" } };
  }

  const admin = createSupabaseAdminClient();

  // Owner row first.
  const { data: ownerUser, error: ownerErr } = await admin
    .from("users")
    .select("id, email, name, avatar_url")
    .eq("id", access.workspace.created_by)
    .maybeSingle();
  if (ownerErr) {
    return { ok: false, error: { kind: "db_error", message: ownerErr.message } };
  }

  // Members rows joined with users.
  const { data: memberRows, error: membersErr } = await admin
    .from("workspace_members")
    .select("user_id, added_at, users!inner(id, email, name, avatar_url)")
    .eq("workspace_id", input.workspaceId)
    .order("added_at", { ascending: true });
  if (membersErr) {
    return { ok: false, error: { kind: "db_error", message: membersErr.message } };
  }

  const members: MemberWithUser[] = [];
  if (ownerUser) {
    members.push({
      user_id: ownerUser.id,
      email: ownerUser.email,
      name: ownerUser.name,
      avatar_url: ownerUser.avatar_url,
      added_at: access.workspace.created_at,
      is_owner: true,
    });
  }

  for (const row of memberRows ?? []) {
    // Skip if it's somehow the owner (shouldn't happen, but defensive).
    if (row.user_id === access.workspace.created_by) continue;
    const user = row.users as unknown as {
      id: string;
      email: string;
      name: string | null;
      avatar_url: string | null;
    };
    members.push({
      user_id: user.id,
      email: user.email,
      name: user.name,
      avatar_url: user.avatar_url,
      added_at: row.added_at,
      is_owner: false,
    });
  }

  return { ok: true, data: members };
}
