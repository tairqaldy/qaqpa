import { cn } from "@/lib/utils";

const WIDTH = {
  landing: "max-w-landing",
  read: "max-w-read",
  pay: "max-w-pay",
  dash: "max-w-dash",
} as const;

/**
 * A section of a public page with the contract's rhythm: 128 px between sections on desktop, 80 on
 * mobile (--section-y), 48 / 32 inside (--section-gap). Label (sentence case), display-2 title, lead.
 *   <Section id="how" label="How it works" title="Request → Pay → You're in" lead="…">…</Section>
 * `width`: landing 1200 (default), read 680, pay 560, dash 1120. `align="center"` centres the heading.
 * `divider` draws a hairline above the section. `labelledBy` names the section by a heading the caller renders
 * itself (when it passes no `title`), e.g. labelledBy="faq-title".
 */
export function Section({
  id,
  label,
  title,
  lead,
  width = "landing",
  align = "start",
  divider = false,
  labelledBy,
  as: Tag = "section",
  className,
  headClassName,
  children,
}: {
  id?: string;
  label?: React.ReactNode;
  title?: React.ReactNode;
  lead?: React.ReactNode;
  width?: keyof typeof WIDTH;
  align?: "start" | "center";
  divider?: boolean;
  labelledBy?: string;
  as?: "section" | "div" | "footer" | "aside";
  className?: string;
  headClassName?: string;
  children?: React.ReactNode;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <Tag
      id={id}
      aria-labelledby={labelledBy ?? (title && headingId ? headingId : undefined)}
      className={cn("section-y scroll-mt-20 px-4 sm:px-6", divider && "border-t border-stroke", className)}
    >
      <div className={cn("mx-auto grid w-full section-gap", WIDTH[width])}>
        {(label || title || lead) && (
          <header className={cn("grid max-w-[44rem] gap-3", align === "center" && "mx-auto justify-items-center text-center", headClassName)}>
            {label && <p className="text-label">{label}</p>}
            {title && (
              <h2 id={headingId} className="text-display-2">
                {title}
              </h2>
            )}
            {lead && <p className="prose-width text-lead">{lead}</p>}
          </header>
        )}
        {children}
      </div>
    </Tag>
  );
}
