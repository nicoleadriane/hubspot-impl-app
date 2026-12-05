import type { HTMLAttributes, ReactNode } from "react";

type Props = Omit<HTMLAttributes<HTMLDivElement>, "title"> & {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
};

/**
 * Card container: white surface, thin border, rounded corners.
 * Optional header with title, short description and actions on the right.
 */
export function Panel({
  title,
  description,
  actions,
  children,
  className = "",
  ...rest
}: Props) {
  return (
    <div
      {...rest}
      className={`bg-surface text-text-primary border border-border rounded-xl ${className}`.trim()}
    >
      {(title || actions) && (
        <div className="flex items-start justify-between gap-4 px-5 pt-4 pb-3 border-b border-border">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-semibold leading-6 truncate">{title}</h2>}
            {description && (
              <p className="mt-0.5 text-[13px] text-text-muted">{description}</p>
            )}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className="p-5">{children}</div>
    </div>
  );
}
