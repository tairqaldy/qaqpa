import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

/**
 * tailwind-merge has to know our own utilities from app/globals.css. Without this it reads `text-h1`
 * as a colour and drops it when a later `text-ink-2` arrives (cn("text-h1", "text-ink-2") → "text-ink-2").
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["display-1", "display-2", "h1", "h2", "h3", "lead", "body", "small", "label", "amount-xl", "amount", "mono"],
      radius: ["chip", "control", "card", "hero"],
      container: ["pay", "read", "landing", "dash"],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
