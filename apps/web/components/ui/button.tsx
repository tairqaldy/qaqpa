import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

/**
 * One button for the whole app.
 * Variants: primary (chrome white; one per screen), secondary (glass tint, no blur of its own), ghost,
 * destructive (red outline), link. `default` = primary and `outline` = secondary are kept for older files.
 * Sizes: sm 36, md 44 on mobile / 40 on desktop, lg and xl 48 (the primary action on mobile pages).
 * Small sizes keep a 44 px hit area with an invisible ::before.
 * Disabled: a flat surface-3 slab with text-3 (never a dimmed chrome button). Prefer keeping a submit
 * enabled and validating on submit; disable only when the action truly can't run.
 * `loading`: a spinner in place of the leading icon, aria-busy, and clicks (and Enter in a form) ignored,
 * while the button keeps its look and width.
 */
const buttonVariants = cva(
  [
    "group/button relative inline-flex shrink-0 items-center justify-center gap-2 rounded-control border border-transparent font-medium whitespace-nowrap select-none",
    "transition-[background-color,background-image,border-color,color,box-shadow,scale,opacity] duration-(--dur-ui) ease-q",
    "active:not-aria-[haspopup]:not-data-[loading=true]:scale-[0.98] active:duration-(--dur-press)",
    "disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45 data-[loading=true]:cursor-progress",
    "aria-invalid:border-danger",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-[18px]",
  ].join(" "),
  {
    variants: {
      variant: {
        primary:
          "bg-(image:--btn-primary) text-(--btn-primary-ink) shadow-(--btn-primary-rim) hover:bg-(image:--btn-primary-hover) disabled:bg-none disabled:bg-surface-3 disabled:text-ink-3 disabled:opacity-100 disabled:shadow-none",
        secondary:
          "border-(--glass-border) bg-glass-strong text-ink shadow-(--glass-rim) hover:border-stroke-strong hover:bg-[color-mix(in_srgb,var(--glass-strong),var(--text)_6%)] aria-expanded:bg-[color-mix(in_srgb,var(--glass-strong),var(--text)_6%)]",
        ghost: "text-ink-2 hover:bg-glass-strong hover:text-ink aria-expanded:bg-glass-strong aria-expanded:text-ink",
        destructive: "border-danger/55 text-danger hover:bg-danger-soft hover:border-danger",
        link: "h-auto! rounded-chip px-0! text-ink underline decoration-stroke-strong underline-offset-4 hover:decoration-ink",
        // aliases
        default:
          "bg-(image:--btn-primary) text-(--btn-primary-ink) shadow-(--btn-primary-rim) hover:bg-(image:--btn-primary-hover) disabled:bg-none disabled:bg-surface-3 disabled:text-ink-3 disabled:opacity-100 disabled:shadow-none",
        outline:
          "border-(--glass-border) bg-glass-strong text-ink shadow-(--glass-rim) hover:border-stroke-strong hover:bg-[color-mix(in_srgb,var(--glass-strong),var(--text)_6%)] aria-expanded:bg-[color-mix(in_srgb,var(--glass-strong),var(--text)_6%)]",
      },
      size: {
        xs: "h-7 gap-1 rounded-chip px-2 text-label before:absolute before:-inset-x-1 before:-inset-y-2 before:content-[''] [&_svg:not([class*='size-'])]:size-3.5",
        sm: "h-9 gap-1.5 rounded-chip px-3 text-small before:absolute before:-inset-x-1 before:-inset-y-1 before:content-[''] [&_svg:not([class*='size-'])]:size-4",
        default: "h-11 px-4 text-body sm:h-10",
        md: "h-11 px-4 text-body sm:h-10",
        lg: "h-12 px-5 text-body sm:h-11",
        xl: "h-12 px-6 text-base tracking-[-0.01em]",
        icon: "size-11 sm:size-10",
        "icon-xs": "size-7 rounded-chip before:absolute before:-inset-2 before:content-[''] [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-9 rounded-chip before:absolute before:-inset-1 before:content-[''] [&_svg:not([class*='size-'])]:size-4",
        "icon-lg": "size-12",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "primary",
  size = "default",
  asChild = false,
  loading = false,
  children,
  onClick,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
    /** Working: spinner instead of the leading icon, aria-busy, clicks ignored. */
    loading?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"
  const busy = loading && !asChild

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      data-loading={busy || undefined}
      aria-busy={busy || undefined}
      className={cn(buttonVariants({ variant, size, className }), busy && "[&>svg:not([data-spinner])]:hidden")}
      onClick={
        busy
          ? (e: React.MouseEvent<HTMLButtonElement>) => {
              e.preventDefault()
              e.stopPropagation()
            }
          : onClick
      }
      {...props}
    >
      {busy ? (
        <>
          <Loader2 data-spinner className="animate-spin" aria-hidden />
          {children}
        </>
      ) : (
        children
      )}
    </Comp>
  )
}

export { Button, buttonVariants }
