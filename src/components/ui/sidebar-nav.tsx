"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartLine, Users } from "lucide-react";

const ITEMS = [
  // Workspaces live under a client, so /workspace/* also highlights "Clientes".
  { href: "/clients", label: "Clientes", icon: Users, match: ["/clients", "/workspace"] },
  { href: "/usage", label: "Uso", icon: ChartLine, match: ["/usage"] },
];

export function SidebarNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Navegação principal" className="flex flex-col gap-1">
      {ITEMS.map(({ href, label, icon: Icon, match }) => {
        const active = match.some((m) => pathname === m || pathname.startsWith(`${m}/`));
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            title={label}
            className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm whitespace-nowrap transition-colors collapsed:justify-center collapsed:px-0 ${
              active
                ? "bg-accent-soft text-accent-soft-text font-semibold"
                : "text-text-muted hover:bg-surface-raised hover:text-text-primary"
            }`}
          >
            <Icon size={18} aria-hidden />
            <span className="collapsed:hidden">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
