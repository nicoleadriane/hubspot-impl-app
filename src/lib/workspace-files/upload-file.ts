import { randomUUID } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/require-user";
import {
  MAX_FILE_BYTES,
  STORAGE_BUCKET,
  WORKSPACE_LEVEL_PATH_SEGMENT,
  isAcceptedMime,
  isFileCategory,
  type FileCategory,
  type FileResult,
  type WorkspaceFile,
} from "./types";

// =============================================================================
// uploadFile — single entrypoint for both Workspace-level and Initiative-level
// uploads. ADR 0005 collapses the two legacy paths (uploadContextFile,
// uploadInitiativeFile) behind this seam.
//
// Two-step: storage upload → metadata insert. If the metadata insert fails
// after the blob upload succeeds, the orphan blob is best-effort removed.
//
// Auth: RLS on both `workspace_files` and the storage bucket gates writes via
// `is_workspace_member`. We do NOT re-check membership here — the calling
// server action runs `requireWorkspaceMember` / `requireInitiativeMember`
// first. We DO defensively verify that, when `initiativeId` is set, it
// belongs to `workspaceId` — RLS by itself does not catch a cross-Workspace
// id pair where the caller is a member of both.
// =============================================================================

export async function uploadFile(input: {
  workspaceId: string;
  initiativeId?: string;
  category: FileCategory;
  name: string;
  mimeType: string;
  bytes: ArrayBuffer | Uint8Array;
  description?: string | null;
}): Promise<FileResult<WorkspaceFile>> {
  if (!isFileCategory(input.category)) {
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

  const supabase = await createSupabaseServerClient();

  // Cross-table invariant: an Initiative-level upload must target an Initiative
  // that belongs to the declared Workspace. RLS sees the row regardless; this
  // check defends against caller bugs / malicious pairings.
  if (input.initiativeId) {
    const { data: initiativeRow, error: initErr } = await supabase
      .from("initiatives")
      .select("workspace_id")
      .eq("id", input.initiativeId)
      .maybeSingle();
    if (initErr) {
      return { ok: false, error: { kind: "metadata_error", message: initErr.message } };
    }
    if (!initiativeRow) {
      return { ok: false, error: { kind: "forbidden" } };
    }
    if (initiativeRow.workspace_id !== input.workspaceId) {
      return { ok: false, error: { kind: "forbidden" } };
    }
  }

  const fileId = randomUUID();
  const initiativeSegment = input.initiativeId ?? WORKSPACE_LEVEL_PATH_SEGMENT;
  const storagePath = `${input.workspaceId}/${initiativeSegment}/${fileId}/${sanitizeForStorageKey(input.name)}`;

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
    .from("workspace_files")
    .insert({
      id: fileId,
      workspace_id: input.workspaceId,
      initiative_id: input.initiativeId ?? null,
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
    // Orphan blob — best-effort cleanup so we don't leak storage.
    await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]);
    return {
      ok: false,
      error: { kind: "metadata_error", message: insertErr?.message ?? "insert returned no row" },
    };
  }

  return { ok: true, data: data as WorkspaceFile };
}

// Supabase Storage rejects keys containing characters outside its allowed set
// (notably `[`, `]`, `{`, `}`, etc.). The display name in `workspace_files.name`
// stays as the user provided it; only the on-disk key gets sanitized.
function sanitizeForStorageKey(filename: string): string {
  const lastDot = filename.lastIndexOf(".");
  const base = lastDot > 0 ? filename.slice(0, lastDot) : filename;
  const ext = lastDot > 0 ? filename.slice(lastDot) : "";
  const safeBase = base.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  const safeExt = ext.replace(/[^a-zA-Z0-9.]/g, "");
  return (safeBase || "file") + safeExt;
}
