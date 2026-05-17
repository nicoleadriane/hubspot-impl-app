import { randomUUID } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/require-user";
import {
  ACCEPTED_MIMES,
  MAX_FILE_BYTES,
  STORAGE_BUCKET,
  isAcceptedMime,
  type ContextFileMetadata,
  type ContextResult,
} from "./types";

// Uploads a single file to a Workspace's Context. Two-step:
//   1. Stream blob to Supabase Storage at `{workspaceId}/{contextFileId}/{name}`.
//   2. Insert metadata row.
// If step 2 fails after step 1 succeeded, the orphan blob is best-effort
// deleted so we don't leak storage. RLS — both the table and bucket — gates
// who can write; this function relies on that, not on its own auth check.

export async function uploadContextFile(input: {
  workspaceId: string;
  name: string;
  mimeType: string;
  bytes: ArrayBuffer | Uint8Array;
}): Promise<ContextResult<ContextFileMetadata>> {
  if (!isAcceptedMime(input.mimeType)) {
    return { ok: false, error: { kind: "unsupported_mime", received: input.mimeType } };
  }

  const sizeBytes =
    input.bytes instanceof ArrayBuffer ? input.bytes.byteLength : input.bytes.length;
  if (sizeBytes > MAX_FILE_BYTES) {
    return {
      ok: false,
      error: { kind: "too_large", sizeBytes, maxBytes: MAX_FILE_BYTES },
    };
  }

  const userResult = await requireUser();
  if (!userResult.ok) {
    return { ok: false, error: { kind: "not_signed_in" } };
  }

  const supabase = await createSupabaseServerClient();
  const contextFileId = randomUUID();
  const storagePath = `${input.workspaceId}/${contextFileId}/${sanitizeForStorageKey(input.name)}`;

  const uploadResult = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, input.bytes, {
      contentType: input.mimeType,
      upsert: false,
    });
  if (uploadResult.error) {
    return { ok: false, error: { kind: "storage_error", message: uploadResult.error.message } };
  }

  const { data, error: insertErr } = await supabase
    .from("workspace_context_files")
    .insert({
      id: contextFileId,
      workspace_id: input.workspaceId,
      name: input.name,
      mime_type: input.mimeType,
      size_bytes: sizeBytes,
      storage_path: storagePath,
      uploaded_by: userResult.user.id,
    })
    .select("*")
    .single();

  if (insertErr || !data) {
    // Orphan blob — best-effort cleanup so we don't leak storage.
    await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]);
    return {
      ok: false,
      error: { kind: "metadata_error", message: insertErr?.message ?? "insert returned no row" },
    };
  }

  return { ok: true, data };
}

// Re-export for callers building <input accept="..."> attributes.
export { ACCEPTED_MIMES };

// Supabase Storage rejects keys containing characters outside its allowed set
// (notably `[`, `]`, `{`, `}`, etc.). The display name in `workspace_context_files.name`
// stays as the user provided it; only the on-disk key gets sanitized.
function sanitizeForStorageKey(filename: string): string {
  const lastDot = filename.lastIndexOf(".");
  const base = lastDot > 0 ? filename.slice(0, lastDot) : filename;
  const ext = lastDot > 0 ? filename.slice(lastDot) : "";
  const safeBase = base.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  const safeExt = ext.replace(/[^a-zA-Z0-9.]/g, "");
  return (safeBase || "file") + safeExt;
}
