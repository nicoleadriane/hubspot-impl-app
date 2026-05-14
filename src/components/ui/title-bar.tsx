import type { ReactNode } from "react";

type Props = {
  children: ReactNode;
  actions?: ReactNode;
};

export function TitleBar({ children, actions }: Props) {
  return (
    <div className="h-7 bg-accent text-accent-text flex items-center justify-between px-1 select-none">
      <span className="text-[11px] font-bold px-1 truncate">{children}</span>
      <div className="flex items-center gap-0.5">
        {actions ?? (
          <>
            <WindowButton>_</WindowButton>
            <WindowButton>□</WindowButton>
            <WindowButton>×</WindowButton>
          </>
        )}
      </div>
    </div>
  );
}

function WindowButton({ children }: { children: ReactNode }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      className="w-5 h-5 flex items-center justify-center text-text-primary bg-surface-raised border-2 border-t-border-light border-l-border-light border-r-border-dark border-b-border-dark text-[10px] leading-none"
    >
      {children}
    </button>
  );
}
