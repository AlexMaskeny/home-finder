import type { McpUiResourceCsp, McpUiResourceMeta } from "@modelcontextprotocol/ext-apps";
import { baseURL } from "@/baseUrl";
import { IMAGE_ORIGINS } from "@/lib/zillow/images";

/**
 * The widget's `ui://` resource URI.
 *
 * ChatGPT treats this as a cache key (it caches resource contents for up to
 * an hour). Bump the version when you make a breaking change to the widget's
 * HTML/JS/CSS contract, and keep old URIs working until it has moved on.
 */
export const WIDGET_URI = "ui://home-finder/homes-v1.html";

// ---------------------------------------------------------------------------
// Content Security Policy
//
// ChatGPT builds the iframe's CSP from this and blocks everything else. Keep
// it to the origins the widget actually uses.
// ---------------------------------------------------------------------------

function widgetCsp(): McpUiResourceCsp {
  // Fetches: RSC payloads for client-side navigation (and your route handlers).
  const connectDomains = [baseURL];
  // `next dev` only: the HMR WebSocket (an http(s) source doesn't cover ws(s)).
  if (process.env.NODE_ENV === "development") {
    connectDomains.push(baseURL.replace(/^http/, "ws"));
  }

  // Scripts, styles and fonts from the Next.js build output, plus the origins
  // Zillow's photos and floor plans are hotlinked from.
  const resourceDomains = [baseURL, ...IMAGE_ORIGINS];

  // No frameDomains (no nested iframes) and no baseUriDomains (no <base>).
  return { connectDomains, resourceDomains };
}

/**
 * Sandbox origin for the widget in ChatGPT (`_meta.ui.domain`): an https
 * origin unique to this app. Optional while developing, required to submit
 * the app.
 */
const CHATGPT_DOMAIN = resolveChatgptDomain(process.env.CHATGPT_WIDGET_DOMAIN);

function resolveChatgptDomain(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const url = URL.canParse(value) ? new URL(value) : undefined;
  if (url?.protocol !== "https:" || url.origin !== value.replace(/\/+$/, "")) {
    throw new Error(`CHATGPT_WIDGET_DOMAIN must be an https origin (got "${value}").`);
  }
  return url.origin;
}

/**
 * Widget metadata, sent both in `resources/list` (so the security policy can
 * be reviewed at connection time) and with the HTML in `resources/read`.
 */
export const widgetMeta: { ui: McpUiResourceMeta } = {
  ui: {
    csp: widgetCsp(),
    prefersBorder: true,
    ...(CHATGPT_DOMAIN ? { domain: CHATGPT_DOMAIN } : {}),
  },
};

// ---------------------------------------------------------------------------
// Widget HTML
// ---------------------------------------------------------------------------

const htmlCache = new Map<string, Promise<string>>();

/**
 * Fetch the server-rendered Next.js page that becomes the widget.
 *
 * The page is static, so in production the HTML is fetched once per server
 * instance. In development it is re-fetched on every read so edits show up.
 */
export function getWidgetHtml(path = "/"): Promise<string> {
  if (process.env.NODE_ENV !== "production") return fetchWidgetHtml(path);

  let cached = htmlCache.get(path);
  if (!cached) {
    cached = fetchWidgetHtml(path);
    htmlCache.set(path, cached);
    cached.catch(() => htmlCache.delete(path));
  }
  return cached;
}

async function fetchWidgetHtml(path: string): Promise<string> {
  const url = new URL(path, baseURL);
  const res = await fetch(url, {
    headers: { accept: "text/html" },
    cache: "no-store",
    // A redirect (e.g. to a login page) means the page isn't publicly reachable.
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
  });
  const contentType = res.headers.get("content-type") ?? "";
  if (!res.ok || !contentType.includes("text/html")) {
    throw new Error(
      `Failed to load widget HTML from ${url} (${res.status} ${res.statusText}, ` +
        `${contentType || "no content-type"}). Check BASE_URL and Vercel Deployment Protection.`,
    );
  }
  return res.text();
}
