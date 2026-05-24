import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import { reconcilePendingInvitations } from "@/lib/workspace-members/reconcile-invitations";
import { requireUser, type AuthUser } from "./require-user";

export type Workspace = Database["public"]["Tables"]["workspaces"]["Row"];

export type RequireWorkspaceMemberResult =
  | { ok: true; user: AuthUser; workspace: Workspace }
  | { ok: false; reason: "not_signed_in" }
  | { ok: false; reason: "user_sync_failed"; message: string }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "forbidden" };

// Verifies the current caller is a Workspace Member of `workspaceId`.
// Mirrors the SQL predicate `is_workspace_member` (see CONTEXT.md) — that
// predicate already includes the Owner, so this returns ok for Owners too.
//
// Used by surfaces where Members can read/contribute: workspace page, task
// list, context files. For Owner-only actions (OAuth connect, delete
// workspace, manage members) use requireWorkspaceOwner instead.
//
// The Supabase server client is RLS-aware via the Clerk JWT bridge, so the
// `select(*)` already returns null for workspaces the caller can't see. The
// explicit `created_by` check is unnecessary here; PostgREST + RLS does it.
//
// Inline invitation reconciliation: Clerk's invitation flow redirects users
// to /workspace/{id} synchronously after signup, but the `user.created`
// webhook that creates the workspace_members row arrives async. When the
// initial RLS check fails, we try reconcilePendingInvitations once before
// declaring `forbidden` — if the caller has a pending invitation for their
// email, this turns the would-be 404 into a normal page load.
export async function requireWorkspaceMember(
  workspaceId: string,
): Promise<RequireWorkspaceMemberResult> {
  const userResult = await requireUser();
  if (!userResult.ok) return userResult;

  const supabase = await createSupabaseServerClient();
  const initial = await supabase
    .from("workspaces")
    .select("*")
    .eq("id", workspaceId)
    .maybeSingle();

  if (initial.error) return { ok: false, reason: "not_found" };
  if (initial.data) return { ok: true, user: userResult.user, workspace: initial.data };

  const reconciled = await reconcilePendingInvitations({
    userId: userResult.user.id,
    email: userResult.user.email,
  });
  if (reconciled === 0) return { ok: false, reason: "forbidden" };

  const retry = await supabase
    .from("workspaces")
    .select("*")
    .eq("id", workspaceId)
    .maybeSingle();
  if (retry.error || !retry.data) return { ok: false, reason: "forbidden" };
  return { ok: true, user: userResult.user, workspace: retry.data };
}
