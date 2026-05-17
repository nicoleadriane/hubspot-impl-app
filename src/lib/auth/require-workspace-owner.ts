import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import { requireUser, type AuthUser } from "./require-user";

export type Workspace = Database["public"]["Tables"]["workspaces"]["Row"];

export type RequireWorkspaceOwnerResult =
  | { ok: true; user: AuthUser; workspace: Workspace }
  | { ok: false; reason: "not_signed_in" }
  | { ok: false; reason: "user_sync_failed"; message: string }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "forbidden" };

// Verifies the current caller is the Workspace Owner of `workspaceId`.
// Mirrors the SQL predicate `is_workspace_owner` (see CONTEXT.md) — this is
// the only place app code computes ownership; new server actions and routes
// that gate on Workspace Owner should go through here.
//
// `not_found` and `forbidden` are kept distinct so callers can pick the right
// HTTP semantics (e.g. 404 vs 403, or fold both into one redirect code).
export async function requireWorkspaceOwner(
  workspaceId: string,
): Promise<RequireWorkspaceOwnerResult> {
  const userResult = await requireUser();
  if (!userResult.ok) return userResult;

  const supabase = await createSupabaseServerClient();
  const { data: workspace, error } = await supabase
    .from("workspaces")
    .select("*")
    .eq("id", workspaceId)
    .maybeSingle();

  if (error) return { ok: false, reason: "not_found" };
  if (!workspace) return { ok: false, reason: "not_found" };
  if (workspace.created_by !== userResult.user.id) {
    return { ok: false, reason: "forbidden" };
  }

  return { ok: true, user: userResult.user, workspace };
}
