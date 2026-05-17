import { createSupabaseServerClient } from "@/lib/supabase/server";
import { STORAGE_BUCKET, type ContextResult } from "./types";

// Deletes a Context File: the metadata row plus the underlying blob.
//
// Order: delete metadata first, then the blob. If the second step fails we
// leave an orphan blob (logged for cleanup) rather than rolling back —
// because rolling back risks leaving a phantom metadata row that points to
// a vanished file. RLS gates who can delete (Workspace Members only).
export async function deleteContextFile(input: {
  contextFileId: string;
}): Promise<ContextResult<{ id: string }>> {
  const supabase = await createSupabaseServerClient();

  const { data, error: deleteErr } = await supabase
    .from("workspace_context_files")
    .delete()
    .eq("id", input.contextFileId)
    .select("id, storage_path")
    .maybeSingle();

  if (deleteErr) {
    return { ok: false, error: { kind: "metadata_error", message: deleteErr.message } };
  }
  if (!data) {
    return { ok: false, error: { kind: "not_found" } };
  }

  const remove = await supabase.storage.from(STORAGE_BUCKET).remove([data.storage_path]);
  if (remove.error) {
    console.error(
      `Context file ${data.id}: metadata deleted but blob ${data.storage_path} remains. ` +
        `Manual cleanup required. Cause: ${remove.error.message}`,
    );
  }

  return { ok: true, data: { id: data.id } };
}
