import type { ButtonHTMLAttributes } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement>;

const base =
  "inline-flex items-center justify-center min-w-[75px] px-3 py-1 " +
  "bg-surface-raised text-text-primary " +
  "border-2 border-t-border-light border-l-border-light border-r-border-dark border-b-border-dark " +
  "outline outline-1 outline-border-darker " +
  "active:border-t-border-dark active:border-l-border-dark active:border-r-border-light active:border-b-border-light " +
  "disabled:text-text-disabled disabled:cursor-not-allowed " +
  "focus:outline-1 focus:outline-dotted focus:outline-text-primary";

export function Button({ className = "", ...props }: Props) {
  return <button {...props} className={`${base} ${className}`.trim()} />;
}
