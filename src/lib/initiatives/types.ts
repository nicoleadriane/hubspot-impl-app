import type { Database } from "@/lib/supabase/types";

// =============================================================================
// Initiative types — see CONTEXT.md and docs/adr/0001 for domain meaning.
// =============================================================================

export type Initiative = Database["public"]["Tables"]["initiatives"]["Row"];

// Lifecycle marker. UI gates which actions are exposed for each state but
// every transition is allowed (an `archived` Initiative can be re-opened).
export const INITIATIVE_STATUSES = ["open", "done", "archived"] as const;
export type InitiativeStatus = (typeof INITIATIVE_STATUSES)[number];

export type InitiativeResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: InitiativeError };

export type InitiativeError =
  | { kind: "not_signed_in" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "validation"; message: string }
  | { kind: "db_error"; message: string };

export function isInitiativeStatus(v: string): v is InitiativeStatus {
  return (INITIATIVE_STATUSES as readonly string[]).includes(v);
}
