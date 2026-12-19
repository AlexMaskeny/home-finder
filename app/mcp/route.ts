import type { McpUiToolMeta } from "@modelcontextprotocol/ext-apps";
import { registerAppResource, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import type { ToolAnnotations } from "@modelcontextprotocol/server";
import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { withOriginValidation } from "@/lib/mcp-cors";
import { getWidgetHtml, WIDGET_URI, widgetMeta } from "@/lib/widget";
import { homesText, propertyText, searchText } from "@/lib/zillow/describe";
import {
  HOME_DETAILS_META_KEY,
  type HomeSummary,
  homesResultSchema,
  LISTING_TYPES,
  type Property,
  propertyResultSchema,
  searchResultSchema,
} from "@/lib/zillow/schema";
import {
  describeRef,
  getProperty,
  HOME_TYPES,
  type PropertyRef,
  searchZillow,
  SORT_ORDERS,
  ZillowError,
} from "@/lib/zillow/serpapi";

/** How many homes one show_homes call can list. */
const MAX_HOMES = 10;
/** Photo URLs the model gets from get_property; the widget gets them all. */
const MODEL_PHOTOS = 5;

// Every tool only reads from Zillow (through SerpApi): no side effects, but
// the answers come from the open web and change over time.
const readOnly: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  openWorldHint: true,
  idempotentHint: true,
};

/** MCP Apps tool metadata (`_meta.ui`): which UI renders the tool. */
const ui = (meta: McpUiToolMeta) => ({ ui: meta });

/** Status lines ChatGPT shows while a tool runs and once it's done. */
const status = (invoking: string, invoked: string) => ({
  "openai/toolInvocation/invoking": invoking,
  "openai/toolInvocation/invoked": invoked,
});

const zpid = z
  .string()
  .trim()
  .regex(/^\d+$/, "A zpid is all digits")
  .describe("Zillow property ID, as returned by search_zillow");
const lotId = z
  .number()
  .int()
  .positive()
  .describe("Zillow lot ID of an apartment building, as returned by search_zillow");
const dollars = z.number().int().nonnegative();
const count = z.number().int().nonnegative().max(20);

function failure(error: unknown) {
  // Anything unexpected is logged, not shown: it could carry request details.
  if (!(error instanceof ZillowError)) console.error("[home-finder]", error);
  const text = error instanceof ZillowError ? error.message : "Something went wrong reading Zillow.";
  return { content: [{ type: "text" as const, text }], isError: true };
}

function invalid(text: string) {
  return { content: [{ type: "text" as const, text }], isError: true };
}

function summarize(property: Property, note: string | undefined): HomeSummary {
  const summary: HomeSummary = {
    kind: property.kind,
    zillowUrl: property.zillowUrl,
    addressLine1: property.addressLine1,
  };
  // Copy only what's set: the output schema has no nulls or undefined keys.
  const optional = {
    zpid: property.zpid,
    lotId: property.lotId,
    name: property.name,
    addressLine2: property.addressLine2,
    status: property.status,
    price: property.price,
    priceValue: property.priceValue,
    beds: property.beds,
    baths: property.baths,
    sqft: property.sqft,
    homeType: property.homeType,
    photo: property.photos[0],
    note: note || undefined,
  };
  for (const [key, value] of Object.entries(optional)) {
    if (value !== undefined) Object.assign(summary, { [key]: value });
  }
  return summary;
}

