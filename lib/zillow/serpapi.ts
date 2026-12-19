import { normalizeProperty, normalizeSearch } from "./normalize";
import type { ListingType, Property, SearchResult } from "./schema";

/**
 * SerpApi's Zillow engines (server only: it reads the API key).
 *
 *   - Search:   https://serpapi.com/zillow-search-api   (engine=zillow)
 *   - Property: https://serpapi.com/zillow-property-api (engine=zillow_property)
 *
 * SerpApi caches identical requests for an hour and doesn't charge for cache
 * hits, so showing a home the model already looked up costs nothing extra.
 */

const ENDPOINT = "https://serpapi.com/search.json";
/** A live Zillow scrape can take a while; cached answers are immediate. */
const TIMEOUT_MS = 60_000;

type Json = Record<string, unknown>;

/** An error whose message is safe and useful to show the model. */
export class ZillowError extends Error {
  constructor(
    message: string,
    readonly reason: "config" | "no_results" | "upstream" = "upstream",
  ) {
    super(message);
    this.name = "ZillowError";
  }
}

async function request(params: Record<string, string | undefined>): Promise<Json> {
  const apiKey = process.env.SERPAPI_API_KEY ?? process.env.SERPAPI_KEY;
  if (!apiKey) {
    throw new ZillowError(
      "The server has no SerpApi key: set SERPAPI_API_KEY in its environment.",
      "config",
    );
  }

  const url = new URL(ENDPOINT);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") url.searchParams.set(key, value);
  }
  url.searchParams.set("api_key", apiKey);

  // Errors below never include the URL: it carries the API key.
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new ZillowError(
      timedOut ? "Zillow took too long to answer. Try again." : "Couldn't reach SerpApi. Try again.",
    );
  }

  const json = (await res.json().catch(() => undefined)) as Json | undefined;
  const message = typeof json?.error === "string" ? json.error : undefined;

  // SerpApi reports "nothing found" as an error message on a successful search.
  if (message && /(hasn't|has not|didn't|did not) return(ed)? any results|no results/i.test(message)) {
    throw new ZillowError(message, "no_results");
  }
  if (res.status === 401) {
    throw new ZillowError("SerpApi rejected the API key. Check SERPAPI_API_KEY.", "config");
  }
  if (res.status === 429) {
    throw new ZillowError(
      `SerpApi's rate limit or plan quota is used up${message ? ` (${message})` : ""}. Try again later.`,
    );
  }
  if (!res.ok || !json || message) {
    throw new ZillowError(
      message ? `The Zillow request failed: ${message}` : `SerpApi answered with HTTP ${res.status}.`,
    );
  }
  return json;
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

export const HOME_TYPES = [
  "house",
  "townhome",
  "condo",
  "apartment",
  "multi_family",
  "manufactured",
  "lot_land",
] as const;
export type HomeType = (typeof HOME_TYPES)[number];

export const SORT_ORDERS = [
  "relevance",
  "newest",
  "price_low_to_high",
  "price_high_to_low",
  "bedrooms",
  "bathrooms",
  "square_feet",
  "lot_size",
] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

export interface SearchOptions {
  regionId?: number;
  mapBounds?: { north: number; south: number; east: number; west: number };
  listingType: ListingType;
  minPrice?: number;
  maxPrice?: number;
  minBeds?: number;
  maxBeds?: number;
  minBaths?: number;
  minSqft?: number;
  maxSqft?: number;
  homeTypes?: HomeType[];
  minYearBuilt?: number;
  maxHoa?: number;
  maxDaysOnZillow?: number;
  keywords?: string;
  sort?: SortOrder;
  page: number;
  limit: number;
}

/** "min", "min,max" or ",max": the format of SerpApi's range filters. */
function range(min: number | undefined, max: number | undefined): string | undefined {
  if (min === undefined && max === undefined) return undefined;
  return max === undefined ? String(min) : `${min ?? ""},${max}`;
}

/** Rentals have their own, shorter list of home types. */
function homeTypes(types: HomeType[] | undefined, listingType: ListingType): string | undefined {
  if (!types || types.length === 0) return undefined;
  if (listingType !== "rent") return [...new Set(types)].join(",");
  const rental = types.flatMap((type) =>
    type === "house" || type === "townhome"
      ? [type]
      : type === "condo" || type === "apartment"
        ? ["apartment_condo"]
        : [],
  );
  return [...new Set(rental)].join(",") || undefined;
}

function sortBy(sort: SortOrder | undefined, listingType: ListingType): string | undefined {
  const rent = listingType === "rent";
  switch (sort) {
    case "newest":
      return "days";
    case "price_low_to_high":
      return rent ? "paymenta" : "pricea";
    case "price_high_to_low":
      return rent ? "paymentd" : "priced";
    case "bedrooms":
      return "beds";
    case "bathrooms":
      return "baths";
    case "square_feet":
      return "size";
    case "lot_size":
      return "lot";
    default:
      return undefined; // Zillow's default: "Homes for You"
  }
}

export async function searchZillow(options: SearchOptions): Promise<SearchResult> {
  const { listingType, mapBounds: b, page, limit } = options;
  const forRent = listingType === "rent";
  try {
    const json = await request({
      engine: "zillow",
      region_id: options.regionId?.toString(),
      map_bounds: b ? `${b.north},${b.east},${b.south},${b.west}` : undefined,
      status_type: listingType,
      price: range(options.minPrice, options.maxPrice),
      beds: range(options.minBeds, options.maxBeds),
      baths: range(options.minBaths, undefined),
      sqft: range(options.minSqft, options.maxSqft),
      home_type: homeTypes(options.homeTypes, listingType),
      year_built: range(options.minYearBuilt, undefined),
      hoa_max: forRent ? undefined : options.maxHoa?.toString(),
      time_on_zillow: options.maxDaysOnZillow?.toString(),
      keywords: options.keywords,
      sort_by: sortBy(options.sort, listingType),
      page: page > 1 ? String(page) : undefined,
    });
    return normalizeSearch(json, { listingType, page, limit });
  } catch (error) {
    if (error instanceof ZillowError && error.reason === "no_results") {
      return { search: { listingType, regionId: options.regionId, page }, listings: [] };
    }
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Property
// ---------------------------------------------------------------------------

/** Exactly one of these identifies the property. */
export type PropertyRef = { zpid: string } | { lotId: number } | { address: string };

export function describeRef(ref: PropertyRef): string {
  if ("zpid" in ref) return `zpid ${ref.zpid}`;
  if ("lotId" in ref) return `lot_id ${ref.lotId}`;
  return `"${ref.address}"`;
}

export async function getProperty(ref: PropertyRef): Promise<Property> {
  let json: Json;
  try {
    json = await request({
      engine: "zillow_property",
      zpid: "zpid" in ref ? ref.zpid : undefined,
      lot_id: "lotId" in ref ? String(ref.lotId) : undefined,
      address: "address" in ref ? ref.address : undefined,
    });
  } catch (error) {
    if (error instanceof ZillowError && error.reason === "no_results") {
      throw new ZillowError(`Zillow has no property for ${describeRef(ref)}.`, "no_results");
    }
    throw error;
  }
  const property = normalizeProperty(json);
  if (!property) {
    throw new ZillowError(`Zillow has no property for ${describeRef(ref)}.`, "no_results");
  }
  return property;
}
