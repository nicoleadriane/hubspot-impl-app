import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/require-user";
import type { Initiative, InitiativeResult } from "./types";

// Creates an Initiative inside a Workspace. RLS at the table level enforces
// that the caller is a Workspace Member; we still grab the user id explicitly
// to populate `created_by` (the Initiative Owner per CONTEXT.md).

export async function createInitiative(input: {
  workspaceId: string;
  name: string;
  description?: string | null;
}): Promise<InitiativeResult<Initiative>> {
  const trimmedName = input.name.trim();
  if (!trimmedName) {
    return { ok: false, error: { kind: "validation", message: "Name cannot be empty." } };
  }

  const userResult = await requireUser();
  if (!userResult.ok) {
    return { ok: false, error: { kind: "not_signed_in" } };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("initiatives")
    .insert({
      workspace_id: input.workspaceId,
      name: trimmedName,
      description: input.description?.trim() || null,
      created_by: userResult.user.id,
    })
    .select("*")
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: { kind: "db_error", message: error?.message ?? "insert returned no row" },
    };
  }

  return { ok: true, data };
}
