import type { InitiativeStatus } from "@/lib/initiatives/types";

// =============================================================================
// Workspace File types — see CONTEXT.md "Workspace File" and ADR 0005.
//
// One concept; location is an attribute. A row with `initiative_id IS NULL`
// is a Workspace-level File; a row with `initiative_id` set is an
// Initiative-level File. The four categories apply equally at both locations.
// =============================================================================

// Until migration 0015 applies + `supabase gen types typescript` regenerates
// the Database type, WorkspaceFile is hand-written here to keep the module
// compiling. The shape mirrors what the generator will produce; after regen,
// callers may swap to Database["public"]["Tables"]["workspace_files"]["Row"]
// without behaviour change.
export type WorkspaceFile = {
  id: string;
  workspace_id: string;
  initiative_id: string | null;
  category: string; // narrows to FileCategory in app code via isFileCategory
  name: string;
  mime_type: string;
  size_bytes: number;
  storage_path: string;
  description: string | null;
  uploaded_by: string;
  uploaded_at: string;
  anthropic_file_id: string | null;
  anthropic_uploaded_at: string | null;
};

// Catalog projection: row + the Initiative's display tag (when applicable).
// Workspace-level rows have `initiative: null`; Initiative-level rows carry
// the name + status the system prompt uses to weight recency.
export type WorkspaceFileWithInitiative = WorkspaceFile & {
  initiative: { id: string; name: string; status: InitiativeStatus } | null;
};

// Load-bearing semantic categories. UI groups files by category; Claude reads
// category metadata in the Context Catalog and applies different policies
// per category (context as source-of-truth, write discovery, produce output).
// Enum is fixed in code per ADR 0005 alternative E (per-Workspace customisation
// is deferred until two clients ask for a different set).
export const FILE_CATEGORIES = ["context", "discovery", "output", "test-data"] as const;
export type FileCategory = (typeof FILE_CATEGORIES)[number];

// MIME whitelist mirrors the legacy modules verbatim — the same dispatch
// (text-inline / Anthropic Files API / container_upload) applies. DOCX is
// intentionally absent; conversion to PDF/text is deferred.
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

// Per-file upload cap. Matches CONTEXT.md invariant. Below the Anthropic
// Files API ceiling (500 MB) but well above realistic context-file sizes.
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

export const STORAGE_BUCKET = "workspace-files";

// Path segment used when a File is Workspace-level (no Initiative). Visible
// in the Supabase Storage dashboard, but RLS reads only segment 0
// (`workspace_id`), so the literal does not affect access control.
export const WORKSPACE_LEVEL_PATH_SEGMENT = "_root";

export type FileError =
  | { kind: "not_signed_in" }
  | { kind: "forbidden" } // RLS denied / cross-Workspace initiativeId / not a Member
  | { kind: "not_found" }
  | { kind: "unsupported_mime"; received: string }
  | { kind: "too_large"; sizeBytes: number; maxBytes: number }
  | { kind: "invalid_category"; received: string }
  | { kind: "storage_error"; message: string }
  | { kind: "metadata_error"; message: string };

export type FileResult<T> = { ok: true; data: T } | { ok: false; error: FileError };

export function isAcceptedMime(mime: string): mime is AcceptedMime {
  return (ACCEPTED_MIMES as readonly string[]).includes(mime);
}

export function isFileCategory(v: string): v is FileCategory {
  return (FILE_CATEGORIES as readonly string[]).includes(v);
}
