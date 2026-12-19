import { factsLine, formatMoney, formatNumber, formatPercent } from "./format";
import type { HomeSummary, Listing, Property, SearchResult } from "./schema";

/**
 * The `content` text of each tool result: what the model reads first. It
 * says what was found, what the user can and can't see, and what to call
 * next. The complete data is in `structuredContent`.
 */

const LISTING_TYPE_LABEL = { sale: "for sale", rent: "for rent", sold: "recently sold" } as const;

function join(parts: (string | undefined | false)[], separator = " · "): string {
  return parts.filter(Boolean).join(separator);
}

function address(home: { name?: string; addressLine1: string; addressLine2?: string }): string {
  const line = join([home.addressLine1, home.addressLine2], ", ");
  return home.name && home.name !== home.addressLine1 ? `${home.name}, ${line}` : line;
}

function reference(home: { zpid?: string; lotId?: number }): string | undefined {
  if (home.zpid) return `zpid ${home.zpid}`;
  if (home.lotId !== undefined) return `lot_id ${home.lotId}`;
  return undefined;
}

function listingLine(listing: Listing, index: number): string {
  const headline = join([listing.price, factsLine(listing), listing.homeType]);
  const status = join(
    [
      listing.statusDetail ?? listing.status,
      listing.daysOnZillow !== undefined && `${listing.daysOnZillow} days on Zillow`,
      listing.soldDate && `sold ${listing.soldDate}`,
      listing.priceChange && `price cut ${listing.priceChange}`,
      listing.openHouse && `open house ${listing.openHouse}`,
    ],
    ", ",
  );
  return `${index + 1}. ${join([headline, address(listing), status, reference(listing), listing.zillowUrl], " | ")}`;
}

export function searchText(result: SearchResult): string {
  const { search, listings } = result;
  const what = `homes ${LISTING_TYPE_LABEL[search.listingType]}`;
  const where = search.regionName ? ` in ${search.regionName}` : "";
  const region = search.regionId !== undefined ? ` (region_id ${search.regionId})` : "";

  if (listings.length === 0) {
    return (
      `Zillow has no ${what}${where}${region} for these filters` +
      (search.page > 1 ? ` on page ${search.page}.` : ".") +
      " Loosen the filters, or check the region_id or map_bounds."
    );
  }

  const total =
    search.totalResults !== undefined ? `${formatNumber(search.totalResults)} ${what}` : `Homes ${LISTING_TYPE_LABEL[search.listingType]}`;
  const pages = search.totalPages !== undefined ? ` of ${search.totalPages}` : "";
  return [
    `${total}${where}${region}. Page ${search.page}${pages}, ${listings.length} listed here:`,
    ...listings.map(listingLine),
    search.zillowUrl && `The same search on Zillow: ${search.zillowUrl}`,
    "Nothing has been shown to the user yet. Call get_property for the full details of a home " +
      "(zpid, or lot_id for an apartment building), and show_homes to present homes to the user.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function propertyText(property: Property): string {
  const lines: (string | undefined | false)[] = [
    join([address(property), reference(property)], " | "),
    join([
      property.status && join([property.status, property.statusDetail], ", "),
      property.price,
      factsLine(property),
      property.homeType,
      property.yearBuilt !== undefined && `built ${property.yearBuilt}`,
    ]),
    property.timeOnZillow && `On Zillow for ${property.timeOnZillow}.`,
    property.keyFacts.length > 0 &&
      `Key facts: ${property.keyFacts.map((fact) => `${fact.label}: ${fact.value}`).join("; ")}.`,
    property.highlights.length > 0 && `Highlights: ${property.highlights.join(", ")}.`,
    property.description && `Description: ${property.description}`,
    property.priceHistory.length > 0 &&
      `Price history: ${property.priceHistory
        .slice(0, 6)
        .map((event) =>
          join(
            [
              event.date,
              event.event,
              event.price ?? (event.priceValue !== undefined && formatMoney(event.priceValue)),
              event.changePercent !== undefined && formatPercent(event.changePercent),
            ],
            " ",
          ),
        )
        .join("; ")}.`,
    property.schools.length > 0 &&
      `Schools: ${property.schools
        .slice(0, 6)
        .map((school) =>
          join(
            [
              school.name,
              school.rating !== undefined && `${school.rating}/10`,
              school.distanceMiles !== undefined && `${school.distanceMiles} mi`,
            ],
            ", ",
          ),
        )
        .join("; ")}.`,
    property.floorPlans.some((plan) => plan.price) &&
      `Floor plans: ${property.floorPlans
        .filter((plan) => plan.price)
        .map((plan) => join([plan.name, factsLine(plan), plan.price], ", "))
        .join("; ")}.`,
    property.openHouses.length > 0 && `Open houses: ${property.openHouses.join("; ")}.`,
    `${property.photoCount} ${property.photoCount === 1 ? "photo" : "photos"}. ` +
      `Source and full listing: ${property.zillowUrl}`,
    "The structured result also has the facts and features, tax history and listing contacts. " +
      "Nothing has been shown to the user: call show_homes to present this home.",
  ];
  return lines.filter(Boolean).join("\n");
}

export function homesText(homes: HomeSummary[], failures: string[]): string {
  return [
    `Showing the user a list of ${homes.length} ${homes.length === 1 ? "home" : "homes"}. ` +
      "Each row has a photo, the price, beds, baths, size, address and your note, and opens a " +
      "full screen view with the photos, description, facts, price and tax history, schools and " +
      "a link to the listing on Zillow. Don't repeat the list in your reply.",
    ...homes.map(
      (home, index) =>
        `${index + 1}. ${join([join([home.price, factsLine(home)]), address(home), reference(home)], " | ")}`,
    ),
    failures.length > 0 && `Not shown, because Zillow returned nothing for them: ${failures.join(", ")}.`,
  ]
    .filter(Boolean)
    .join("\n");
}
