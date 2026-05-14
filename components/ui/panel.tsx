import type { HTMLAttributes, ReactNode } from "react";
import { TitleBar } from "@/components/ui/title-bar";

type Props = HTMLAttributes<HTMLDivElement> & {
  title?: string;
  children: ReactNode;
};

const frame =
  "bg-surface text-text-primary " +
  "border-2 border-t-border-light border-l-border-light border-r-border-dark border-b-border-dark " +
  "outline outline-1 outline-border-darker";

export function Panel({ title, children, className = "", ...rest }: Props) {
  return (
    <div {...rest} className={`${frame} ${className}`.trim()}>
      {title && <TitleBar>{title}</TitleBar>}
      <div className="p-3">{children}</div>
    </div>
  );
}
