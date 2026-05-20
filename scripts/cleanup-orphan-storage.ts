// =============================================================================
// cleanup-orphan-storage.ts
//
// One-off utility to remove Supabase Storage objects whose owning Workspace
// no longer exists in the `workspaces` table.
//
// Born out of migration 0011 (which truncated workspaces unexpectedly via a
// TRUNCATE CASCADE chain) — kept as a script because the same kind of orphan
// could appear again if a Workspace is deleted while storage objects exist.
//
// Usage:
//   npx tsx scripts/cleanup-orphan-storage.ts              # dry-run, lists orphans
//   npx tsx scripts/cleanup-orphan-storage.ts --delete     # actually deletes
//
// Reads NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from .env.local.
// =============================================================================

import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Load .env.local manually — keeps the script self-contained without dotenv.
function loadEnv() {
  const envPath = join(process.cwd(), ".env.local");
  const content = readFileSync(envPath, "utf-8");
  for (const line of content.split("\n")) {
    const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}

loadEnv();

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const BUCKETS = ["workspace-context", "initiative-files"] as const;
const SHOULD_DELETE = process.argv.includes("--delete");

async function main() {
  const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { persistSession: false },
  });

  // 1. Pull every Workspace id currently alive.
  const { data: workspaces, error: wsError } = await supabase
    .from("workspaces")
    .select("id");
  if (wsError) throw wsError;
  const liveWorkspaceIds = new Set((workspaces ?? []).map((w) => w.id));
  console.log(`Live Workspaces: ${liveWorkspaceIds.size}`);

  // 2. For each bucket, list all objects and bucket workspace_id by first
  //    path segment (the path convention is {workspaceId}/...).
  let totalOrphans = 0;
  let totalDeleted = 0;

  for (const bucket of BUCKETS) {
    console.log(`\n--- Bucket: ${bucket} ---`);
    const orphanPaths: string[] = [];

    // Storage list() is recursive only when paged through; iterate top-level
    // workspace folders, then for each that's orphaned, list its objects.
    const { data: roots, error: rootErr } = await supabase.storage
      .from(bucket)
      .list("", { limit: 1000 });
    if (rootErr) {
      console.error(`  list error: ${rootErr.message}`);
      continue;
    }

    for (const entry of roots ?? []) {
      // Folders show up as entries with no `id` field.
      const workspaceIdPrefix = entry.name;
      if (liveWorkspaceIds.has(workspaceIdPrefix)) continue;

      // Orphan — walk the subtree and collect every object path.
      const queue = [workspaceIdPrefix];
      while (queue.length > 0) {
        const prefix = queue.shift()!;
        const { data: items, error } = await supabase.storage
          .from(bucket)
          .list(prefix, { limit: 1000 });
        if (error) {
          console.error(`  list error at ${prefix}: ${error.message}`);
          continue;
        }
        for (const it of items ?? []) {
          const path = `${prefix}/${it.name}`;
          if (it.id) {
            orphanPaths.push(path);
          } else {
            queue.push(path);
          }
        }
      }
    }

    console.log(`  Orphan objects: ${orphanPaths.length}`);
    for (const p of orphanPaths.slice(0, 20)) console.log(`    - ${p}`);
    if (orphanPaths.length > 20) {
      console.log(`    ... and ${orphanPaths.length - 20} more`);
    }
    totalOrphans += orphanPaths.length;

    if (SHOULD_DELETE && orphanPaths.length > 0) {
      // Storage remove() accepts up to ~1000 paths per call.
      for (let i = 0; i < orphanPaths.length; i += 500) {
        const batch = orphanPaths.slice(i, i + 500);
        const { error } = await supabase.storage.from(bucket).remove(batch);
        if (error) {
          console.error(`  delete batch error: ${error.message}`);
          continue;
        }
        totalDeleted += batch.length;
      }
      console.log(`  Deleted: ${totalDeleted}`);
    }
  }

  console.log(`\n=== Summary ===`);
  console.log(`Total orphans: ${totalOrphans}`);
  console.log(`Total deleted: ${SHOULD_DELETE ? totalDeleted : 0} ${SHOULD_DELETE ? "" : "(dry-run; rerun with --delete)"}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
