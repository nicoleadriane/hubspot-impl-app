import { clerkClient } from "@clerk/nextjs/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireWorkspaceOwner } from "@/lib/auth/require-workspace-owner";
import type { InviteOutcome, MemberResult } from "./types";

// =============================================================================
// Invite a colleague to a Workspace by email. Bifurcates by whether the email
// already corresponds to a known user:
//
//   - Found in our `users` table (already signed in once via Clerk) → add row
//     directly to workspace_members. No email sent. They'll see the workspace
//     on their next page load.
//
//   - Found in Clerk users but not in our `users` table → upsert our row and
//     add directly. Same outcome, no email. Rare but possible if someone has
//     a Clerk account from another app sharing the same Clerk instance, or
//     signed up but never hit our app.
//
//   - Not found anywhere → clerk.invitations.createInvitation with
//     publicMetadata={workspace_id, invited_by}. Clerk sends the invite
//     email. When the user accepts and signs up, the webhook at
//     /api/clerk-webhooks reconciles: creates the users row + the
//     workspace_members row + marks accepted_at on this invitation.
//
// Owner-only (requireWorkspaceOwner). RLS on workspace_members + the
// admin-only INSERT/DELETE on workspace_invitations both back this up.
// =============================================================================

export async function inviteMemberToWorkspace(input: {
  workspaceId: string;
  email: string;
}): Promise<MemberResult<InviteOutcome>> {
  const access = await requireWorkspaceOwner(input.workspaceId);
  if (!access.ok) {
    if (access.reason === "not_signed_in") return { ok: false, error: { kind: "not_signed_in" } };
    if (access.reason === "forbidden") return { ok: false, error: { kind: "forbidden" } };
    if (access.reason === "user_sync_failed")
      return { ok: false, error: { kind: "db_error", message: access.message } };
    return { ok: false, error: { kind: "not_found" } };
  }
  const owner = access.user;

  const email = input.email.trim().toLowerCase();
  if (!email || !email.includes("@")) {
    return { ok: false, error: { kind: "validation", message: "Email inválido." } };
  }
  if (email === owner.email.toLowerCase()) {
    return {
      ok: false,
      error: { kind: "validation", message: "Você já é o Owner — não precisa se autoconvidar." },
    };
  }

  const admin = createSupabaseAdminClient();

  // Step 1 — look up locally first (fast path).
  const { data: localUser } = await admin
    .from("users")
    .select("id, email")
    .ilike("email", email)
    .maybeSingle();

  if (localUser) {
    return await addExistingUser({
      admin,
      workspaceId: input.workspaceId,
      userId: localUser.id,
      email: localUser.email,
    });
  }

  // Step 2 — check Clerk in case the user exists there but hasn't hit our
  // app yet (no row in users). Clerk is the auth source of truth.
  let clerkUser: { id: string; emailAddresses: { id: string; emailAddress: string }[] } | null =
    null;
  try {
    const client = await clerkClient();
    const result = await client.users.getUserList({ emailAddress: [email] });
    clerkUser = result.data[0] ?? null;
  } catch (err) {
    return {
      ok: false,
      error: { kind: "clerk_error", message: err instanceof Error ? err.message : String(err) },
    };
  }

  if (clerkUser) {
    // Mirror requireUser's upsert so subsequent FK references work.
    const primaryEmail = clerkUser.emailAddresses[0]?.emailAddress ?? email;
    const { error: upsertErr } = await admin.from("users").upsert({
      id: clerkUser.id,
      email: primaryEmail,
      name: null,
      avatar_url: null,
    });
    if (upsertErr) {
      return { ok: false, error: { kind: "db_error", message: upsertErr.message } };
    }
    return await addExistingUser({
      admin,
      workspaceId: input.workspaceId,
      userId: clerkUser.id,
      email: primaryEmail,
    });
  }

  // Step 3 — brand new email. Check for an existing active invitation first;
  // re-inviting the same email creates a fresh row only after revoke/expire.
  const { data: existingInvite } = await admin
    .from("workspace_invitations")
    .select("id, clerk_invitation_id")
    .eq("workspace_id", input.workspaceId)
    .ilike("email", email)
    .is("revoked_at", null)
    .is("accepted_at", null)
    .maybeSingle();
  if (existingInvite) {
    return { ok: false, error: { kind: "already_invited", email } };
  }

  // Step 4 — create Clerk invitation + persist locally.
  let clerkInvitation: { id: string };
  try {
    const client = await clerkClient();
    clerkInvitation = await client.invitations.createInvitation({
      emailAddress: email,
      publicMetadata: {
        workspace_id: input.workspaceId,
        invited_by: owner.id,
      },
      redirectUrl: redirectUrlForWorkspace(input.workspaceId),
    });
  } catch (err) {
    return {
      ok: false,
      error: { kind: "clerk_error", message: err instanceof Error ? err.message : String(err) },
    };
  }

  const { error: insertErr } = await admin.from("workspace_invitations").insert({
    workspace_id: input.workspaceId,
    email,
    clerk_invitation_id: clerkInvitation.id,
    invited_by: owner.id,
  });
  if (insertErr) {
    // Best-effort cleanup of the orphan Clerk invitation. If this also fails
    // the operator can revoke from the Clerk dashboard.
    try {
      const client = await clerkClient();
      await client.invitations.revokeInvitation(clerkInvitation.id);
    } catch {
      // swallow — the original DB error is what the user needs to see
    }
    return { ok: false, error: { kind: "db_error", message: insertErr.message } };
  }

  return {
    ok: true,
    data: { kind: "invite_sent", invitationId: clerkInvitation.id, email },
  };
}

async function addExistingUser(input: {
  admin: ReturnType<typeof createSupabaseAdminClient>;
  workspaceId: string;
  userId: string;
  email: string;
}): Promise<MemberResult<InviteOutcome>> {
  const { data: existing } = await input.admin
    .from("workspace_members")
    .select("user_id")
    .eq("workspace_id", input.workspaceId)
    .eq("user_id", input.userId)
    .maybeSingle();
  if (existing) {
    return { ok: false, error: { kind: "already_member", email: input.email } };
  }

  const { error } = await input.admin.from("workspace_members").insert({
    workspace_id: input.workspaceId,
    user_id: input.userId,
  });
  if (error) {
    return { ok: false, error: { kind: "db_error", message: error.message } };
  }

  return {
    ok: true,
    data: { kind: "direct_add", userId: input.userId, email: input.email },
  };
}

function redirectUrlForWorkspace(workspaceId: string): string {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "";
  return `${base}/workspace/${workspaceId}`;
}
