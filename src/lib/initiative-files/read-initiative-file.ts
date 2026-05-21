import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  STORAGE_BUCKET,
  type InitiativeFileMetadata,
  type InitiativeFileResult,
} from "./types";

// Reads a single Initiative File's bytes + metadata. RLS gates visibility on
// both the metadata table and the storage object.
export async function readInitiativeFile(input: {
  fileId: string;
}): Promise<InitiativeFileResult<{ metadata: InitiativeFileMetadata; bytes: ArrayBuffer }>> {
  const supabase = await createSupabaseServerClient();

  const { data: metadata, error: metaErr } = await supabase
    .from("initiative_files")
    .select("*")
    .eq("id", input.fileId)
    .maybeSingle();
  if (metaErr) {
    return { ok: false, error: { kind: "metadata_error", message: metaErr.message } };
  }
  if (!metadata) {
    return { ok: false, error: { kind: "not_found" } };
  }

  const { data: blob, error: blobErr } = await supabase.storage
    .from(STORAGE_BUCKET)
    .download(metadata.storage_path);
  if (blobErr || !blob) {
    return {
      ok: false,
      error: { kind: "storage_error", message: blobErr?.message ?? "download returned no data" },
    };
  }

  const bytes = await blob.arrayBuffer();
  return { ok: true, data: { metadata, bytes } };
}
