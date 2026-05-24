import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// =============================================================================
// reconcilePendingInvitations
//
// Looks up active workspace_invitations matching `email` and turns each into a
// workspace_members row + marks the invitation accepted.
//
// Two callers share this logic:
//   1. /api/clerk-webhooks (user.created event) — the canonical async path.
//   2. requireWorkspaceMember — inline fallback when a freshly signed-up user
//      lands on /workspace/{id} via Clerk's invitation redirect before the
//      webhook has fired. Without this, the user sees 404 because RLS gates
//      them out until workspace_members has their row.
//
// Idempotent: the membership unique(workspace_id, user_id) constraint absorbs
// concurrent insertions (Postgres error 23505), so it's safe for both the
// webhook and the page-load fallback to race — whichever lands first wins, the
// other is a no-op.
//
// Privilege note: uses the admin (service-role) client because we need to
// bypass RLS to INSERT into workspace_members and UPDATE workspace_invitations.
// The caller is responsible for having verified that the email belongs to the
// authenticated user (both call sites do — webhook via svix signature, page
// load via Clerk session).
// =============================================================================

const UNIQUE_VIOLATION = "23505";

export async function reconcilePendingInvitations({
  userId,
  email,
}: {
  userId: string;
  email: string;
}): Promise<number> {
  if (!email) return 0;
  const admin = createSupabaseAdminClient();

  const { data: pending, error: lookupErr } = await admin
    .from("workspace_invitations")
    .select("id, workspace_id")
    .ilike("email", email)
    .is("revoked_at", null)
    .is("accepted_at", null);

  if (lookupErr) {
    console.error("[reconcile-invitations] lookup failed:", lookupErr.message);
    return 0;
  }
  if (!pending || pending.length === 0) return 0;

  let count = 0;
  for (const invite of pending) {
    const { error: memberErr } = await admin
      .from("workspace_members")
      .insert({ workspace_id: invite.workspace_id, user_id: userId });

    if (memberErr && memberErr.code !== UNIQUE_VIOLATION) {
      console.error(
        "[reconcile-invitations] workspace_members insert failed for invite",
        invite.id,
        memberErr.message,
      );
      continue;
    }

    const { error: markErr } = await admin
      .from("workspace_invitations")
      .update({
        accepted_at: new Date().toISOString(),
        accepted_user_id: userId,
      })
      .eq("id", invite.id);
    if (markErr) {
      console.error(
        "[reconcile-invitations] accept-mark failed:",
        invite.id,
        markErr.message,
      );
    }
    count += 1;
  }
  return count;
}
