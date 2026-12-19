import { AlertCircle } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * The error under a form field (contract: red text with an icon, tied to the field). Give it an id and
 * point the input's aria-describedby at it, with aria-invalid on the input:
 *   <Input aria-invalid aria-describedby="price-error" />  <FieldError id="price-error">Enter a price above 0.</FieldError>
 * Renders nothing without children, so it can stay in the tree. role="alert" reads it out when it appears.
 */
function FieldError({ id, children, className }: { id: string; children?: React.ReactNode; className?: string }) {
  if (!children) return null
  return (
    <p id={id} role="alert" data-slot="field-error" className={cn("flex items-start gap-1.5 text-small text-danger", className)}>
      <AlertCircle className="mt-[0.2em] size-3.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  )
}

export { FieldError }
