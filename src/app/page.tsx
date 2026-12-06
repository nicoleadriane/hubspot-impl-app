import Link from "next/link";
import { Show } from "@clerk/nextjs";
import { ThemeToggle } from "@/components/ui/theme-toggle";

const primary =
  "inline-flex h-10 items-center justify-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-text hover:bg-accent-hover transition-colors";
const secondary =
  "inline-flex h-10 items-center justify-center rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-text-primary hover:bg-surface-raised transition-colors";

export default function Home() {
  return (
    <div className="min-h-screen bg-bg flex items-center justify-center p-4 relative">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-md rounded-xl border border-border bg-surface p-8">
        <span
          aria-hidden
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-accent-text text-sm font-bold"
        >
          IC
        </span>
        <h1 className="mt-5 text-2xl font-semibold tracking-tight">Implementation Copilot</h1>
        <p className="mt-2 text-text-muted">
          Um espaço por cliente, uma conversa por entrega. Conecte os portais HubSpot e deixe o
          Claude analisar e configurar, sempre com sua aprovação.
        </p>

        <Show when="signed-out">
          <div className="mt-6 flex flex-wrap gap-2">
            <Link href="/login" className={primary}>
              Entrar
            </Link>
            <Link href="/register" className={secondary}>
              Criar conta
            </Link>
          </div>
        </Show>

        <Show when="signed-in">
          <div className="mt-6">
            <Link href="/clients" className={primary}>
              Ir para clientes
            </Link>
          </div>
        </Show>
      </div>
    </div>
  );
}
