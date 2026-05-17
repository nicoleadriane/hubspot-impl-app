import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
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
export async function requireWorkspaceMember(
  workspaceId: string,
): Promise<RequireWorkspaceMemberResult> {
  const userResult = await requireUser();
  if (!userResult.ok) return userResult;

  const supabase = await createSupabaseServerClient();
  const { data: workspace, error } = await supabase
    .from("workspaces")
    .select("*")
    .eq("id", workspaceId)
    .maybeSingle();

  if (error) return { ok: false, reason: "not_found" };
  if (!workspace) return { ok: false, reason: "forbidden" };

  return { ok: true, user: userResult.user, workspace };
}
