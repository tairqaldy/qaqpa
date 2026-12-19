"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Accordion as AccordionPrimitive } from "radix-ui"
import { ChevronDownIcon } from "lucide-react"

function Accordion({
  className,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Root>) {
  return (
    <AccordionPrimitive.Root
      data-slot="accordion"
      className={cn("flex w-full flex-col", className)}
      {...props}
    />
  )
}

function AccordionItem({
  className,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Item>) {
  return (
    <AccordionPrimitive.Item
      data-slot="accordion-item"
      className={cn("border-b border-stroke last:border-b-0", className)}
      {...props}
    />
  )
}

function AccordionTrigger({
  className,
  children,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Trigger>) {
  return (
    <AccordionPrimitive.Header className="flex">
      <AccordionPrimitive.Trigger
        data-slot="accordion-trigger"
        className={cn(
          "group/accordion-trigger flex min-h-14 flex-1 items-center justify-between gap-4 rounded-chip py-3 text-left text-base leading-snug font-medium tracking-[-0.01em] text-ink transition-colors duration-(--dur-ui) hover:text-ink disabled:pointer-events-none disabled:opacity-45",
          className
        )}
        {...props}
      >
        {children}
        <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full border border-stroke text-ink-2 transition-[transform,border-color,color] duration-(--dur-ui) ease-q group-hover/accordion-trigger:border-stroke-strong group-hover/accordion-trigger:text-ink group-aria-expanded/accordion-trigger:rotate-180">
          <ChevronDownIcon className="size-4" />
        </span>
      </AccordionPrimitive.Trigger>
    </AccordionPrimitive.Header>
  )
}

function AccordionContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Content>) {
  return (
    <AccordionPrimitive.Content
      data-slot="accordion-content"
      className="overflow-hidden text-body text-ink-2 data-open:animate-accordion-down data-closed:animate-accordion-up"
      {...props}
    >
      <div
        className={cn(
          "max-w-[64ch] pt-0 pr-11 pb-5 text-pretty [&_a]:text-ink [&_a]:underline [&_a]:decoration-stroke-strong [&_a]:underline-offset-4 [&_a]:hover:decoration-ink [&_p:not(:last-child)]:mb-3",
          className
        )}
      >
        {children}
      </div>
    </AccordionPrimitive.Content>
  )
}

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent }
