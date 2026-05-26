import { createSupabaseServerClient } from "@/lib/supabase/server";
import { STORAGE_BUCKET, type FileResult, type WorkspaceFile } from "./types";

// =============================================================================
// readFile — fetches metadata + raw blob bytes for a single Workspace File.
//
// Scope-agnostic: the row carries its own location (workspace_id, initiative_id).
// Used by the Claude tool `read_workspace_file` and by any future server path
// that needs the raw bytes. Keeping this blob-only (no Claude-awareness)
// preserves the "workspace-files module is agnostic of Claude" seam.
// =============================================================================

export type WorkspaceFileRead = {
  metadata: WorkspaceFile;
  bytes: ArrayBuffer;
};

export async function readFile(input: {
  fileId: string;
}): Promise<FileResult<WorkspaceFileRead>> {
  const supabase = await createSupabaseServerClient();

  const { data: metadata, error: metaErr } = await supabase
    .from("workspace_files")
    .select("*")
    .eq("id", input.fileId)
    .maybeSingle();
  if (metaErr) {
    return { ok: false, error: { kind: "metadata_error", message: metaErr.message } };
  }
  if (!metadata) {
    return { ok: false, error: { kind: "not_found" } };
  }

  const download = await supabase.storage.from(STORAGE_BUCKET).download(metadata.storage_path);
  if (download.error || !download.data) {
    return {
      ok: false,
      error: { kind: "storage_error", message: download.error?.message ?? "no body" },
    };
  }

  const bytes = await download.data.arrayBuffer();
  return { ok: true, data: { metadata: metadata as WorkspaceFile, bytes } };
}
