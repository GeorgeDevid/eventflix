import { cn } from "@/lib/cn";

/** Shimmer placeholder used instead of spinners while rows load. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        "animate-shimmer rounded-tile bg-surface",
        "bg-[linear-gradient(90deg,transparent_0%,rgba(255,255,255,0.06)_50%,transparent_100%)] bg-[length:400px_100%] bg-no-repeat",
        className,
      )}
    />
  );
}

export function RowSkeleton({ tiles = 6 }: { tiles?: number }) {
  return (
    <div className="space-y-3 px-4 md:px-12" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-6 w-48" />
      <div className="flex gap-2 overflow-hidden">
        {Array.from({ length: tiles }, (_, i) => (
          <Skeleton
            key={i}
            className="aspect-video w-[40%] shrink-0 sm:w-[30%] lg:w-[calc((100%-2.5rem)/6)]"
          />
        ))}
      </div>
    </div>
  );
}
