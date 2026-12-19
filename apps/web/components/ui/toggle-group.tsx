"use client"

import * as React from "react"
import { type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui"

import { toggleVariants } from "@/components/ui/toggle"

/**
 * A segmented control: one glass track, the chosen item lifts. Both `default` and `outline` render
 * the same control (outline is kept for older page files). The track is 44 px tall on mobile.
 */
const ToggleGroupContext = React.createContext<
  VariantProps<typeof toggleVariants> & {
    orientation?: "horizontal" | "vertical"
  }
>({
  size: "default",
  variant: "default",
  orientation: "horizontal",
})

function ToggleGroup({
  className,
  variant,
  size,
  spacing,
  orientation = "horizontal",
  children,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Root> &
  VariantProps<typeof toggleVariants> & {
    /** Ignored: the segmented control has a fixed 4 px gap. Kept for older callers. */
    spacing?: number
    orientation?: "horizontal" | "vertical"
  }) {
  void spacing
  return (
    <ToggleGroupPrimitive.Root
      data-slot="toggle-group"
      data-variant={variant}
      data-size={size}
      data-orientation={orientation}
      className={cn(
        "group/toggle-group glass flex w-fit flex-row items-center gap-1 rounded-control p-1 data-vertical:flex-col data-vertical:items-stretch",
        className
      )}
      {...props}
    >
      <ToggleGroupContext.Provider value={{ variant, size, orientation }}>
        {children}
      </ToggleGroupContext.Provider>
    </ToggleGroupPrimitive.Root>
  )
}

function ToggleGroupItem({
  className,
  children,
  size = "default",
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Item> &
  // Items inside a group always use the segmented style, so there is no variant prop.
  Omit<VariantProps<typeof toggleVariants>, "variant">) {
  const context = React.useContext(ToggleGroupContext)

  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      data-variant="default"
      data-size={context.size || size}
      className={cn(
        "shrink-0 focus-visible:z-10",
        toggleVariants({ variant: "default", size: context.size || size }),
        className
      )}
      {...props}
    >
      {children}
    </ToggleGroupPrimitive.Item>
  )
}

export { ToggleGroup, ToggleGroupItem }
