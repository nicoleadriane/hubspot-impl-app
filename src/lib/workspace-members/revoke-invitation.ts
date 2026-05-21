import { clerkClient } from "@clerk/nextjs/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireWorkspaceOwner } from "@/lib/auth/require-workspace-owner";
import type { MemberResult } from "./types";

// Revokes a pending Workspace invitation. Owner-only. Two-step:
//   1. Call Clerk to revoke their invitation row (so the invite link stops
//      working).
//   2. Set revoked_at locally so the panel drops it from the pending list.
//
// If Clerk revoke fails (e.g., the invitation already expired or doesn't
// exist Clerk-side anymore), we still mark it revoked locally and return
// success — local state is what the UI shows, and a stale Clerk row is
// harmless after the email expired.
export async function revokeWorkspaceInvitation(input: {
  workspaceId: string;
  invitationId: string;
}): Promise<MemberResult<{ revoked: true }>> {
  const access = await requireWorkspaceOwner(input.workspaceId);
  if (!access.ok) {
    if (access.reason === "not_signed_in") return { ok: false, error: { kind: "not_signed_in" } };
    if (access.reason === "forbidden") return { ok: false, error: { kind: "forbidden" } };
    if (access.reason === "user_sync_failed")
      return { ok: false, error: { kind: "db_error", message: access.message } };
    return { ok: false, error: { kind: "not_found" } };
  }

  const admin = createSupabaseAdminClient();

  // Load the row first to get the clerk_invitation_id + confirm scope.
  const { data: invite, error: loadErr } = await admin
    .from("workspace_invitations")
    .select("id, clerk_invitation_id, workspace_id, revoked_at, accepted_at")
    .eq("id", input.invitationId)
    .maybeSingle();
  if (loadErr) return { ok: false, error: { kind: "db_error", message: loadErr.message } };
  if (!invite) return { ok: false, error: { kind: "not_found" } };
  if (invite.workspace_id !== input.workspaceId) return { ok: false, error: { kind: "forbidden" } };
  if (invite.revoked_at || invite.accepted_at) {
    return {
      ok: false,
      error: { kind: "validation", message: "Convite já foi revogado ou aceito." },
    };
  }

  // Best-effort Clerk-side revoke.
  try {
    const client = await clerkClient();
    await client.invitations.revokeInvitation(invite.clerk_invitation_id);
  } catch (err) {
    // Log but continue — local state is authoritative.
    console.error(
      "[workspace_invitations] Clerk revoke failed:",
      err instanceof Error ? err.message : String(err),
    );
  }

  const { error: updateErr } = await admin
    .from("workspace_invitations")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", input.invitationId);

  if (updateErr) {
    return { ok: false, error: { kind: "db_error", message: updateErr.message } };
  }
  return { ok: true, data: { revoked: true } };
}
