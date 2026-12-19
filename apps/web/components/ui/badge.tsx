import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

/**
 * Small label. The four contract styles: neutral (outline), live, confirmed (gold: confirmed money only),
 * problem (red outline). For pass and deal states use <StatusChip>, which picks the words and style.
 * `default`, `secondary`, `outline` and `destructive` are kept for older page files.
 */
const badgeVariants = cva(
  "group/badge inline-flex h-7 w-fit shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-full border px-2.5 text-label leading-none whitespace-nowrap transition-colors duration-(--dur-ui) [&>svg]:pointer-events-none [&>svg]:size-3.5",
  {
    variants: {
      variant: {
        neutral: "border-stroke-strong text-ink-2",
        live: "border-stroke-strong bg-glass-strong text-ink",
        confirmed: "border-gold/45 bg-gold-soft text-gold-ink",
        problem: "border-danger/55 text-danger",
        default: "border-transparent bg-ink text-ink-inverse",
        secondary: "border-(--glass-border) bg-glass-strong text-ink",
        outline: "border-stroke-strong text-ink-2",
        destructive: "border-danger/55 text-danger",
        ghost: "border-transparent text-ink-2",
        link: "border-transparent px-0 text-ink underline underline-offset-4",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
)

function Badge({
  className,
  variant = "neutral",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
