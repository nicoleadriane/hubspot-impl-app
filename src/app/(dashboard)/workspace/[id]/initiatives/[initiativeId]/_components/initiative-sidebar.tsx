"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { INITIATIVE_FILE_CATEGORIES } from "@/lib/initiative-files/types";
import { InitiativeStatusBadge } from "../../../_components/initiative-status-badge";

// =============================================================================
// Local sub-navigation for one Initiative. Renders inside the Initiative
// layout's left column. Shows the Initiative name + status, a "back to
// Workspace" link, and a vertical nav with per-section counts.
// =============================================================================

type SectionCounts = {
  tasks: number;
  byCategory: Record<string, number>;
};

const CATEGORY_LABEL: Record<string, string> = {
  context: "Entradas",
  discovery: "Investigação",
  output: "Entregas",
  "test-data": "Dados de teste",
};

export function InitiativeSidebar({
  workspaceId,
  initiativeId,
  initiativeName,
  status,
  counts,
}: {
  workspaceId: string;
  initiativeId: string;
  initiativeName: string;
  status: string;
  counts: SectionCounts;
}) {
  const base = `/workspace/${workspaceId}/initiatives/${initiativeId}`;
  const pathname = usePathname();

  const items = [
    { href: base, label: "Visão geral", count: null as number | null },
    { href: `${base}/tasks`, label: "Tasks", count: counts.tasks },
    ...INITIATIVE_FILE_CATEGORIES.map((c) => ({
      href: `${base}/files/${c}`,
      label: CATEGORY_LABEL[c],
      count: counts.byCategory[c] ?? 0,
    })),
  ];

  return (
    <aside className="bg-surface border-2 border-t-border-light border-l-border-light border-r-border-dark border-b-border-dark outline outline-1 outline-border-darker p-3 flex flex-col gap-3">
      <Link
        href={`/workspace/${workspaceId}`}
        className="text-[11px] text-accent underline"
      >
        ← Workspace
      </Link>

      <div className="border-b border-b-border-dark pb-2">
        <p className="font-bold text-[12px] mb-1 break-words" title={initiativeName}>
          {initiativeName}
        </p>
        <InitiativeStatusBadge status={status} />
      </div>

      <nav className="flex flex-col gap-0.5 text-[12px]">
        {items.map((it) => {
          const active = isActive(pathname, it.href, base);
          return (
            <Link
              key={it.href}
              href={it.href}
              className={`flex items-center justify-between px-2 py-1 border ${
                active
                  ? "bg-accent text-accent-text border-border-darker font-bold"
                  : "border-transparent hover:bg-surface-raised"
              }`}
            >
              <span>{it.label}</span>
              {it.count !== null && (
                <span className="text-[10px] opacity-70 ml-2">{it.count}</span>
              )}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}

// Active matching:
//   - Overview (the base url) is active only on exact match.
//   - Sub-routes are active when the pathname starts with the href.
function isActive(pathname: string, href: string, base: string): boolean {
  if (href === base) return pathname === base;
  return pathname === href || pathname.startsWith(`${href}/`);
}
