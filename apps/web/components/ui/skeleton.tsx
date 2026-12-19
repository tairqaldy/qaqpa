import { cn } from "@/lib/utils"

/** Placeholder block. Pulses three times, then holds (contract: loops stop after 3). */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden
      className={cn("animate-[q-skel_1.6s_ease-in-out_3] rounded-control bg-glass-strong", className)}
      {...props}
    />
  )
}

export { Skeleton }