const handler = createMcpHandler(
  (server) => {
    // UI resource: the server-rendered Next.js page at `/`.
    registerAppResource(
      server,
      "Home list",
      WIDGET_URI,
      {
        title: "Home list",
        description:
          "List of Zillow homes rendered by the show_homes tool. Each home opens in a full " +
          "screen view with its photos and details.",
        _meta: widgetMeta,
      },
      async () => ({
        contents: [
          {
            uri: WIDGET_URI,
            mimeType: RESOURCE_MIME_TYPE,
            text: await getWidgetHtml("/"),
            _meta: widgetMeta,
          },
        ],
      }),
    );

    // Data only, no UI: the model searches as often as it needs to.
    server.registerTool(
      "search_zillow",
      {
        title: "Search Zillow",
        description:
          "Use this to find homes on Zillow that are for sale, for rent or recently sold in an " +
          "area, with filters for price, size and type. Returns each listing's price, beds, " +
          "baths, size, address, status, first photo, zillow.com link and its zpid (or lot_id " +
          "for an apartment building). It displays nothing to the user: call get_property to " +
          "research a home in depth, and show_homes to present homes.\n\n" +
          "Zillow has no free-text location search here. Give the area as map_bounds, a " +
          "bounding box you work out for the place the user named, or as region_id when you " +
          "know it. A region_id is the number before `_rid` in a zillow.com search URL, and " +
          "results report the region_id of the region they are for.",
        inputSchema: z.object({
          region_id: z
            .number()
            .int()
            .positive()
            .optional()
            .describe(
              "Zillow region ID of a city, neighborhood, ZIP code, county or state, for " +
                "example 10221 for Austin, TX. Give this, map_bounds, or both (to limit a " +
                "region to a box).",
            ),
          map_bounds: z
            .object({
              north: z.number().min(-90).max(90).describe("Northern latitude"),
              south: z.number().min(-90).max(90).describe("Southern latitude"),
              east: z.number().min(-180).max(180).describe("Eastern longitude"),
              west: z.number().min(-180).max(180).describe("Western longitude"),
            })
            .optional()
            .describe(
              "Bounding box to search, in decimal degrees, for example Austin, TX: " +
                "north 30.52, south 30.10, east -97.56, west -97.94.",
            ),
          listing_type: z
            .enum(LISTING_TYPES)
            .optional()
            .describe("Homes for sale (the default), for rent, or recently sold"),
          min_price: dollars.optional().describe("Lowest price in dollars (monthly rent for rentals)"),
          max_price: dollars.optional().describe("Highest price in dollars (monthly rent for rentals)"),
          min_beds: count.optional().describe("Fewest bedrooms"),
          max_beds: count.optional().describe("Most bedrooms"),
          min_baths: count.optional().describe("Fewest bathrooms"),
          min_sqft: dollars.optional().describe("Smallest living area, in square feet"),
          max_sqft: dollars.optional().describe("Largest living area, in square feet"),
          home_types: z
            .array(z.enum(HOME_TYPES))
            .max(HOME_TYPES.length)
            .optional()
            .describe(
              "Only these home types. Omit for all. Rentals only tell houses, townhomes and " +
                "apartments/condos apart.",
            ),
          min_year_built: z.number().int().min(1700).max(2100).optional(),
          max_hoa: dollars
            .optional()
            .describe("Highest monthly HOA fee in dollars; 0 for no HOA. Not for rentals."),
          max_days_on_zillow: z
            .number()
            .int()
            .min(1)
            .max(1095)
            .optional()
            .describe("Only listings that appeared on Zillow within this many days"),
          keywords: z
            .string()
            .trim()
            .max(200)
            .optional()
            .describe('Words the listing must mention, comma-separated, for example "pool, garage"'),
          sort: z.enum(SORT_ORDERS).optional().describe("Order of the results. Default: relevance."),
          page: z.number().int().min(1).max(50).optional().describe("Page of results. Default: 1."),
          limit: z
            .number()
            .int()
            .min(1)
            .max(40)
            .optional()
            .describe("How many listings of the page to return. Default: 15."),
        }),
        outputSchema: searchResultSchema,
        annotations: readOnly,
        _meta: status("Searching Zillow", "Searched Zillow"),
      },
      async (args) => {
        if (args.region_id === undefined && !args.map_bounds) {
          return invalid("Give the area to search: region_id, map_bounds, or both.");
        }
        const box = args.map_bounds;
        if (box && (box.north <= box.south || box.east === box.west)) {
          return invalid("map_bounds must have north above south, and east and west apart.");
        }
        try {
          const result = await searchZillow({
            regionId: args.region_id,
            mapBounds: box,
            listingType: args.listing_type ?? "sale",
            minPrice: args.min_price,
            maxPrice: args.max_price,
            minBeds: args.min_beds,
            maxBeds: args.max_beds,
            minBaths: args.min_baths,
            minSqft: args.min_sqft,
            maxSqft: args.max_sqft,
            homeTypes: args.home_types,
            minYearBuilt: args.min_year_built,
            maxHoa: args.max_hoa,
            maxDaysOnZillow: args.max_days_on_zillow,
            keywords: args.keywords,
            sort: args.sort,
            page: args.page ?? 1,
            limit: args.limit ?? 15,
          });
          return {
            content: [{ type: "text" as const, text: searchText(result) }],
            structuredContent: result,
          };
        } catch (error) {
          return failure(error);
        }
      },
    );

    // Data only, no UI: the model reads up on as many homes as it likes.
    server.registerTool(
      "get_property",
      {
        title: "Get property details",
        description:
          "Use this to read everything Zillow has on one property: status, price, Zestimate, " +
          "description, facts and features, price and tax history, schools, HOA, listing " +
          "agent, photos and the zillow.com link. Identify the property with exactly one of " +
          "zpid, lot_id (an apartment building) or address. It displays nothing to the user: " +
          "call show_homes to present homes.",
        inputSchema: z.object({
          zpid: zpid.optional(),
          lot_id: lotId.optional(),
          address: z
            .string()
            .trim()
            .min(5)
            .max(200)
            .optional()
            .describe(
              'Full street address, for example "160-11 24th Ave, Flushing, NY 11357". ' +
                "Include the unit number for apartments and condos.",
            ),
        }),
        outputSchema: propertyResultSchema,
        annotations: readOnly,
        _meta: status("Reading the listing", "Read the listing"),
      },
      async (args) => {
        const refs: PropertyRef[] = [
          ...(args.zpid ? [{ zpid: args.zpid }] : []),
          ...(args.lot_id !== undefined ? [{ lotId: args.lot_id }] : []),
          ...(args.address ? [{ address: args.address }] : []),
        ];
        if (refs.length !== 1) return invalid("Give exactly one of zpid, lot_id or address.");
        try {
          const property = await getProperty(refs[0]);
          return {
            content: [{ type: "text" as const, text: propertyText(property) }],
            structuredContent: {
              property: { ...property, photos: property.photos.slice(0, MODEL_PHOTOS) },
            },
          };
        } catch (error) {
          return failure(error);
        }
      },
    );

    // The one tool that renders the widget: a list of the homes the model picked.
    server.registerTool(
      "show_homes",
      {
        title: "Show homes",
        description:
          "Use this to present homes to the user, once you know which ones are worth their " +
          "attention. Displays a list with a photo, price, beds, baths, size, address and " +
          "your note for each home. The user can open any home in a full screen view with " +
          "its photo gallery, description, facts, price and tax history, schools and a link " +
          `to the listing on Zillow. Takes 1 to ${MAX_HOMES} homes, shown in the order given: ` +
          "put the best match first, and call it once with all of them.",
        inputSchema: z.object({
          title: z
            .string()
            .trim()
            .max(120)
            .optional()
            .describe('Heading for the list, for example "3-bed homes under $600k in East Austin"'),
          homes: z
            .array(
              z.object({
                zpid: zpid.optional(),
                lot_id: lotId.optional(),
                note: z
                  .string()
                  .trim()
                  .max(240)
                  .optional()
                  .describe(
                    "One short sentence shown with the home: why it fits what the user asked " +
                      "for, or what to watch out for",
                  ),
              }),
            )
            .min(1)
            .max(MAX_HOMES)
            .describe("The homes to show. Each needs a zpid, or a lot_id for an apartment building."),
        }),
        outputSchema: homesResultSchema,
        annotations: readOnly,
        _meta: { ...ui({ resourceUri: WIDGET_URI }), ...status("Loading homes", "Homes ready") },
      },
      async (args) => {
        // One entry per home, even if the model lists one twice.
        const requested = new Map<string, { ref: PropertyRef; note?: string }>();
        for (const home of args.homes) {
          const hasZpid = !!home.zpid;
          const hasLotId = home.lot_id !== undefined;
          if (hasZpid === hasLotId) return invalid("Each home needs exactly one of zpid or lot_id.");
          const ref: PropertyRef = home.zpid ? { zpid: home.zpid } : { lotId: home.lot_id! };
          const key = describeRef(ref);
          if (!requested.has(key)) requested.set(key, { ref, note: home.note });
        }

        const entries = [...requested.values()];
        const settled = await Promise.allSettled(entries.map(({ ref }) => getProperty(ref)));

        const homes: HomeSummary[] = [];
        const details: Property[] = [];
        const failures: string[] = [];
        let firstError: unknown;
        settled.forEach((outcome, index) => {
          if (outcome.status === "fulfilled") {
            homes.push(summarize(outcome.value, entries[index].note));
            details.push(outcome.value);
          } else {
            firstError ??= outcome.reason;
            failures.push(describeRef(entries[index].ref));
          }
        });
        // A missing key or an outage fails every home the same way: say why.
        if (homes.length === 0) return failure(firstError);

        return {
          content: [{ type: "text" as const, text: homesText(homes, failures) }],
          // What the model reads: one summary per home.
          structuredContent: { ...(args.title ? { title: args.title } : {}), homes },
          // What only the widget reads: everything about each home, same order.
          _meta: { [HOME_DETAILS_META_KEY]: details },
        };
      },
    );
  },
  {
    serverInfo: { name: "home-finder", version: "1.0.0" },
  },
);

// Streamable HTTP (2026-07-28): every message is a POST to this endpoint.
// OPTIONS answers CORS preflights from allowed browser origins.
const handle = withOriginValidation(handler);

/** Seconds. A live Zillow lookup through SerpApi can take most of a minute. */
export const maxDuration = 90;

export { handle as POST, handle as OPTIONS };
