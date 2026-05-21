import { randomUUID } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/require-user";
import { getInitiative } from "@/lib/initiatives/get-initiative";
import {
  MAX_FILE_BYTES,
  STORAGE_BUCKET,
  isAcceptedMime,
  isInitiativeFileCategory,
  type InitiativeFileCategory,
  type InitiativeFileMetadata,
  type InitiativeFileResult,
} from "./types";

// Uploads a single file to an Initiative under a chosen category.
// Two-step like workspace-context: storage upload → metadata insert.
// `workspace_id` is denormalized on the metadata row (matches the storage
// path's first segment) so RLS and Catalog queries don't need a join.

export async function uploadInitiativeFile(input: {
  initiativeId: string;
  category: InitiativeFileCategory;
  name: string;
  mimeType: string;
  bytes: ArrayBuffer | Uint8Array;
  description?: string | null;
}): Promise<InitiativeFileResult<InitiativeFileMetadata>> {
  if (!isInitiativeFileCategory(input.category)) {
    return { ok: false, error: { kind: "invalid_category", received: input.category } };
  }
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

  // We need workspace_id for the storage path and the denormalized column.
  // RLS in getInitiative blocks non-members, so this also acts as auth gate.
  const initiativeResult = await getInitiative({ initiativeId: input.initiativeId });
  if (!initiativeResult.ok) {
    if (initiativeResult.error.kind === "not_found") {
      return { ok: false, error: { kind: "forbidden" } };
    }
    return { ok: false, error: { kind: "metadata_error", message: "initiative lookup failed" } };
  }
  const { workspace_id: workspaceId } = initiativeResult.data;

  const supabase = await createSupabaseServerClient();
  const fileId = randomUUID();
  const storagePath = `${workspaceId}/${input.initiativeId}/${fileId}/${sanitizeForStorageKey(input.name)}`;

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
    .from("initiative_files")
    .insert({
      id: fileId,
      initiative_id: input.initiativeId,
      workspace_id: workspaceId,
      category: input.category,
      name: input.name,
      mime_type: input.mimeType,
      size_bytes: sizeBytes,
      storage_path: storagePath,
      description: input.description?.trim() || null,
      uploaded_by: userResult.user.id,
    })
    .select("*")
    .single();

  if (insertErr || !data) {
    // Orphan cleanup, same pattern as workspace-context.
    await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]);
    return {
      ok: false,
      error: { kind: "metadata_error", message: insertErr?.message ?? "insert returned no row" },
    };
  }

  return { ok: true, data };
}

function sanitizeForStorageKey(filename: string): string {
  const lastDot = filename.lastIndexOf(".");
  const base = lastDot > 0 ? filename.slice(0, lastDot) : filename;
  const ext = lastDot > 0 ? filename.slice(lastDot) : "";
  const safeBase = base.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  const safeExt = ext.replace(/[^a-zA-Z0-9.]/g, "");
  return (safeBase || "file") + safeExt;
}
