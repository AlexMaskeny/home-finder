"use client";

// Photos are hotlinked from Zillow's image CDN and the widget runs on
// ChatGPT's sandbox origin, so plain <img> is used instead of next/image.
/* eslint-disable @next/next/no-img-element */

import { useState, type ReactNode } from "react";

export const FOCUS_RING =
  "focus-visible:ring-2 focus-visible:ring-ring-primary focus-visible:outline-none";

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="text-xs font-medium tracking-wide text-text-tertiary uppercase">{children}</p>
  );
}

/**
 * A link that leaves the widget. The sandboxed iframe can't navigate, so
 * McpAppShell hands the click to ChatGPT, which opens it for the user.
 */
export function ExternalLink({
  href,
  className = "",
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={`rounded-sm underline underline-offset-2 ${FOCUS_RING} ${className}`}
    >
      {children}
      <span aria-hidden="true"> ↗</span>
    </a>
  );
}

/**
 * A listing photo that covers its box (or fits inside it, for drawings). Listings without photos, and photos
 * that fail to load (a delisted home, a blocked origin), show a house instead
 * of a broken image.
 */
export function Photo({
  src,
  alt,
  eager = false,
  contain = false,
}: {
  src: string | undefined;
  alt: string;
  eager?: boolean;
  contain?: boolean;
}) {
  const [failedSrc, setFailedSrc] = useState<string>();
  if (!src || failedSrc === src) {
    return (
      <span
        role={alt ? "img" : undefined}
        aria-label={alt ? `${alt} (no photo available)` : undefined}
        aria-hidden={alt ? undefined : true}
        className="flex size-full items-center justify-center bg-background-secondary text-text-tertiary"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-1/4 max-h-12 min-h-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-5.5h4V20" />
        </svg>
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      onError={() => setFailedSrc(src)}
      className={`size-full ${contain ? "bg-white object-contain" : "object-cover"}`}
    />
  );
}
