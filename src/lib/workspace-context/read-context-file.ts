import { createSupabaseServerClient } from "@/lib/supabase/server";
import { STORAGE_BUCKET, type ContextFileMetadata, type ContextResult } from "./types";

// Reads a single Context File: returns metadata plus the raw blob bytes.
//
// The future task slice consumes this and dispatches by MIME — text-ish files
// go inline as text blocks in Claude messages; PDFs and spreadsheets are
// re-uploaded to the Anthropic Files API (cached) and referenced by file_id.
// Keeping this function blob-only (no Claude-awareness) preserves the
// "workspace-context module is agnostic of Claude" seam decided during the
// grill session.

export type ContextFileRead = {
  metadata: ContextFileMetadata;
  bytes: ArrayBuffer;
};

export async function readContextFile(input: {
  contextFileId: string;
}): Promise<ContextResult<ContextFileRead>> {
  const supabase = await createSupabaseServerClient();

  const { data: metadata, error: metaErr } = await supabase
    .from("workspace_context_files")
    .select("*")
    .eq("id", input.contextFileId)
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
  return { ok: true, data: { metadata, bytes } };
}
