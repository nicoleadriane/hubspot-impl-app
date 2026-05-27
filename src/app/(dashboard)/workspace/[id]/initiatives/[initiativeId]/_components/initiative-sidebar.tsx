"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FILE_CATEGORIES } from "@/lib/workspace-files/types";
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

type ExplorerTask = {
  id: string;
  title: string;
  status: string;
};

type ExplorerFile = {
  id: string;
  name: string;
  category: string;
  mime_type: string;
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
  tasks = [],
  files = [],
}: {
  workspaceId: string;
  initiativeId: string;
  initiativeName: string;
  status: string;
  counts: SectionCounts;
  tasks?: ExplorerTask[];
  files?: ExplorerFile[];
}) {
  const base = `/workspace/${workspaceId}/initiatives/${initiativeId}`;
  const pathname = usePathname();

  const items = [
    { href: base, label: "Visão geral", count: null as number | null },
    { href: `${base}/tasks`, label: "Tasks", count: counts.tasks },
    ...FILE_CATEGORIES.map((c) => ({
      href: `${base}/files/${c}`,
      label: CATEGORY_LABEL[c],
      count: counts.byCategory[c] ?? 0,
    })),
  ];

  const filesByCategory = new Map<string, ExplorerFile[]>();
  for (const file of files) {
    const list = filesByCategory.get(file.category) ?? [];
    list.push(file);
    filesByCategory.set(file.category, list);
  }

  return (
    <aside className="bg-surface border-2 border-t-border-light border-l-border-light border-r-border-dark border-b-border-dark outline outline-1 outline-border-darker flex flex-col min-h-[calc(100vh-136px)]">
      <div className="px-3 py-2 border-b border-b-border-dark">
        <Link
          href={`/workspace/${workspaceId}`}
          className="text-[11px] text-accent underline"
        >
          ← Workspace
        </Link>
      </div>

      <div className="px-3 py-2 border-b border-b-border-dark">
        <p className="font-bold text-[12px] mb-1 break-words" title={initiativeName}>
          {initiativeName}
        </p>
        <InitiativeStatusBadge status={status} />
      </div>

      <nav className="flex-1 overflow-auto p-2 text-[12px]">
        <div className="mb-3">
          <ExplorerHeading>INICIATIVA</ExplorerHeading>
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
        </div>

        <div className="mb-3">
          <ExplorerHeading>TASKS</ExplorerHeading>
          <div className="border-l border-l-border-dark ml-2">
            {tasks.length === 0 ? (
              <p className="px-2 py-1 text-[11px] text-text-disabled">Nenhuma task</p>
            ) : (
              tasks.map((task) => {
                const href = `/workspace/${workspaceId}/tasks/${task.id}`;
                const active = pathname === href;
                return (
                  <Link
                    key={task.id}
                    href={href}
                    className={`block px-2 py-1 truncate border ${
                      active
                        ? "bg-accent text-accent-text border-border-darker font-bold"
                        : "border-transparent hover:bg-surface-raised"
                    }`}
                    title={task.title}
                  >
                    <span className="text-text-disabled">└ </span>
                    {task.title}
                  </Link>
                );
              })
            )}
          </div>
        </div>

        <div>
          <ExplorerHeading>ARQUIVOS</ExplorerHeading>
          {FILE_CATEGORIES.map((category) => {
            const categoryFiles = filesByCategory.get(category) ?? [];
            const href = `${base}/files/${category}`;
            const active = isActive(pathname, href, base);
            return (
              <div key={category} className="mb-1">
                <Link
                  href={href}
                  className={`flex items-center justify-between px-2 py-1 border ${
                    active
                      ? "bg-accent text-accent-text border-border-darker font-bold"
                      : "border-transparent hover:bg-surface-raised"
                  }`}
                >
                  <span>▾ {CATEGORY_LABEL[category]}</span>
                  <span className="text-[10px] opacity-70 ml-2">{categoryFiles.length}</span>
                </Link>
                {categoryFiles.length > 0 && (
                  <div className="border-l border-l-border-dark ml-4">
                    {categoryFiles.map((file) => (
                      <Link
                        key={file.id}
                        href={href}
                        className="block px-2 py-0.5 text-[11px] truncate hover:bg-surface-raised"
                        title={`${file.name} (${file.mime_type})`}
                      >
                        <span className="text-text-disabled">└ </span>
                        {file.name}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </nav>
    </aside>
  );
}

function ExplorerHeading({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-2 py-1 text-[10px] font-bold text-text-disabled">
      {children}
    </div>
  );
}

// Active matching:
//   - Overview (the base url) is active only on exact match.
//   - Sub-routes are active when the pathname starts with the href.
function isActive(pathname: string, href: string, base: string): boolean {
  if (href === base) return pathname === base;
  return pathname === href || pathname.startsWith(`${href}/`);
}
