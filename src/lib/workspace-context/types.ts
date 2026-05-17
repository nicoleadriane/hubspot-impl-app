import type { Database } from "@/lib/supabase/types";

export type ContextFileMetadata = Database["public"]["Tables"]["workspace_context_files"]["Row"];

// Whitelist of MIME types accepted at upload time. Mirrors the dispatch table
// the future task slice will consume (see project memory / CONTEXT.md):
//   text-ish → inline as text block in Claude messages
//   application/pdf → Anthropic Files API as document block
//   xlsx / large csv → Anthropic Files API as container_upload + code execution
// DOCX is intentionally absent — converting it to PDF or text is deferred.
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

// Per-file upload cap. Matches the 25MB invariant in CONTEXT.md. Below the
// Anthropic Files API ceiling (500MB) but well above realistic context-file
// sizes (CSVs of ~hundreds of thousands of rows fit comfortably).
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

export type ContextResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ContextError };

export type ContextError =
  | { kind: "not_signed_in" }
  | { kind: "forbidden" }                              // RLS denied / not a Workspace Member
  | { kind: "not_found" }
  | { kind: "unsupported_mime"; received: string }
  | { kind: "too_large"; sizeBytes: number; maxBytes: number }
  | { kind: "storage_error"; message: string }
  | { kind: "metadata_error"; message: string };

export function isAcceptedMime(mime: string): mime is AcceptedMime {
  return (ACCEPTED_MIMES as readonly string[]).includes(mime);
}

export const STORAGE_BUCKET = "workspace-context";
