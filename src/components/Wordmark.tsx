import { cn } from "@/lib/cn";

type Props = { size?: "sm" | "md" | "lg"; className?: string };

const sizes = {
  sm: "text-2xl",
  md: "text-4xl",
  lg: "text-6xl md:text-7xl",
} as const;

/** EVENTFLIX wordmark: kasavu gold in Bebas Neue with a thin kasavu-border stripe under it. */
export function Wordmark({ size = "md", className }: Props) {
  return (
    <span className={cn("inline-flex flex-col leading-none", className)} aria-label="Eventflix">
      <span aria-hidden className={cn("font-display text-accent tracking-[0.06em]", sizes[size])}>
        EVENTFLIX
      </span>
      <span aria-hidden className="mt-1 flex flex-col gap-[2px]">
        <span className="bg-accent h-[2px] w-full" />
        <span className="bg-primary h-px w-full" />
      </span>
    </span>
  );
}
