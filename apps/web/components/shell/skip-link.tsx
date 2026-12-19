"use client";

/**
 * "Skip to content", the first tab stop on every page. It goes to #main, or to the first <main> (or <h1>)
 * when a page has no #main, and moves focus there, not just the scroll position.
 */
export function SkipLink({ label }: { label: string }) {
  return (
    <a
      href="#main"
      className="skip-link"
      onClick={(e) => {
        const el = document.getElementById("main") ?? document.querySelector("main") ?? document.querySelector("h1");
        if (!(el instanceof HTMLElement)) return;
        e.preventDefault();
        if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
        el.focus({ preventScroll: true });
        el.scrollIntoView({ block: "start" });
      }}
    >
      {label}
    </a>
  );
}
