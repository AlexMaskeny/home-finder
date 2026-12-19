"use client";

import { useState } from "react";
import { factsLine } from "@/lib/zillow/format";
import { SAMPLE_DETAILS, SAMPLE_RESULT } from "@/lib/zillow/sample";
import {
  HOME_DETAILS_META_KEY,
  type HomeSummary,
  isHomesResult,
  isProperty,
  isPropertyResult,
  type Property,
} from "@/lib/zillow/schema";
import { HomeDetail } from "./components/home-detail";
import { ExternalLink, Eyebrow, FOCUS_RING, Photo } from "./components/ui";
import { requestDisplayMode, useMcpApp } from "./hooks/use-mcp-app";

/**
 * The widget rendered for the `show_homes` tool (see app/mcp/route.ts).
 *
 * Inline, in the chat, it's the list of homes the model picked: photo, price,
 * facts, address and the model's note. Opening a home asks ChatGPT for
 * fullscreen, which ChatGPT presents as a panel beside the chat.
 *
 * ChatGPT moves this one widget into the panel: it isn't in the chat while
 * the panel is open. So the panel never shows a home alone. The list comes
 * along as a strip of homes above the details, and the user moves between
 * homes without closing anything. Closing the panel puts the list back in
 * the chat.
 */
export default function HomesWidget() {
  const {
    app,
    embedded,
    isConnected,
    error,
    hostContext,
    toolInput,
    toolInputPartial,
    toolResult,
    toolCancelled,
  } = useMcpApp();

  const [selected, setSelected] = useState(0);
  // Only used where the host has no fullscreen: the details then open in place.
  const [openInPlace, setOpenInPlace] = useState(false);
  // Details fetched by the widget itself, for homes that came without them.
  const [fetched, setFetched] = useState<Record<number, Property | "loading" | "failed">>({});

  const fromTool = isHomesResult(toolResult?.structuredContent)
    ? toolResult.structuredContent
    : null;
  // Opened directly in a browser tab there is no host and no tool result:
  // show made-up homes, as a preview while developing.
  const result = fromTool ?? (embedded ? null : SAMPLE_RESULT);
  const sent = fromTool ? sentDetails(toolResult?._meta) : embedded ? [] : SAMPLE_DETAILS;

  const isFullscreen = hostContext?.displayMode === "fullscreen";
  const canFullscreen = hostContext?.availableDisplayModes?.includes("fullscreen") ?? false;

  if (!result || result.homes.length === 0) {
    // A failed tool call (e.g. no SerpApi key) arrives as an `isError` result.
    const toolError = toolResult?.isError
      ? (firstText(toolResult.content) ?? "The homes couldn't be loaded.")
      : undefined;
    const pending = homeCount(toolInput?.homes) ?? homeCount(toolInputPartial?.homes);
    return (
      <main className="flex w-full flex-col gap-1 p-4">
        <Eyebrow>Zillow</Eyebrow>
        <p
          role={toolError || error ? "alert" : "status"}
          className={`text-base ${toolError || error ? "text-text-danger" : "text-text-secondary"}`}
        >
          {toolError ??
            (result
              ? "There are no homes to show."
              : placeholder({ isConnected, error, toolCancelled, pending }))}
        </p>
      </main>
    );
  }

  const { homes } = result;
  const title = result.title ?? (homes.length === 1 ? "1 home" : `${homes.length} homes`);
  const current = Math.min(selected, homes.length - 1);

  /** The full details of a home: sent with the list, or fetched since. */
  function detailsOf(index: number): Property | undefined {
    const candidate = sent[index];
    if (isProperty(candidate) && isSameHome(candidate, homes[index])) return candidate;
    const loaded = fetched[index];
    return typeof loaded === "object" ? loaded : undefined;
  }

  /**
   * The details normally arrive with the list, in the tool result's `_meta`.
   * If they didn't, ask the server for this one home through ChatGPT.
   */
  async function loadDetails(index: number) {
    if (detailsOf(index) || fetched[index]) return;
    const home = homes[index];
    const args = home.zpid
      ? { zpid: home.zpid }
      : home.lotId !== undefined
        ? { lot_id: home.lotId }
        : undefined;
    const settle = (value: Property | "loading" | "failed") =>
      setFetched((previous) => ({ ...previous, [index]: value }));

    if (!app || !args || !app.getHostCapabilities()?.serverTools) return settle("failed");
    settle("loading");
    try {
      const response = await app.callServerTool({ name: "get_property", arguments: args });
      const found =
        !response.isError && isPropertyResult(response.structuredContent)
          ? response.structuredContent.property
          : undefined;
      settle(found ?? "failed");
    } catch (e) {
      console.warn("[mcp-app] get_property failed", e);
      settle("failed");
    }
  }

  function show(index: number) {
    setSelected(index);
    void loadDetails(index);

    // Tell the model what the user is looking at, so a follow-up such as
    // "what are the HOA fees?" has context.
    const home = homes[index];
    if (app?.getHostCapabilities()?.updateModelContext) {
      const id = home.zpid ? ` (zpid ${home.zpid})` : home.lotId ? ` (lot_id ${home.lotId})` : "";
      app
        .updateModelContext({
          content: [
            {
              type: "text",
              text: `The user opened the details of ${fullAddress(home)}${id}, home ${index + 1} of ${homes.length} in the list.`,
            },
          ],
        })
        .catch((e) => console.warn("[mcp-app] updateModelContext failed", e));
    }
  }

  async function open(index: number) {
    show(index);
    const mode = canFullscreen ? await requestDisplayMode("fullscreen") : undefined;
    if (mode !== "fullscreen") setOpenInPlace(true);
  }

  function close() {
    setOpenInPlace(false);
    if (isFullscreen) void requestDisplayMode("inline");
  }

  // The display mode is the source of truth: whenever ChatGPT shows this
  // widget in fullscreen it's the detail view, and when the user leaves
  // fullscreen (with our button or ChatGPT's own controls) it's the list.
  if (isFullscreen || openInPlace) {
    return (
      <main className="mx-auto flex w-full max-w-7xl flex-col gap-4 p-4 pb-24">
        <div className="flex items-center justify-between gap-3">
          {/* Move focus here when the view opens, for keyboard and screen reader users. */}
          <h1
            ref={focusOnMount}
            tabIndex={-1}
            className="min-w-0 truncate text-base font-semibold text-text-primary focus:outline-none"
          >
            {title}
          </h1>
          <button
            type="button"
            onClick={close}
            className={`min-h-9 shrink-0 rounded-md border border-border-primary px-3 text-sm font-medium text-text-primary transition-colors hover:bg-background-secondary ${FOCUS_RING}`}
          >
            {isFullscreen ? "Close" : "Back to list"}
          </button>
        </div>

        {/* A strip above the details in a narrow panel, a column beside them when there's room. */}
        <div
          className={
            homes.length > 1
              ? "grid gap-4 min-[900px]:grid-cols-[17rem_minmax(0,1fr)] min-[900px]:items-start min-[900px]:gap-6"
              : undefined
          }
        >
          {homes.length > 1 && <HomeSwitcher homes={homes} selected={current} onSelect={show} />}
          <HomeDetail
            key={current}
            home={homes[current]}
            details={detailsOf(current)}
            loading={fetched[current] === "loading"}
          />
        </div>
      </main>
    );
  }

  return (
    <main className="flex w-full flex-col gap-3 p-4">
      <header className="flex flex-col gap-0.5">
        <Eyebrow>Zillow</Eyebrow>
        <h1 className="text-base font-semibold text-text-primary">{title}</h1>
      </header>
      <ul className="flex flex-col gap-2">
        {homes.map((home, index) => (
          <HomeRow key={index} home={home} onOpen={() => open(index)} />
        ))}
      </ul>
      <p className="text-xs text-text-tertiary">
        Listing information from Zillow. Open a home for its photos and details.
      </p>
    </main>
  );
}

