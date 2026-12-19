# Home finder

An MCP server for ChatGPT that lets the model search Zillow, read listings in depth, and present homes to the user. Zillow is read through [SerpApi](https://serpapi.com): the [Zillow Search API](https://serpapi.com/zillow-search-api) and the [Zillow Property API](https://serpapi.com/zillow-property-api).

Built on the [MCP Apps Next.js starter](https://github.com/vercel-labs/mcp-apps-nextjs-starter): one Next.js app is both the MCP server (`app/mcp/route.ts`) and the widget (`app/page.tsx`), which ChatGPT renders in a sandboxed iframe.

## Tools

| Tool | Shows UI | What it does |
|---|---|---|
| `search_zillow` | No | Listings for sale, for rent or recently sold in an area, with filters (price, beds, baths, size, home type, year built, HOA, days on Zillow, keywords, sort, page). Returns each listing's `zpid` (or `lot_id` for an apartment building), price, facts, first photo and zillow.com link. |
| `get_property` | No | Everything Zillow has on one property, by `zpid`, `lot_id` or `address`: description, facts and features, price and tax history, schools, HOA, agents, photos, zillow.com link. |
| `show_homes` | Yes | Presents 1 to 10 homes the model picked, each with an optional one-line note. |

The first two are data only, so the model can search and read as much as it needs without putting anything on screen. `show_homes` is the only tool that renders the widget. How the model should combine them (when to search, how many homes to read, what to present) is left to the skill or instructions you give it.

### Where to search

SerpApi's Zillow search has no free-text location. `search_zillow` takes:

- `map_bounds`: a bounding box (`north`, `south`, `east`, `west`) that the model works out for the place the user named, or
- `region_id`: Zillow's ID for a city, neighborhood, ZIP code, county or state (the number before `_rid` in a zillow.com search URL, for example `10221` for Austin, TX). Search results report the `region_id` they are for.

## The widget

`show_homes` renders a list in the chat: one row per home with its first photo, price, beds, baths, size, address and the model's note. Each row links to the listing on Zillow.

"Photos and details" opens the home in ChatGPT's fullscreen mode, which ChatGPT presents as a panel beside the chat. ChatGPT moves the one widget into that panel, so it isn't in the chat while the panel is open. For that reason the panel never shows a home on its own: the list comes along as a strip of homes above the details (a column beside them when the panel is wide), and the user switches homes there. Closing the panel puts the list back in the chat.

The detail view has the photo gallery, key facts, description, open houses, floor plans, facts and features, price and tax history, schools and listing contacts, with links to Zillow throughout. Sections a listing has nothing for are left out.

Data flow for `show_homes`:

- `structuredContent` (the model and the widget read it): one summary per home.
- `_meta["home-finder/details"]` (only the widget reads it): the full details of every home, so opening one is instant and the model's context isn't filled with photo URLs.
- If the details didn't arrive, the widget asks for one home at a time through ChatGPT (`tools/call get_property`).

Photos are hotlinked from Zillow's CDN. The widget's CSP allows `photos.zillowstatic.com` and `www.zillowstatic.com` (`lib/zillow/images.ts`); image URLs on any other host are dropped.

## Getting started

Requires Node.js 22+ and pnpm.

```bash
cp .env.example .env.local   # then set SERPAPI_API_KEY
pnpm install
pnpm dev
```

The MCP endpoint is `http://localhost:3000/mcp`. Opening `http://localhost:3000` in a browser shows the widget with made-up sample homes (`lib/zillow/sample.ts`), which is the quickest way to work on its layout.

Try the tools with MCP Inspector:

```bash
npx @modelcontextprotocol/inspector@latest --cli http://localhost:3000/mcp --transport http --method tools/list
npx @modelcontextprotocol/inspector@latest --cli http://localhost:3000/mcp --transport http \
  --method tools/call --tool-name search_zillow --tool-arg region_id=10221 --tool-arg limit=5
npx @modelcontextprotocol/inspector@latest --cli http://localhost:3000/mcp --transport http \
  --method tools/call --tool-name get_property --tool-arg zpid=<zpid from the search>
```

### Test in ChatGPT

ChatGPT reaches the server from its own infrastructure, so it needs a public HTTPS URL. Use a tunnel (for example `ngrok http 3000`) and set `BASE_URL` in `.env.local`:

```bash
BASE_URL=https://xxxx.ngrok-free.app
```

Restart `pnpm dev`, then add `https://xxxx.ngrok-free.app/mcp` in ChatGPT under [Plugins](https://chatgpt.com/plugins) → **+** → **Add custom MCP server** ([docs](https://developers.openai.com/plugins/deploy/connect-chatgpt)).

In `next dev`, ChatGPT's CSP blocks `eval`, which React uses only for development-time debugging. The widget still works, but Next.js shows a dismissible **1 Issue** toast. Production builds don't use `eval`.

## Deploy

On Vercel, `BASE_URL` is derived from the system environment variables; set `SERPAPI_API_KEY` in the project. Connect ChatGPT to `https://your-app.vercel.app/mcp`.

- **Deployment Protection**: ChatGPT can't load a widget from a protected preview deployment. Test against production, or disable protection for previews.
- **Skew Protection (recommended)**: ChatGPT caches the widget HTML for up to an hour, and that HTML references hashed assets that disappear on the next deploy. Enable Skew Protection and add `*.oaiusercontent.com` under **Allowed Domains for Cross-Site Fetch**.
- **Breaking widget changes**: bump `WIDGET_URI` in `lib/widget.ts`. ChatGPT treats the URI as a cache key.

Self-hosting works too: set `BASE_URL` at build and run time.

## Before you share the URL

- **The endpoint is open.** Anyone who has the `/mcp` URL can call the tools, and every uncached call spends SerpApi credits. To require sign-in, wrap the handler with `withMcpAuth` from `mcp-handler` ([guide](https://github.com/vercel-labs/mcp-handler/blob/main/docs/AUTHORIZATION.md)).
- **SerpApi usage.** Each `search_zillow` and `get_property` call is one SerpApi search. `show_homes` looks up every home it lists, but SerpApi caches identical requests for an hour and doesn't charge for cache hits, so homes the model already read are free.
- **Only ChatGPT is supported.** The widget uses the standard MCP Apps bridge, but the CSP, allowed origins, sandbox domain and layout are set up for ChatGPT alone.

## Environment variables

| Variable | Purpose |
|---|---|
| `SERPAPI_API_KEY` | SerpApi key. Required. |
| `BASE_URL` | Public URL of the app (tunnel, self-hosting). Derived on Vercel. |
| `MCP_ALLOWED_ORIGINS` | Extra browser origins allowed to call `/mcp` (comma-separated). |
| `CHATGPT_WIDGET_DOMAIN` | Sandbox origin for the widget in ChatGPT. Required to submit the app. |

## Project structure

```
app/
  mcp/route.ts                     MCP server: the three tools and the ui:// resource
  page.tsx                         The widget: list in the chat, list + details in the panel
  components/home-detail.tsx       One home's details
  components/photo-carousel.tsx    Photo gallery
  components/ui.tsx                Photo with fallback, external link, small pieces
  components/mcp-app-shell.tsx     Host styles, safe areas, external links through ChatGPT
  components/iframe-bootstrap.tsx  Inline script for running inside the sandbox
  hooks/use-mcp-app.ts             App bridge: connection + host/tool state
lib/
  zillow/serpapi.ts                SerpApi client: search and property lookups, error mapping
  zillow/normalize.ts              SerpApi responses → the shapes in schema.ts
  zillow/schema.ts                 Tool output schemas and types
  zillow/describe.ts               The text each tool result gives the model
  zillow/format.ts                 Money, numbers, dates
  zillow/images.ts                 Image hosts allowed in the CSP
  zillow/sample.ts                 Made-up homes for the standalone preview
  widget.ts                        Widget URI, CSP, sandbox domain, HTML loading
  mcp-cors.ts                      Origin validation + CORS for /mcp
baseUrl.ts                         Public URL resolution (env / Vercel / localhost)
next.config.ts                     assetPrefix, dev origins, CORS headers and preflight rewrite
```

## Not verified against live data

The SerpApi response handling was written from SerpApi's documentation and tested with fixtures in the documented shape, not against live responses. `lib/zillow/normalize.ts` reads every field defensively, so an unexpected shape leaves a field out instead of failing, but check a few real searches, a single home and an apartment building (`lot_id`) once the key is set. The apartment-building shape is the least certain.
