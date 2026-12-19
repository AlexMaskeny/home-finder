import { z } from "zod";

/**
 * The shapes the tools return in `structuredContent`: what the model reads and
 * what the widget renders. lib/zillow/normalize.ts builds them from SerpApi's
 * responses, so nothing outside that file depends on SerpApi's field names.
 *
 * Money is carried twice where it's shown: a display string from Zillow
 * (`price`, e.g. "$439,000" or "$1,295+/mo") and a number for the model.
 */

export const LISTING_TYPES = ["sale", "rent", "sold"] as const;
export type ListingType = (typeof LISTING_TYPES)[number];

const labelValue = z.object({ label: z.string(), value: z.string() });

// ---------------------------------------------------------------------------
// search_zillow
// ---------------------------------------------------------------------------

export const listingSchema = z.object({
  zpid: z.string().optional().describe("Zillow property ID. Pass it to get_property."),
  lotId: z
    .number()
    .optional()
    .describe("Zillow lot ID of an apartment building (no zpid). Pass it to get_property as lot_id."),
  zillowUrl: z.string().optional().describe("The listing on zillow.com"),
  name: z.string().optional().describe("Building name, for apartment buildings"),
  addressLine1: z.string(),
  addressLine2: z.string().optional().describe("City, state and ZIP code"),
  status: z.string().optional().describe('For example "For sale", "For rent" or "Sold"'),
  statusDetail: z.string().optional().describe('For example "For Sale by Agent"'),
  price: z.string().optional().describe("Price as Zillow displays it"),
  priceValue: z.number().optional().describe("Price in dollars (monthly for rentals)"),
  priceChange: z.string().optional().describe('For example "$10,000 (Jul 2)"'),
  beds: z.number().optional(),
  baths: z.number().optional(),
  sqft: z.number().optional(),
  lotSize: z.string().optional(),
  homeType: z.string().optional(),
  daysOnZillow: z.number().optional(),
  soldDate: z.string().optional(),
  zestimate: z.number().optional(),
  rentZestimate: z.number().optional(),
  badges: z.array(z.string()).optional(),
  openHouse: z.string().optional(),
  brokerName: z.string().optional(),
  photo: z.string().optional().describe("URL of the listing's first photo"),
});
export type Listing = z.infer<typeof listingSchema>;

export const searchResultSchema = z.object({
  search: z.object({
    listingType: z.enum(LISTING_TYPES),
    regionId: z.number().optional().describe("Zillow region ID these results are for"),
    regionName: z.string().optional(),
    page: z.number(),
    totalPages: z.number().optional(),
    totalResults: z.number().optional(),
    zillowUrl: z.string().optional().describe("The same search on zillow.com"),
  }),
  listings: z.array(listingSchema),
});
export type SearchResult = z.infer<typeof searchResultSchema>;

// ---------------------------------------------------------------------------
// get_property
// ---------------------------------------------------------------------------

const factSection = z.object({
  title: z.string().optional(),
  items: z.array(labelValue),
});

const factGroup = z.object({
  title: z.string(),
  sections: z.array(factSection),
});
export type FactGroup = z.infer<typeof factGroup>;

const priceEvent = z.object({
  date: z.string().optional(),
  event: z.string().optional(),
  price: z.string().optional(),
  priceValue: z.number().optional(),
  changePercent: z.number().optional().describe("Change from the previous event, in percent"),
  source: z.string().optional(),
});
export type PriceEvent = z.infer<typeof priceEvent>;

const taxYear = z.object({
  year: z.number(),
  taxPaid: z.number().optional(),
  assessedValue: z.number().optional(),
});
export type TaxYear = z.infer<typeof taxYear>;

const school = z.object({
  name: z.string(),
  url: z.string().optional().describe("The school on GreatSchools"),
  level: z.string().optional(),
  type: z.string().optional(),
  grades: z.string().optional(),
  rating: z.number().optional().describe("GreatSchools rating, 1 to 10"),
  distanceMiles: z.number().optional(),
});
export type School = z.infer<typeof school>;

const contact = z.object({
  role: z.string().describe('For example "Listing agent" or "Brokerage"'),
  name: z.string(),
  phone: z.string().optional(),
  company: z.string().optional(),
});
export type Contact = z.infer<typeof contact>;

const floorPlan = z.object({
  name: z.string(),
  beds: z.number().optional(),
  baths: z.number().optional(),
  sqft: z.number().optional(),
  price: z.string().optional(),
  image: z.string().optional(),
});
export type FloorPlan = z.infer<typeof floorPlan>;

