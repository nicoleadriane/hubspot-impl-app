// =============================================================================
// migrate-workspace-files-storage.ts
//
// Companion to migration 0015_unify_workspace_files.sql (ADR 0005).
// Copies blobs from the two legacy buckets into the unified `workspace-files`
// bucket, applying the new path convention:
//
//   workspace-context  {ws}/{file}/{name}            →  workspace-files  {ws}/_root/{file}/{name}
//   initiative-files   {ws}/{init}/{file}/{name}     →  workspace-files  {ws}/{init}/{file}/{name}
//
// Source of truth: `workspace_files` rows. For each row we reverse the
// `storage_path` to figure out the legacy source path + bucket:
//   - initiative_id IS NULL → bucket `workspace-context`, strip the `_root/`
//     segment from the new path.
//   - initiative_id set     → bucket `initiative-files`, path identical to the
//     new path (the structural shape did not change for Initiative-level files).
//
// Run AFTER migration 0015 has applied. Works regardless of whether migration
// 0016 has already dropped the legacy tables — the legacy buckets stay until
// manual deletion in Studio.
//
// Usage:
//   npx tsx scripts/migrate-workspace-files-storage.ts           # dry-run
//   npx tsx scripts/migrate-workspace-files-storage.ts --apply   # actually copy
//
// Re-runnable: `upsert: true` on the target upload means a partial run can
// be resumed by re-invoking with --apply. Any row whose target blob already
// exists at the expected size is skipped.
//
// Reads NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from .env.local.
// =============================================================================

import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { join } from "node:path";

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
const TARGET_BUCKET = "workspace-files";
const SHOULD_APPLY = process.argv.includes("--apply");

type UnifiedRow = {
  id: string;
  workspace_id: string;
  initiative_id: string | null;
  storage_path: string; // path in the NEW bucket (workspace-files)
  size_bytes: number;
  name: string;
};

async function main() {
  const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { persistSession: false },
  });

  // -- Source of truth: workspace_files. Each row knows its new storage_path
  // -- and via initiative_id we infer which legacy bucket the blob is in.
  const { data: rows, error: rowsErr } = await supabase
    .from("workspace_files")
    .select("id, workspace_id, initiative_id, storage_path, size_bytes, name");
  if (rowsErr) throw rowsErr;

  const wsLevel = (rows ?? []).filter((r) => r.initiative_id === null).length;
  const initLevel = (rows ?? []).filter((r) => r.initiative_id !== null).length;

  console.log(`workspace_files rows:`);
  console.log(`  Workspace-level (initiative_id IS NULL): ${wsLevel}`);
  console.log(`  Initiative-level (initiative_id set):    ${initLevel}`);
  console.log(``);
  console.log(`Mode: ${SHOULD_APPLY ? "APPLY (actually copying)" : "DRY-RUN (no writes)"}`);
  console.log(``);

  type Plan = {
    sourceBucket: "workspace-context" | "initiative-files";
    sourcePath: string;
    targetPath: string;
    sizeBytes: number;
    workspaceId: string;
    fileId: string;
    name: string;
  };

  const plans: Plan[] = [];

  for (const r of (rows ?? []) as UnifiedRow[]) {
    if (r.initiative_id === null) {
      // New: {ws}/_root/{fileId}/{name} ; Legacy: {ws}/{fileId}/{name}.
      // Strip the `_root/` segment (the 2nd path segment) to recover legacy.
      const legacyPath = r.storage_path.replace(/^([^/]+)\/_root\//, "$1/");
      plans.push({
        sourceBucket: "workspace-context",
        sourcePath: legacyPath,
        targetPath: r.storage_path,
        sizeBytes: r.size_bytes,
        workspaceId: r.workspace_id,
        fileId: r.id,
        name: r.name,
      });
    } else {
      // Structural shape unchanged: {ws}/{init}/{fileId}/{name} in both buckets.
      plans.push({
        sourceBucket: "initiative-files",
        sourcePath: r.storage_path,
        targetPath: r.storage_path,
        sizeBytes: r.size_bytes,
        workspaceId: r.workspace_id,
        fileId: r.id,
        name: r.name,
      });
    }
  }

  console.log(`Planned copies: ${plans.length}`);
  console.log(``);

  let skipped = 0;
  let copied = 0;
  let failed = 0;
  const failures: { plan: Plan; reason: string }[] = [];

  for (const plan of plans) {
    // Skip if the target already exists at the expected size — supports resume.
    const targetDir = plan.targetPath.substring(0, plan.targetPath.lastIndexOf("/"));
    const targetBasename = plan.targetPath.substring(plan.targetPath.lastIndexOf("/") + 1);
    const { data: existing } = await supabase.storage
      .from(TARGET_BUCKET)
      .list(targetDir, { limit: 100, search: targetBasename });
    const targetEntry = existing?.find((e) => e.name === targetBasename);
    if (targetEntry && targetEntry.metadata?.size === plan.sizeBytes) {
      skipped++;
      continue;
    }

    if (!SHOULD_APPLY) {
      console.log(`  [dry] ${plan.sourceBucket}/${plan.sourcePath} → ${TARGET_BUCKET}/${plan.targetPath} (${plan.sizeBytes} bytes)`);
      continue;
    }

    // Download from legacy bucket.
    const dl = await supabase.storage.from(plan.sourceBucket).download(plan.sourcePath);
    if (dl.error || !dl.data) {
      failed++;
      failures.push({
        plan,
        reason: `download failed: ${dl.error?.message ?? "no data"}`,
      });
      continue;
    }
    const bytes = new Uint8Array(await dl.data.arrayBuffer());

    if (bytes.byteLength !== plan.sizeBytes) {
      console.warn(
        `  ! size mismatch for ${plan.sourcePath}: metadata=${plan.sizeBytes} actual=${bytes.byteLength}. Copying anyway.`,
      );
    }

    // Upload to new bucket. upsert:true so resume after partial failure works.
    const up = await supabase.storage
      .from(TARGET_BUCKET)
      .upload(plan.targetPath, bytes, {
        contentType: dl.data.type || "application/octet-stream",
        upsert: true,
      });
    if (up.error) {
      failed++;
      failures.push({ plan, reason: `upload failed: ${up.error.message}` });
      continue;
    }

    copied++;
    if (copied % 20 === 0) {
      console.log(`  ...copied ${copied} so far`);
    }
  }

  console.log(``);
  console.log(`=== Summary ===`);
  console.log(`Planned:  ${plans.length}`);
  console.log(`Copied:   ${copied}`);
  console.log(`Skipped:  ${skipped} (target already present at expected size)`);
  console.log(`Failed:   ${failed}`);

  if (failures.length > 0) {
    console.log(``);
    console.log(`Failures:`);
    for (const f of failures.slice(0, 20)) {
      console.log(`  ${f.plan.sourceBucket}/${f.plan.sourcePath} — ${f.reason}`);
    }
    if (failures.length > 20) {
      console.log(`  ... and ${failures.length - 20} more`);
    }
    process.exit(1);
  }

  if (!SHOULD_APPLY) {
    console.log(``);
    console.log(`Dry-run complete. Re-run with --apply to copy.`);
  } else {
    console.log(``);
    console.log(`All blobs copied. Verify the app reads from workspace-files before`);
    console.log(`running migration 0016 (which drops the legacy tables).`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
