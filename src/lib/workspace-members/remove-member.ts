import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireWorkspaceOwner } from "@/lib/auth/require-workspace-owner";
import type { MemberResult } from "./types";

// Removes a Workspace Member. Owner-only. Refuses to remove the Owner
// themselves (the only way to "lose" Owner status today is to delete the
// Workspace entirely — created_by is immutable).
export async function removeWorkspaceMember(input: {
  workspaceId: string;
  userId: string;
}): Promise<MemberResult<{ removed: true }>> {
  const access = await requireWorkspaceOwner(input.workspaceId);
  if (!access.ok) {
    if (access.reason === "not_signed_in") return { ok: false, error: { kind: "not_signed_in" } };
    if (access.reason === "forbidden") return { ok: false, error: { kind: "forbidden" } };
    if (access.reason === "user_sync_failed")
      return { ok: false, error: { kind: "db_error", message: access.message } };
    return { ok: false, error: { kind: "not_found" } };
  }

  if (input.userId === access.workspace.created_by) {
    return {
      ok: false,
      error: { kind: "validation", message: "Owner não pode se remover do workspace." },
    };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("workspace_members")
    .delete()
    .eq("workspace_id", input.workspaceId)
    .eq("user_id", input.userId);

  if (error) {
    return { ok: false, error: { kind: "db_error", message: error.message } };
  }
  return { ok: true, data: { removed: true } };
}
