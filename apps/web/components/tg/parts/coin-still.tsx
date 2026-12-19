"use client";

// The coin in the Mini App: stills only, no WebGL and no 3D library under /tg (.loop/web/miniapp-spec.md §2.9).
//   gate  the chrome Qaqpa coin, closed (/coin/turn-00.png), for the intro and the outside page
//   open  the gate opened: the last frame of the CSS spinner's strip (/coin/coin-open@2x.webp), for "You're in"
// Chrome, never gold: the gate coin is the mark, not money.

import { cn } from "@/lib/utils";

const OPEN_FRAMES = 16;

export function CoinStill({ size, open = false, className }: { size: number; open?: boolean; className?: string }) {
  if (open) {
    return (
      <span
        aria-hidden
        className={cn("block shrink-0 bg-no-repeat", className)}
        style={{
          width: size,
          height: size,
          backgroundImage: "url(/coin/coin-open@2x.webp)",
          backgroundSize: `${OPEN_FRAMES * 100}% 100%`,
          backgroundPosition: "100% 0",
        }}
      />
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a fixed still; next/image would add a loader for one 512 px png
    <img
      src="/coin/turn-00.png"
      alt=""
      width={size}
      height={size}
      draggable={false}
      className={cn("pointer-events-none shrink-0 scale-[1.095] select-none", className)}
      style={{ width: size, height: size }}
    />
  );
}