// ---------------------------------------------------------------------------
// Inline: one row per home
// ---------------------------------------------------------------------------

/**
 * The whole row opens the home: the button's hit area is stretched over the
 * row, and the Zillow link sits above it.
 */
function HomeRow({ home, onOpen }: { home: HomeSummary; onOpen: () => void }) {
  const facts = [factsLine(home), home.homeType].filter(Boolean).join(" · ");
  return (
    <li className="relative flex gap-3 rounded-lg border border-border-secondary p-2 transition-colors hover:bg-background-secondary has-[button:focus-visible]:ring-2 has-[button:focus-visible]:ring-ring-primary">
      <div className="aspect-[4/3] w-28 shrink-0 self-start overflow-hidden rounded-md min-[520px]:w-40">
        <Photo src={home.photo} alt="" eager />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 py-0.5">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-base font-semibold text-text-primary">
            {home.price ?? "Price not listed"}
          </span>
          {home.status && <span className="text-xs text-text-tertiary">{home.status}</span>}
        </p>
        {facts && <p className="text-sm text-text-primary">{facts}</p>}
        <p className="text-sm text-text-secondary">
          {home.name && home.name !== home.addressLine1 ? `${home.name} · ` : ""}
          {fullAddress(home)}
        </p>
        {home.note && <p className="pt-0.5 text-sm text-text-primary">{home.note}</p>}
        <p className="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-1.5 text-sm">
          <button
            type="button"
            onClick={onOpen}
            aria-label={`Photos and details of ${home.addressLine1}`}
            className="font-medium text-text-primary underline underline-offset-2 after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
          >
            Photos and details
          </button>
          <ExternalLink href={home.zillowUrl} className="relative z-10 text-text-secondary">
            Zillow
          </ExternalLink>
        </p>
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Fullscreen: the list, kept beside the details
// ---------------------------------------------------------------------------

function HomeSwitcher({
  homes,
  selected,
  onSelect,
}: {
  homes: HomeSummary[];
  selected: number;
  onSelect: (index: number) => void;
}) {
  return (
    <nav aria-label="Homes in this list" className="min-w-0 min-[900px]:sticky min-[900px]:top-4">
      <ul className="flex gap-2 overflow-x-auto p-1 [scrollbar-width:thin] min-[900px]:flex-col min-[900px]:overflow-visible">
        {homes.map((home, index) => (
          <li
            key={index}
            // Bring the open home into view when the strip is longer than the panel is wide.
            ref={index === selected ? scrollIntoView : undefined}
            className="w-36 shrink-0 min-[900px]:w-auto"
          >
            <button
              type="button"
              onClick={() => onSelect(index)}
              aria-current={index === selected ? "true" : undefined}
              className={`flex w-full flex-col gap-1.5 rounded-lg border p-1.5 text-left transition-colors min-[900px]:flex-row min-[900px]:items-center min-[900px]:gap-3 ${FOCUS_RING} ${
                index === selected
                  ? "border-text-primary bg-background-secondary"
                  : "border-border-secondary hover:bg-background-secondary"
              }`}
            >
              <span className="block aspect-[3/2] w-full shrink-0 overflow-hidden rounded-md min-[900px]:w-20">
                <Photo src={home.photo} alt="" />
              </span>
              <span className="flex min-w-0 flex-col px-0.5">
                <span className="truncate text-sm font-semibold text-text-primary">
                  {home.price ?? home.status ?? "Home"}
                </span>
                <span className="truncate text-xs text-text-secondary">{home.addressLine1}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function scrollIntoView(element: HTMLElement | null) {
  element?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function focusOnMount(element: HTMLElement | null) {
  element?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------------------
// Small pieces
// ---------------------------------------------------------------------------

function fullAddress(home: HomeSummary): string {
  return [home.addressLine1, home.addressLine2].filter(Boolean).join(", ");
}

function isSameHome(property: Property, home: HomeSummary): boolean {
  return property.zpid === home.zpid && property.lotId === home.lotId;
}

/** The homes' full details, which the server sends for the widget alone. */
function sentDetails(meta: unknown): unknown[] {
  const list = (meta as Record<string, unknown> | undefined)?.[HOME_DETAILS_META_KEY];
  return Array.isArray(list) ? list : [];
}

function homeCount(value: unknown): number | undefined {
  return Array.isArray(value) && value.length > 0 ? value.length : undefined;
}

function placeholder(s: {
  isConnected: boolean;
  error: Error | null;
  toolCancelled: boolean;
  pending: number | undefined;
}): string {
  if (s.error) return `Couldn't connect to ChatGPT: ${s.error.message}`;
  if (s.toolCancelled) return "The homes weren't loaded.";
  if (s.pending) return s.pending === 1 ? "Loading the home…" : `Loading ${s.pending} homes…`;
  if (!s.isConnected) return "Connecting…";
  return "Loading homes…";
}

function firstText(content: ReadonlyArray<{ type: string }> | undefined): string | undefined {
  const block = content?.find((c): c is { type: "text"; text: string } => c.type === "text");
  return block?.text;
}
