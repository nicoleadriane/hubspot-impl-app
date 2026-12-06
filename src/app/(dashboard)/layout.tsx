import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { SidebarNav } from "@/components/ui/sidebar-nav";
import { SidebarToggle } from "@/components/ui/sidebar-toggle";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen grid grid-cols-[var(--sidebar-w)_1fr] transition-[grid-template-columns] duration-200 grid-rows-[56px_1fr] bg-bg">
      <div className="row-span-2 min-w-0 overflow-hidden bg-surface border-r border-border flex flex-col">
        <Link
          href="/clients"
          aria-label="Implementation Copilot — início"
          className="h-14 flex items-center gap-2.5 px-4 collapsed:justify-center collapsed:px-0 border-b border-border font-semibold text-[15px] whitespace-nowrap"
        >
          <span
            aria-hidden
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent text-accent-text text-xs font-bold"
          >
            IC
          </span>
          <span className="collapsed:hidden">Implementation Copilot</span>
        </Link>
        <aside className="flex-1 overflow-auto p-3 collapsed:px-2">
          <SidebarNav />
        </aside>
      </div>

      <header className="bg-surface border-b border-border flex items-center gap-3 px-4">
        <SidebarToggle />
        <div className="ml-auto flex items-center gap-3">
          <ThemeToggle />
          <UserButton />
        </div>
      </header>

      <main className="min-w-0 p-6 overflow-auto">{children}</main>
    </div>
  );
}
