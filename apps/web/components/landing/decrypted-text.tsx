"use client";

import { useEffect, useState } from "react";

const GLYPHS = "ABCDEFGHKLMNPRSTUVXZ023456789#%&*+=/";

/**
 * Text that "decrypts" once on load, left to right (idea: React Bits Decrypted Text; our own code).
 * The real text is in the first HTML and is what screen readers get; it also holds the layout, so
 * nothing shifts. No motion with prefers-reduced-motion.
 */
export function DecryptedText({ text, duration = 900 }: { text: string; duration?: number }) {
  const [shown, setShown] = useState<string | null>(null);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const start = performance.now();
    const id = setInterval(() => {
      const done = Math.floor(((performance.now() - start) / duration) * text.length);
      if (done >= text.length) {
        clearInterval(id);
        setShown(null);
        return;
      }
      setShown([...text].map((c, i) => (i < done || /\s/.test(c) ? c : GLYPHS[Math.floor(Math.random() * GLYPHS.length)])).join(""));
    }, 40);
    return () => clearInterval(id);
  }, [text, duration]);

  return (
    <span className="relative inline-block">
      <span className={shown === null ? undefined : "opacity-0"}>{text}</span>
      {shown !== null && (
        <span aria-hidden className="absolute inset-0">
          {shown}
        </span>
      )}
    </span>
  );
}
