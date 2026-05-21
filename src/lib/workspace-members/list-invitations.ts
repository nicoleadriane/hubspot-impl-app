import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
import type { MemberResult, WorkspaceInvitationRow } from "./types";

// Pending invitations for a Workspace = rows with revoked_at IS NULL AND
// accepted_at IS NULL. RLS on the table already gates by membership, but
// keeping it admin-side here is consistent with the rest of the module.
export async function listPendingInvitations(input: {
  workspaceId: string;
}): Promise<MemberResult<WorkspaceInvitationRow[]>> {
  const access = await requireWorkspaceMember(input.workspaceId);
  if (!access.ok) {
    if (access.reason === "not_signed_in") return { ok: false, error: { kind: "not_signed_in" } };
    if (access.reason === "forbidden") return { ok: false, error: { kind: "forbidden" } };
    return { ok: false, error: { kind: "not_found" } };
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("workspace_invitations")
    .select("*")
    .eq("workspace_id", input.workspaceId)
    .is("revoked_at", null)
    .is("accepted_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    return { ok: false, error: { kind: "db_error", message: error.message } };
  }
  return { ok: true, data: data ?? [] };
}
