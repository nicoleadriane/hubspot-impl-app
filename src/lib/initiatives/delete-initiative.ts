import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { InitiativeResult } from "./types";

// Deletes an Initiative. Cascades through:
//   - tasks (FK ON DELETE CASCADE → messages, audit_log, etc.)
//   - workspace_files where initiative_id matches (FK ON DELETE CASCADE →
//     storage blobs are NOT deleted; callers that want clean storage should
//     delete files first via the workspace-files module, or run
//     scripts/cleanup-orphan-storage.ts)
// RLS gates the operation: only Workspace Members can delete.
export async function deleteInitiative(input: {
  initiativeId: string;
}): Promise<InitiativeResult<{ id: string }>> {
  const supabase = await createSupabaseServerClient();
  const { error, count } = await supabase
    .from("initiatives")
    .delete({ count: "exact" })
    .eq("id", input.initiativeId);

  if (error) {
    return { ok: false, error: { kind: "db_error", message: error.message } };
  }
  if (!count) {
    return { ok: false, error: { kind: "not_found" } };
  }
  return { ok: true, data: { id: input.initiativeId } };
}
