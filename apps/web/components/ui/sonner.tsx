"use client"

import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, AlertCircleIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

/**
 * Toasts on glass-strong. Success is white (gold is for confirmed money only, and a toast is never that);
 * errors are red with an icon; warnings are attention, white with an icon (no amber).
 */
const Toaster = ({ ...props }: ToasterProps) => {
  const { resolvedTheme } = useTheme()

  return (
    <Sonner
      theme={(resolvedTheme === "light" ? "light" : "dark") as ToasterProps["theme"]}
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-[18px]" aria-hidden />,
        info: <InfoIcon className="size-[18px]" aria-hidden />,
        warning: <AlertCircleIcon className="size-[18px]" aria-hidden />,
        error: <OctagonXIcon className="size-[18px] text-danger" aria-hidden />,
        loading: <Loader2Icon className="size-[18px] animate-spin" aria-hidden />,
      }}
      style={
        {
          "--normal-bg": "var(--glass-strong)",
          "--normal-text": "var(--text)",
          "--normal-border": "var(--glass-border)",
          "--success-bg": "var(--glass-strong)",
          "--success-text": "var(--text)",
          "--success-border": "var(--glass-border)",
          "--error-bg": "var(--glass-strong)",
          "--error-text": "var(--text)",
          "--error-border": "color-mix(in srgb, var(--danger) 55%, transparent)",
          "--border-radius": "16px",
          "--width": "min(380px, calc(100vw - 32px))",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast q-toast",
          title: "text-ui font-medium",
          description: "text-small text-ink-2",
          actionButton: "rounded-chip!",
          cancelButton: "rounded-chip!",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
