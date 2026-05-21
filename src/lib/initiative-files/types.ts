import type { Database } from "@/lib/supabase/types";

// =============================================================================
// Initiative File types — see CONTEXT.md "Initiative File" for the four
// category semantics. Mirrors src/lib/workspace-context/types.ts since both
// modules upload to Supabase Storage + a metadata table; the two diverge on
// the category dimension (Initiative Files carry it, Workspace Context Files
// don't) and the bucket name.
// =============================================================================

export type InitiativeFileMetadata =
  Database["public"]["Tables"]["initiative_files"]["Row"];

// Load-bearing semantic categories. UI groups files by category; Claude reads
// the category metadata in the Context Catalog and applies different policies
// per category (read context as source-of-truth, write discovery, produce
// output). See ADR 0002 for Catalog scope.
export const INITIATIVE_FILE_CATEGORIES = [
  "context",
  "discovery",
  "output",
  "test-data",
] as const;
export type InitiativeFileCategory = (typeof INITIATIVE_FILE_CATEGORIES)[number];

// Mirrors workspace-context whitelist exactly. The same MIME-based dispatch
// (text-inline / Anthropic Files API / container_upload) will apply when the
// Catalog is generalised to Initiative Files in PR 15.
export const ACCEPTED_MIMES = [
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
] as const;
export type AcceptedMime = (typeof ACCEPTED_MIMES)[number];

export const MAX_FILE_BYTES = 25 * 1024 * 1024;

export type InitiativeFileResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: InitiativeFileError };

export type InitiativeFileError =
  | { kind: "not_signed_in" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "unsupported_mime"; received: string }
  | { kind: "too_large"; sizeBytes: number; maxBytes: number }
  | { kind: "invalid_category"; received: string }
  | { kind: "storage_error"; message: string }
  | { kind: "metadata_error"; message: string };

export function isAcceptedMime(mime: string): mime is AcceptedMime {
  return (ACCEPTED_MIMES as readonly string[]).includes(mime);
}

export function isInitiativeFileCategory(v: string): v is InitiativeFileCategory {
  return (INITIATIVE_FILE_CATEGORIES as readonly string[]).includes(v);
}

export const STORAGE_BUCKET = "initiative-files";
