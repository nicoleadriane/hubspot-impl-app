import { createSupabaseServerClient } from "@/lib/supabase/server";
import { STORAGE_BUCKET, type InitiativeFileResult } from "./types";

// Deletes both metadata + blob. Best-effort blob delete after metadata
// succeeds — if the blob delete fails we don't roll back the metadata
// (the orphan is recoverable via scripts/cleanup-orphan-storage.ts).
export async function deleteInitiativeFile(input: {
  fileId: string;
}): Promise<InitiativeFileResult<{ id: string }>> {
  const supabase = await createSupabaseServerClient();

  // Fetch the storage path before delete; RLS on select gates this same
  // as the delete would, so a successful read implies the delete will pass.
  const { data: row, error: selErr } = await supabase
    .from("initiative_files")
    .select("storage_path")
    .eq("id", input.fileId)
    .maybeSingle();
  if (selErr) {
    return { ok: false, error: { kind: "metadata_error", message: selErr.message } };
  }
  if (!row) {
    return { ok: false, error: { kind: "not_found" } };
  }

  const { error: delErr, count } = await supabase
    .from("initiative_files")
    .delete({ count: "exact" })
    .eq("id", input.fileId);
  if (delErr) {
    return { ok: false, error: { kind: "metadata_error", message: delErr.message } };
  }
  if (!count) {
    return { ok: false, error: { kind: "not_found" } };
  }

  // Best-effort blob cleanup. Errors logged but do not fail the delete.
  const { error: blobErr } = await supabase.storage
    .from(STORAGE_BUCKET)
    .remove([row.storage_path]);
  if (blobErr) {
    console.error(`[initiative-files] orphan blob ${row.storage_path}: ${blobErr.message}`);
  }

  return { ok: true, data: { id: input.fileId } };
}
