import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import { requireUser, type AuthUser } from "./require-user";

export type Initiative = Database["public"]["Tables"]["initiatives"]["Row"];

export type RequireInitiativeMemberResult =
  | { ok: true; user: AuthUser; initiative: Initiative }
  | { ok: false; reason: "not_signed_in" }
  | { ok: false; reason: "user_sync_failed"; message: string }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "forbidden" };

// Verifies the current caller is a Workspace Member of the Initiative's
// Workspace. Mirrors the SQL predicate `is_initiative_member` (see CONTEXT.md)
// — that predicate is defined as `is_workspace_member(initiative.workspace_id)`,
// so this returns ok for Workspace Owners and Members alike.
//
// Used by surfaces scoped to a single Initiative (Initiative page, file
// upload/delete, Initiative-level Task creation). Server Components that
// already loaded a Workspace Bundle and only need an extra Initiative check
// can call this directly.
//
// RLS on `initiatives` does the membership gating: `maybeSingle()` returns
// null both when the row doesn't exist AND when the caller isn't a member of
// its Workspace. We collapse both into `forbidden` deliberately — leaking
// existence to non-members would let an outsider probe IDs.
export async function requireInitiativeMember(
  initiativeId: string,
): Promise<RequireInitiativeMemberResult> {
  const userResult = await requireUser();
  if (!userResult.ok) return userResult;

  const supabase = await createSupabaseServerClient();
  const { data: initiative, error } = await supabase
    .from("initiatives")
    .select("*")
    .eq("id", initiativeId)
    .maybeSingle();

  if (error) return { ok: false, reason: "not_found" };
  if (!initiative) return { ok: false, reason: "forbidden" };

  return { ok: true, user: userResult.user, initiative };
}
