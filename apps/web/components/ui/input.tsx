import * as React from "react"
import { cn } from "@/lib/utils"

/** Solid input (forms sit on solid surfaces). 44 px on mobile, 40 on desktop; 16 px text on mobile stops iOS zoom. */
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-11 w-full min-w-0 rounded-control border border-stroke bg-surface-2 px-3.5 text-base text-ink shadow-[inset_0_1px_0_rgba(0,0,0,0.12)] transition-[border-color,background-color] duration-(--dur-ui) ease-q sm:h-10 sm:text-body",
        "placeholder:text-ink-3 hover:border-stroke-strong focus-visible:border-ink focus-visible:outline-offset-1",
        "file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-ink",
        "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
        "aria-invalid:border-danger aria-invalid:focus-visible:outline-danger",
        className
      )}
      {...props}
    />
  )
}

export { Input }
