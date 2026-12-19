"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Toggle as TogglePrimitive } from "radix-ui"

const toggleVariants = cva(
  "group/toggle inline-flex items-center justify-center gap-1.5 rounded-chip text-ui font-medium whitespace-nowrap text-ink-2 transition-[color,background-color,box-shadow] duration-(--dur-ui) ease-q hover:text-ink disabled:pointer-events-none disabled:opacity-45 aria-invalid:text-danger data-[state=on]:bg-glass-strong data-[state=on]:text-ink data-[state=on]:shadow-[var(--glass-rim),0_1px_2px_rgba(0,0,0,0.3)] [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-transparent hover:bg-glass",
        outline: "border border-stroke bg-transparent hover:border-stroke-strong data-[state=on]:border-stroke-strong",
      },
      size: {
        default: "h-9 min-w-9 px-3",
        sm: "h-8 min-w-8 px-2.5 text-small [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-10 min-w-10 px-3.5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Toggle({
  className,
  variant = "default",
  size = "default",
  ...props
}: React.ComponentProps<typeof TogglePrimitive.Root> &
  VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive.Root
      data-slot="toggle"
      className={cn(toggleVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Toggle, toggleVariants }
