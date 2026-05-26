import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import { requireUser, type AuthUser } from "./require-user";

export type Task = Database["public"]["Tables"]["tasks"]["Row"];

export type RequireTaskMemberResult =
  | { ok: true; user: AuthUser; task: Task }
  | { ok: false; reason: "not_signed_in" }
  | { ok: false; reason: "user_sync_failed"; message: string }
  | { ok: false; reason: "forbidden" };

// Verifies the current caller is a Workspace Member of the Task's Workspace.
// Mirrors the SQL predicate `is_task_member` (see CONTEXT.md), defined as
// `is_workspace_member(task.workspace_id)`. Returns ok for Owners and Members
// alike.
//
// Used by surfaces scoped to a single Task: the chat stream endpoint and the
// re-hydration state endpoint. Server Components that already loaded a
// Workspace Bundle and only need to gate an extra Task action call this
// directly.
//
// `not_found` is collapsed into `forbidden` — RLS on `tasks` already gates by
// membership, so `maybeSingle()` returns null both when the row is missing
// and when the caller is not a member of its Workspace. Distinguishing them
// would let an outsider probe IDs. Same trade-off as requireInitiativeMember.
//
// No invitation-reconciliation retry here. The race that motivates the retry
// in requireWorkspaceMember is specific to Clerk redirecting freshly-signed-up
// users to /workspace/{id} before the user.created webhook fires. No flow
// redirects directly to a task URL, so the retry would be defensive code with
// no real trigger.
export async function requireTaskMember(
  taskId: string,
): Promise<RequireTaskMemberResult> {
  const userResult = await requireUser();
  if (!userResult.ok) return userResult;

  const supabase = await createSupabaseServerClient();
  const { data: task, error } = await supabase
    .from("tasks")
    .select("*")
    .eq("id", taskId)
    .maybeSingle();

  if (error) return { ok: false, reason: "forbidden" };
  if (!task) return { ok: false, reason: "forbidden" };

  return { ok: true, user: userResult.user, task };
}
