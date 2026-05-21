// Renders cost in USD with adaptive precision so tiny per-task costs (~$0.001)
// are still legible. Above $1 we show 2 decimals; below, 4. Zero shows as "—"
// to distinguish never-used tasks (no usage rows) from genuinely cheap ones.
export function formatCost(microUsd: number): string {
  if (microUsd <= 0) return "—";
  const usd = microUsd / 1_000_000;
  if (usd >= 1) return `$${usd.toFixed(2)}`;
  return `$${usd.toFixed(4)}`;
}
