// Compact Win95 status chip for Initiatives. Parallel to TaskStatusBadge.
// Initiative status set is smaller than Task's: open / done / archived.

type Props = {
  status: string;
};

const LABEL: Record<string, string> = {
  open: "Aberta",
  done: "Concluída",
  archived: "Arquivada",
};

const TONE: Record<string, string> = {
  open: "bg-surface-raised text-text-primary border-border-darker",
  done: "bg-success text-accent-text border-border-darker",
  archived: "bg-surface text-text-disabled border-border-dark",
};

export function InitiativeStatusBadge({ status }: Props) {
  const tone = TONE[status] ?? TONE.open;
  const label = LABEL[status] ?? status;
  return (
    <span
      className={`inline-block px-1.5 py-0.5 text-[10px] font-bold border ${tone}`}
    >
      {label}
    </span>
  );
}
