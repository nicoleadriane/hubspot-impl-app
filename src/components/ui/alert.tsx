import type { ReactNode } from "react";
import { CircleAlert, CircleCheck, Info } from "lucide-react";

type Tone = "info" | "success" | "warning" | "danger";

const tones: Record<Tone, { box: string; icon: typeof Info }> = {
  info: { box: "bg-accent-soft border-accent/25 text-accent-soft-text", icon: Info },
  success: { box: "bg-success-soft border-success/25 text-success", icon: CircleCheck },
  warning: { box: "bg-warning-soft border-warning/30 text-warning", icon: CircleAlert },
  danger: { box: "bg-danger-soft border-danger/25 text-danger", icon: CircleAlert },
};

/** Banner for feedback and notices. Optional title, body and actions on the right. */
export function Alert({
  tone = "info",
  title,
  children,
  actions,
}: {
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  const { box, icon: Icon } = tones[tone];
  return (
    <div
      role={tone === "danger" || tone === "warning" ? "alert" : "status"}
      className={`flex flex-wrap items-start gap-3 rounded-xl border px-4 py-3 text-sm ${box}`}
    >
      <Icon size={18} aria-hidden className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1 space-y-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="text-text-primary">{children}</div>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}