export const propertySchema = z.object({
  kind: z.enum(["home", "building"]).describe("A single home or unit, or an apartment building"),
  zpid: z.string().optional(),
  lotId: z.number().optional(),
  zillowUrl: z.string().describe("The listing on zillow.com: the source of this data"),
  name: z.string().optional().describe("Building name"),
  addressLine1: z.string(),
  addressLine2: z.string().optional().describe("City, state and ZIP code"),
  neighborhood: z.string().optional(),
  county: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),

  status: z.string().optional().describe('For example "For sale", "For rent", "Sold" or "Off market"'),
  statusDetail: z.string().optional().describe('For example "Active" or "In Contract"'),
  timeOnZillow: z.string().optional(),
  views: z.number().optional(),
  saves: z.number().optional(),

  price: z.string().optional().describe("Price as Zillow displays it"),
  priceValue: z.number().optional().describe("Price in dollars (monthly for rentals)"),
  zestimate: z.number().optional(),
  rentZestimate: z.number().optional(),

  beds: z.number().optional(),
  baths: z.number().optional(),
  sqft: z.number().optional(),
  homeType: z.string().optional(),
  yearBuilt: z.number().optional(),

  description: z.string().optional(),
  highlights: z.array(z.string()),
  keyFacts: z.array(labelValue).describe("Headline facts: lot, HOA, taxes, values, …"),
  facts: z.array(factGroup).describe("Zillow's facts and features, grouped as on the listing"),
  priceHistory: z.array(priceEvent),
  taxHistory: z.array(taxYear),
  schools: z.array(school),
  floorPlans: z.array(floorPlan).describe("Floor plans and their rents, for apartment buildings"),
  openHouses: z.array(z.string()),
  contacts: z.array(contact),
  mls: z.string().optional().describe("Listing source and MLS number"),

  photos: z.array(z.string()).describe("Photo URLs, in Zillow's order"),
  photoCount: z.number().describe("How many photos the listing has (photos may be capped)"),
  virtualTourUrl: z.string().optional(),
});
export type Property = z.infer<typeof propertySchema>;

export const propertyResultSchema = z.object({ property: propertySchema });
export type PropertyResult = z.infer<typeof propertyResultSchema>;

// ---------------------------------------------------------------------------
// show_homes
// ---------------------------------------------------------------------------

/** One row of the list: enough for the model to know what the user sees. */
export const homeSummarySchema = propertySchema
  .pick({
    kind: true,
    zpid: true,
    lotId: true,
    zillowUrl: true,
    name: true,
    addressLine1: true,
    addressLine2: true,
    status: true,
    price: true,
    priceValue: true,
    beds: true,
    baths: true,
    sqft: true,
    homeType: true,
  })
  .extend({
    photo: z.string().optional().describe("URL of the first photo"),
    note: z.string().optional().describe("The note shown with this home"),
  });
export type HomeSummary = z.infer<typeof homeSummarySchema>;

export const homesResultSchema = z.object({
  title: z.string().optional().describe("Heading shown above the list"),
  homes: z.array(homeSummarySchema),
});
export type HomesResult = z.infer<typeof homesResultSchema>;

/**
 * Key of the tool result's `_meta` entry that carries the full details of
 * every home in the list, in the same order as `homes`. `_meta` reaches the
 * widget but not the model, which already read the details it wanted through
 * get_property.
 */
export const HOME_DETAILS_META_KEY = "home-finder/details";

// ---------------------------------------------------------------------------
// Checks for the widget. The server validates `structuredContent` against the
// schemas above; these keep the widget from rendering something else entirely
// without pulling zod's parser into the page.
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function isHomesResult(value: unknown): value is HomesResult {
  return (
    isRecord(value) &&
    Array.isArray(value.homes) &&
    value.homes.every(
      (home) =>
        isRecord(home) && typeof home.addressLine1 === "string" && typeof home.zillowUrl === "string",
    )
  );
}

export function isProperty(value: unknown): value is Property {
  if (!isRecord(value)) return false;
  return (
    typeof value.addressLine1 === "string" &&
    typeof value.zillowUrl === "string" &&
    ["photos", "highlights", "keyFacts", "facts", "priceHistory", "taxHistory", "schools",
      "floorPlans", "openHouses", "contacts"].every((key) => Array.isArray(value[key]))
  );
}

export function isPropertyResult(value: unknown): value is PropertyResult {
  return isRecord(value) && isProperty(value.property);
}
