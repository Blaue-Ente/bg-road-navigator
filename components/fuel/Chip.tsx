/** A pill the fuel page uses for filters and for the order of the list. */
export function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-11 rounded-full px-4 text-sm font-medium ${
        active
          ? "bg-[var(--waze-accent)] text-white"
          : "bg-[var(--waze-surface-elevated)] text-[var(--waze-text)] ring-1 ring-[var(--waze-border)]"
      }`}
    >
      {children}
    </button>
  );
}
