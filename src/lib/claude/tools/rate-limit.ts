import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// =============================================================================
// Per-workspace write rate limit per plan D4-infra.
//
// Limits:
//   - 100 writes per minute
//   - 500 writes per hour
//   - Bulk operations: each record counts as 1 write
//
// Race conditions are tolerable at v1 scale (single Railway instance, low
// concurrency). A distributed/atomic implementation goes with the
// distributed token cache in "Deferred to prod hardening".
//
// Only real executions count. Dry-runs do not increment counters — they are
// simulations and do not touch HubSpot.
// =============================================================================

const MINUTE_LIMIT = 100;
const HOUR_LIMIT = 500;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * 60_000;

export type RateLimitResult =
  | { ok: true }
  | { ok: false; reason: string };

export async function checkAndIncrementWriteRate(input: {
  workspaceId: string;
  writeCount: number;
}): Promise<RateLimitResult> {
  if (input.writeCount <= 0) return { ok: true };

  const admin = createSupabaseAdminClient();
  const now = Date.now();

  const { data: row } = await admin
    .from("workspace_rate_limits")
    .select("writes_this_minute, writes_this_hour, reset_minute_at, reset_hour_at")
    .eq("workspace_id", input.workspaceId)
    .maybeSingle();

  let writesMin = row?.writes_this_minute ?? 0;
  let writesHour = row?.writes_this_hour ?? 0;
  let resetMinAt = row ? new Date(row.reset_minute_at).getTime() : now;
  let resetHourAt = row ? new Date(row.reset_hour_at).getTime() : now;

  if (now - resetMinAt >= MINUTE_MS) {
    writesMin = 0;
    resetMinAt = now;
  }
  if (now - resetHourAt >= HOUR_MS) {
    writesHour = 0;
    resetHourAt = now;
  }

  if (writesMin + input.writeCount > MINUTE_LIMIT) {
    const secondsUntilReset = Math.max(1, Math.ceil((resetMinAt + MINUTE_MS - now) / 1000));
    return {
      ok: false,
      reason: `Limite de ${MINUTE_LIMIT} writes/minuto atingido para este workspace. Aguarde ${secondsUntilReset}s antes de tentar novamente.`,
    };
  }
  if (writesHour + input.writeCount > HOUR_LIMIT) {
    const minutesUntilReset = Math.max(1, Math.ceil((resetHourAt + HOUR_MS - now) / MINUTE_MS));
    return {
      ok: false,
      reason: `Limite de ${HOUR_LIMIT} writes/hora atingido para este workspace. Aguarde ${minutesUntilReset}min.`,
    };
  }

  const { error } = await admin
    .from("workspace_rate_limits")
    .upsert({
      workspace_id: input.workspaceId,
      writes_this_minute: writesMin + input.writeCount,
      writes_this_hour: writesHour + input.writeCount,
      reset_minute_at: new Date(resetMinAt).toISOString(),
      reset_hour_at: new Date(resetHourAt).toISOString(),
    });

  if (error) {
    // Fail open: if the counter can't update, allow the write but log.
    // Better than blocking real work because of a transient DB issue.
    console.error("[workspace_rate_limits] upsert failed:", error.message);
  }

  return { ok: true };
}
