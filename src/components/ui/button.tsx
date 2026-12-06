import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
};

const base =
  "inline-flex items-center justify-center gap-1.5 rounded-lg font-medium " +
  "transition-colors whitespace-nowrap " +
  "disabled:opacity-50 disabled:cursor-not-allowed " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

const variants: Record<Variant, string> = {
  primary: "bg-accent text-accent-text hover:bg-accent-hover",
  secondary:
    "bg-surface text-text-primary border border-border-strong hover:bg-surface-raised",
  ghost: "bg-transparent text-text-primary hover:bg-surface-raised",
  danger: "bg-danger text-accent-text hover:opacity-90",
};

const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px]",
  md: "h-9 px-3.5 text-sm",
};

/** Same look as <Button>, for links (<a>, <Link>) that act as buttons. */
export function buttonClasses({
  variant = "secondary",
  size = "md",
  className = "",
}: { variant?: Variant; size?: Size; className?: string } = {}) {
  return `${base} ${variants[variant]} ${sizes[size]} ${className}`.trim();
}

/**
 * Default is `secondary` so existing call sites keep a neutral look;
 * pass `variant="primary"` for the main action of a screen.
 */
export function Button({
  variant = "secondary",
  size = "md",
  className = "",
  ...props
}: Props) {
  return (
    <button
      {...props}
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`.trim()}
    />
  );
}
