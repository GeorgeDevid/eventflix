import { cn } from "@/lib/cn";

type Kind = "public" | "private" | "new" | "processing";

const styles: Record<Kind, string> = {
  public: "bg-accent/15 text-accent ring-1 ring-accent/40",
  private: "bg-private/25 text-text ring-1 ring-private/60",
  new: "bg-accent text-bg",
  processing: "bg-surface-raised text-text-muted ring-1 ring-white/10",
};

const labels: Record<Kind, string> = {
  public: "Public",
  private: "Private",
  new: "New",
  processing: "Processing",
};

function LockIcon() {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="size-3" fill="currentColor">
      <path d="M4 7V5a4 4 0 1 1 8 0v2h.5A1.5 1.5 0 0 1 14 8.5v5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 13.5v-5A1.5 1.5 0 0 1 3.5 7H4Zm2 0h4V5a2 2 0 1 0-4 0v2Z" />
    </svg>
  );
}

export function Badge({ kind, className }: { kind: Kind; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[11px] font-semibold tracking-wide uppercase",
        styles[kind],
        className,
      )}
    >
      {kind === "private" ? <LockIcon /> : null}
      {labels[kind]}
    </span>
  );
}
