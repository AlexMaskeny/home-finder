"use client";

import { useRef, useState } from "react";
import { FOCUS_RING, Photo } from "./ui";

/**
 * A scroll-snap carousel: swiping and trackpad scrolling are native, and the
 * buttons, thumbnails and arrow keys just scroll it. The current slide is
 * derived from the scroll position, so every way of moving stays in sync.
 */
export function PhotoCarousel({ photos, subject }: { photos: string[]; subject: string }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const many = photos.length > 1;

  function goTo(target: number) {
    const el = scroller.current;
    if (!el) return;
    const next = (target + photos.length) % photos.length;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: next * el.clientWidth, behavior: reduceMotion ? "auto" : "smooth" });
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label={`Photos of ${subject}`}
      className="flex min-w-0 flex-col gap-2"
    >
      <div className="relative overflow-hidden rounded-lg bg-background-secondary">
        <div
          ref={scroller}
          tabIndex={0}
          onScroll={(event) => {
            const el = event.currentTarget;
            if (el.clientWidth > 0) setIndex(Math.round(el.scrollLeft / el.clientWidth));
          }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            goTo(index + (event.key === "ArrowRight" ? 1 : -1));
          }}
          className={`flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${FOCUS_RING}`}
        >
          {photos.map((photo, i) => (
            <div
              key={photo}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${photos.length}`}
              className="aspect-[3/2] w-full shrink-0 snap-center"
            >
              <Photo src={photo} alt={`Photo ${i + 1} of ${subject}`} eager={i === 0} />
            </div>
          ))}
        </div>

        {many && (
          <>
            <CarouselButton label="Previous photo" side="left" onClick={() => goTo(index - 1)} />
            <CarouselButton label="Next photo" side="right" onClick={() => goTo(index + 1)} />
            <p
              aria-live="polite"
              className="absolute right-3 bottom-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white tabular-nums"
            >
              {Math.min(index, photos.length - 1) + 1} / {photos.length}
            </p>
          </>
        )}
      </div>

      {many && (
        <ul className="flex gap-2 overflow-x-auto p-1 [scrollbar-width:thin]">
          {photos.map((photo, i) => (
            <li key={photo} className="w-20 shrink-0">
              <button
                type="button"
                onClick={() => goTo(i)}
                aria-label={`Photo ${i + 1} of ${photos.length}`}
                aria-current={i === index ? "true" : undefined}
                className={`block aspect-[3/2] w-full overflow-hidden rounded-md bg-background-secondary transition-opacity ${FOCUS_RING} ${
                  i === index
                    ? "outline-2 outline-offset-2 outline-text-primary"
                    : "opacity-60 hover:opacity-100"
                }`}
              >
                <Photo src={photo} alt="" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function CarouselButton({
  label,
  side,
  onClick,
}: {
  label: string;
  side: "left" | "right";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`absolute top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none ${
        side === "left" ? "left-3" : "right-3"
      }`}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <path d={side === "left" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
      </svg>
    </button>
  );
}
