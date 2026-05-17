import { createHash } from "node:crypto";

// =============================================================================
// Canonical hash for write-tool inputs, per plan D4-approval.
//
// Two requirements:
//   1. Stable bytes for byte-for-byte equality: keys sorted alphabetically,
//      no whitespace. JSON.stringify alone does not sort keys.
//   2. Exclude `dry_run` from the canonical form. Claude's first attempt has
//      `dry_run` absent (or true); the approved second attempt has
//      `dry_run: false`. Stripping the key makes both produce the same hash.
//
// Server-only (Node crypto). Server Components compute hashes when loading
// messages so the client never has to.
// =============================================================================

export function hashToolInput(input: unknown): string {
  const canonical = canonicalize(input);
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      if (key === "dry_run") continue;
      sorted[key] = canonicalize(obj[key]);
    }
    return sorted;
  }
  return value;
}
