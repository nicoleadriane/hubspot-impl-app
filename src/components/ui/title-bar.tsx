import type { ReactNode } from "react";

type Props = {
  children: ReactNode;
  actions?: ReactNode;
};

/** App top bar: product name on the left, actions (theme, user) on the right. */
export function TitleBar({ children, actions }: Props) {
  return (
    <div className="h-14 bg-surface border-b border-border flex items-center justify-between px-4 select-none">
      <span className="flex items-center gap-2.5 font-semibold text-[15px] truncate">
        <span
          aria-hidden
          className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent text-accent-text text-xs font-bold"
        >
          IC
        </span>
        {children}
      </span>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
