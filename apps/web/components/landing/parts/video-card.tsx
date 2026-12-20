"use client";

// A video on the landing that costs nothing until it is asked for: a poster still with a play pill (its word and the
// running time) in the bottom-left corner, so the pill never covers what the poster shows. The <video> mounts on the
// first press and starts at once (that press is the user gesture browsers want before playing with sound), with the
// browser's own controls from then on. Nothing autoplays, and starting one video pauses any other on the page.

import { useState } from "react";
import { Play } from "lucide-react";
import { cn } from "@/lib/utils";

export function VideoCard({
  src,
  poster,
  ratio,
  playLabel,
  cta,
  length,
  muted = false,
  className,
}: {
  src: string;
  poster: string;
  /** CSS aspect-ratio of the video, e.g. "16 / 9". */
  ratio: string;
  /** The button's accessible name, e.g. "Play the 60-second film (with sound)". */
  playLabel: string;
  /** The pill's visible word, e.g. "Play". */
  cta: string;
  /** Running time shown on the poster, e.g. "0:58". */
  length: string;
  /** For a video with no sound track. */
  muted?: boolean;
  className?: string;
}) {
  const [playing, setPlaying] = useState(false);
  return (
    <div
      className={cn("relative w-full overflow-hidden rounded-card border border-stroke bg-black shadow-2xl", className)}
      style={{ aspectRatio: ratio }}
    >
      {playing ? (
        <video
          src={src}
          poster={poster}
          controls
          autoPlay
          playsInline
          muted={muted}
          preload="auto"
          onPlay={(e) => {
            for (const v of document.querySelectorAll("video")) if (v !== e.currentTarget) v.pause();
          }}
          className="absolute inset-0 size-full"
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          aria-label={playLabel}
          className="group absolute inset-0 size-full cursor-pointer"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- a fixed poster still; next/image would add a loader for one frame */}
          <img
            src={poster}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-[1.02] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          />
          <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/0 to-black/0 transition-opacity duration-300 group-hover:opacity-70" />
          <span
            aria-hidden
            className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-2 rounded-full bg-white py-1.5 pr-3 pl-1.5 text-black shadow-xl transition-transform duration-200 group-hover:scale-[1.03] group-active:scale-95 motion-reduce:transition-none sm:bottom-5 sm:left-5 sm:gap-2.5 sm:py-2.5 sm:pr-4 sm:pl-2.5"
          >
            <span className="grid size-7 place-items-center rounded-full bg-black text-white sm:size-10">
              <Play className="ml-0.5 size-3.5 fill-current sm:size-[18px]" />
            </span>
            <span className="text-small font-medium sm:text-body">{cta}</span>
            <span className="text-small text-black/60 tabular-nums">{length}</span>
          </span>
        </button>
      )}
    </div>
  );
}
