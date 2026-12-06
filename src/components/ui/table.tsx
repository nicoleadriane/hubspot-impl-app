import type { ReactNode } from "react";

/** Light table: header on a subtle band, thin row dividers, horizontal scroll on small screens. */
export function Table({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className="-mx-5 overflow-x-auto">
      <table className={`w-full border-collapse text-sm ${className}`.trim()}>{children}</table>
    </div>
  );
}

export function THead({ children }: { children: ReactNode }) {
  return (
    <thead className="bg-surface-raised/60 text-xs text-text-muted">
      {children}
    </thead>
  );
}

export function Th({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return (
    <th
      className={`px-5 py-2.5 text-left font-medium first:pl-5 border-y border-border ${className}`.trim()}
    >
      {children}
    </th>
  );
}

export function Tr({ children }: { children: ReactNode }) {
  return <tr className="border-b border-border last:border-b-0 hover:bg-surface-raised/40">{children}</tr>;
}

export function Td({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return <td className={`px-5 py-3.5 align-middle ${className}`.trim()}>{children}</td>;
}
