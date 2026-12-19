import { formatDate, formatMoney, formatNumber } from "./format";
import { IMAGE_HOSTS } from "./images";
import type {
  Contact,
  FactGroup,
  FloorPlan,
  Listing,
  ListingType,
  PriceEvent,
  Property,
  School,
  SearchResult,
  TaxYear,
} from "./schema";

/**
 * Turns SerpApi's Zillow responses into the shapes in ./schema.
 *
 * Zillow's data is uneven (fields come and go per listing, and apartment
 * buildings have a different shape from homes), so everything here reads
 * defensively: a missing or oddly typed field is left out, never thrown on.
 */

type Json = Record<string, unknown>;

/** Limits that keep one tool result a reasonable size. */
const MAX_PHOTOS = 40;
const MAX_PRICE_EVENTS = 25;
const MAX_TAX_YEARS = 12;
const MAX_SCHOOLS = 12;
const MAX_FLOOR_PLANS = 20;
const MAX_FACTS_PER_SECTION = 30;
const MAX_FACT_LENGTH = 300;

// ---------------------------------------------------------------------------
// Reading loosely typed JSON
// ---------------------------------------------------------------------------

function obj(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {};
}

function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function str(value: unknown): string | undefined {
  if (typeof value === "string") return value.trim() || undefined;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

function num(value: unknown): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.replace(/,/g, ""));
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function strings(value: unknown): string[] {
  return arr(value)
    .map(str)
    .filter((s): s is string => s !== undefined);
}

function httpsUrl(value: unknown, allowHost: (host: string) => boolean): string | undefined {
  if (typeof value !== "string" || !URL.canParse(value)) return undefined;
  const url = new URL(value);
  return url.protocol === "https:" && allowHost(url.hostname) ? url.href : undefined;
}

const anyHost = () => true;
const zillowHost = (host: string) => host === "zillow.com" || host.endsWith(".zillow.com");
const imageHost = (host: string) => IMAGE_HOSTS.includes(host);

/** An image URL from a string, or from an object such as `{ image, caption }`. */
function imageUrl(value: unknown): string | undefined {
  return httpsUrl(typeof value === "string" ? value : obj(value).image, imageHost);
}

/** Leaves out undefined values, so results match the schema's optional fields. */
function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

const ACRONYMS = /\b(hoa|mls|hvac|ada|ev|adu)\b/g;

/** "SINGLE_FAMILY" and "single_family" → "Single family"; "community_and_hoa" → "Community and HOA". */
function humanize(value: string): string {
  const words = value.replace(/[_\s]+/g, " ").trim().toLowerCase();
  return (words.charAt(0).toUpperCase() + words.slice(1)).replace(ACRONYMS, (word) =>
    word.toUpperCase(),
  );
}

const STATUS_LABELS: Record<string, string> = {
  FOR_SALE: "For sale",
  FOR_RENT: "For rent",
  SOLD: "Sold",
  RECENTLY_SOLD: "Sold",
  PENDING: "Pending",
  OFF_MARKET: "Off market",
  OFFLINE: "Off market",
  OTHER: "Off market",
};

function statusLabel(value: unknown): string | undefined {
  const code = str(value);
  if (!code) return undefined;
  return STATUS_LABELS[code.toUpperCase()] ?? humanize(code);
}

function lotSize(value: unknown): string | undefined {
  const size = num(obj(value).value);
  if (size === undefined || size <= 0) return undefined;
  const unit = str(obj(value).unit)?.toLowerCase() ?? "";
  if (unit.startsWith("acre")) return `${formatNumber(size)} ${size === 1 ? "acre" : "acres"}`;
  return `${formatNumber(size)} sqft`;
}

function addressLines(address: unknown, unit: unknown, fallback: string | undefined) {
  const a = obj(address);
  const street = str(a.street);
  const unitNumber = str(unit);
  const line1 =
    street && unitNumber && !street.toLowerCase().includes(unitNumber.toLowerCase())
      ? `${street} ${unitNumber}`
      : street;
  const stateZip = [str(a.state), str(a.zipcode)].filter(Boolean).join(" ");
  const line2 = [str(a.city), stateZip].filter(Boolean).join(", ") || undefined;
  if (line1) return { addressLine1: line1, addressLine2: line2 };
  // No street: fall back to a full address line, or to the city alone.
  if (fallback) return { addressLine1: fallback, addressLine2: undefined };
  return { addressLine1: line2 ?? "Address not disclosed", addressLine2: undefined };
}

function dateRange(start: unknown, end: unknown): string | undefined {
  const from = typeof start === "string" ? formatDate(start) : undefined;
  if (!from) return undefined;
  const to = typeof end === "string" ? formatDate(end) : undefined;
  if (!to) return from;
  // Same day: "Jul 12, 2026, 2:00 PM – 4:00 PM".
  const [day, time] = splitDateTime(to);
  return from.startsWith(day) && time ? `${from} – ${time}` : `${from} – ${to}`;
}

function splitDateTime(formatted: string): [string, string | undefined] {
  const match = /^(.*\d{4}), (.+)$/.exec(formatted);
  return match ? [match[1], match[2]] : [formatted, undefined];
}

// ---------------------------------------------------------------------------
// Search results
// ---------------------------------------------------------------------------

function normalizeListing(raw: unknown): Listing | undefined {
  const r = obj(raw);
  const zpid = str(r.zpid);
  const lotId = num(r.lot_id);
  const name = str(r.building_name);
  const address = addressLines(r.address, r.unit_number, name);
  // A result with neither an ID nor a link can't be opened or looked up.
  const zillowUrl = httpsUrl(r.link, zillowHost) ?? (zpid ? homeUrl(zpid) : undefined);
  if (!zpid && lotId === undefined && !zillowUrl) return undefined;

  const openHouse = obj(r.open_house);
  // For apartment buildings `status_text` repeats the building name.
  const statusDetail = str(r.marketing_status) ?? (name ? undefined : str(r.status_text));

  return compact({
    zpid,
    lotId,
    zillowUrl,
    name,
    ...address,
    status: statusLabel(r.status),
    statusDetail,
    price: str(r.price) ?? firstUnitPrice(r.units),
    priceValue: num(r.extracted_price) ?? num(r.min_base_rent) ?? num(r.base_rent),
    priceChange: str(r.price_reduction),
    beds: num(r.beds),
    baths: num(r.baths),
    sqft: num(r.square_feet),
    lotSize: lotSize(r.lot_area),
    homeType: str(r.home_type) ? humanize(str(r.home_type)!) : undefined,
    daysOnZillow: num(r.days_on_zillow),
    soldDate: typeof r.sold_date === "string" ? formatDate(r.sold_date) : undefined,
    zestimate: num(r.zestimate),
    rentZestimate: num(r.rent_zestimate),
    badges: strings(r.badges).length > 0 ? strings(r.badges) : undefined,
    openHouse: str(openHouse.description) ?? dateRange(openHouse.start_date, openHouse.end_date),
    brokerName: str(r.broker_name),
    photo: imageUrl(r.thumbnail) ?? arr(r.images).map(imageUrl).find(Boolean),
  });
}

/** Apartment buildings list a price per unit type instead of one price. */
function firstUnitPrice(units: unknown): string | undefined {
  const prices = arr(units)
    .map((unit) => str(obj(unit).price))
    .filter(Boolean);
  return prices[0];
}

export function normalizeSearch(
  json: Json,
  request: { listingType: ListingType; page: number; limit: number },
): SearchResult {
  const info = obj(json.search_information);
  const region = obj(info.region);
  const listings = arr(json.organic_results)
    .map(normalizeListing)
    .filter((listing): listing is Listing => listing !== undefined)
    .slice(0, request.limit);

  return {
    search: compact({
      listingType: request.listingType,
      regionId: num(region.region_id),
      regionName: str(region.display_name) ?? str(region.name),
      page: num(obj(json.pagination).current) ?? request.page,
      totalPages: num(info.total_pages),
      totalResults: num(info.total_results),
      zillowUrl: httpsUrl(obj(json.search_metadata).zillow_url, zillowHost),
    }),
    listings,
  };
}

// ---------------------------------------------------------------------------
// Property details
// ---------------------------------------------------------------------------

function homeUrl(zpid: string): string {
  return `https://www.zillow.com/homedetails/${encodeURIComponent(zpid)}_zpid/`;
}

/**
 * A single home (`property_results`) or an apartment building
 * (`building_results`, returned for a lot ID).
 */
export function normalizeProperty(json: Json): Property | undefined {
  const isBuilding = Object.keys(obj(json.building_results)).length > 0;
  const p = isBuilding ? obj(json.building_results) : obj(json.property_results);
  if (Object.keys(p).length === 0) return undefined;

  const zpid = str(p.zpid);
  const lotId = isBuilding ? num(p.lot_id) : undefined;
  const name = isBuilding ? str(p.title) : str(p.building_name);
  const addr = obj(p.address);
  const gps = obj(p.gps_coordinates);

  // Buildings keep their floor plans (unit types and rents) beside the
  // building; homes keep their drawings inside the property.
  const floorPlans = arr(isBuilding ? json.floor_plans : p.floor_plans)
    .map(normalizeFloorPlan)
    .filter((plan): plan is FloorPlan => plan !== undefined)
    .slice(0, MAX_FLOOR_PLANS);

  const allPhotos = [...new Set(arr(p.images).map(imageUrl).filter((u): u is string => !!u))];
  const thumbnail = imageUrl(p.thumbnail);
  if (allPhotos.length === 0 && thumbnail) allPhotos.push(thumbnail);

  const priceValue = num(p.extracted_price) ?? lowestRent(isBuilding ? json.floor_plans : undefined);
  const price =
    str(p.price) ??
    (isBuilding && priceValue !== undefined ? `From ${formatMoney(priceValue)}/mo` : undefined);

  const zillowUrl =
    httpsUrl(p.link, zillowHost) ??
    httpsUrl(obj(json.search_metadata).zillow_property_url, zillowHost) ??
    (zpid ? homeUrl(zpid) : "https://www.zillow.com/");

  const days = num(p.days_on_zillow);
  const homeType = str(p.home_type) ?? strings(p.home_types)[0];

  return compact({
    kind: isBuilding ? ("building" as const) : ("home" as const),
    zpid,
    lotId,
    zillowUrl,
    name,
    ...addressLines(addr, undefined, isBuilding ? undefined : str(p.title)),
    neighborhood: str(addr.neighborhood),
    county: str(addr.county),
    latitude: num(gps.latitude),
    longitude: num(gps.longitude),

    status: statusLabel(p.status),
    statusDetail: str(p.listing_status),
    timeOnZillow: str(p.time_on_zillow) ?? (days !== undefined ? `${days} days` : undefined),
    views: num(p.page_views),
    saves: num(p.saves),

    price,
    priceValue,
    zestimate: num(p.zestimate),
    rentZestimate: num(p.rent_zestimate),

    beds: num(p.beds),
    baths: num(p.baths),
    sqft: num(p.square_feet),
    homeType: homeType ? humanize(homeType) : undefined,
    yearBuilt: num(p.year_built),

    description: str(p.description),
    highlights: strings(p.highlights),
    keyFacts: keyFacts(p),
    facts: factGroups(p.facts_and_features),
    priceHistory: arr(json.price_history).map(normalizePriceEvent).slice(0, MAX_PRICE_EVENTS),
    taxHistory: arr(json.tax_history)
      .map(normalizeTaxYear)
      .filter((year): year is TaxYear => year !== undefined)
      .slice(0, MAX_TAX_YEARS),
    schools: arr(json.schools)
      .map(normalizeSchool)
      .filter((school): school is School => school !== undefined)
      .slice(0, MAX_SCHOOLS),
    floorPlans,
    openHouses: arr(p.open_houses)
      .map((o) => dateRange(obj(o).start_time, obj(o).end_time))
      .filter((s): s is string => s !== undefined),
    contacts: contacts(p),
    mls: [str(p.mls_name), str(p.mls_id) ? `MLS #${str(p.mls_id)}` : undefined]
      .filter(Boolean)
      .join(" · ") || undefined,

    photos: allPhotos.slice(0, MAX_PHOTOS),
    photoCount: allPhotos.length,
    virtualTourUrl: httpsUrl(p.virtual_tour, zillowHost),
  });
}

function lowestRent(floorPlans: unknown): number | undefined {
  const rents = arr(floorPlans)
    .map((plan) => num(obj(plan).min_price) ?? num(obj(plan).min_base_rent))
    .filter((rent): rent is number => rent !== undefined && rent > 0);
  return rents.length > 0 ? Math.min(...rents) : undefined;
}

function normalizeFloorPlan(raw: unknown): FloorPlan | undefined {
  const f = obj(raw);
  const beds = num(f.beds);
  const name = str(f.name) ?? (beds !== undefined ? (beds === 0 ? "Studio" : `${beds} bed`) : undefined);
  if (!name) return undefined;
  const min = num(f.min_price) ?? num(f.min_base_rent);
  const max = num(f.max_price) ?? num(f.max_base_rent);
  const price =
    min !== undefined && max !== undefined && max > min
      ? `${formatMoney(min)}–${formatMoney(max)}/mo`
      : min !== undefined
        ? `${formatMoney(min)}/mo`
        : undefined;
  return compact({
    name,
    beds,
    baths: num(f.baths),
    sqft: num(f.square_feet),
    price,
    image: imageUrl(f.image),
  });
}

/** The numbers buyers ask about first, then Zillow's own "at a glance" facts. */
function keyFacts(p: Json): { label: string; value: string }[] {
  const facts: { label: string; value: string }[] = [];
  const add = (label: string, value: string | undefined) => {
    if (!value) return;
    if (facts.some((fact) => fact.label.toLowerCase() === label.toLowerCase())) return;
    facts.push({ label, value: value.slice(0, MAX_FACT_LENGTH) });
  };
  const money = (value: unknown, suffix = "") => {
    const n = num(value);
    return n !== undefined && n > 0 ? `${formatMoney(n)}${suffix}` : undefined;
  };

  add("Type", str(p.home_type) ? humanize(str(p.home_type)!) : undefined);
  add("Year built", str(p.year_built));
  add("Lot", lotSize(p.lot_area));
  add("Price/sqft", money(p.price_per_square_foot));
  add("HOA", money(p.monthly_hoa_fee, "/mo"));
  add("Zestimate", money(p.zestimate));
  add("Rent Zestimate", money(p.rent_zestimate, "/mo"));
  add("Tax assessed value", money(p.tax_assessed_value));
  const taxRate = num(p.property_tax_rate);
  add("Property tax rate", taxRate !== undefined ? `${taxRate}%` : undefined);
  const soldDate = typeof p.sold_date === "string" ? formatDate(p.sold_date) : undefined;
  const lastSold = money(p.last_sold_price);
  add("Last sold", lastSold && soldDate ? `${lastSold} on ${soldDate}` : (lastSold ?? soldDate));

  for (const item of arr(p.at_a_glance)) {
    const label = str(obj(item).name);
    if (label) add(label, str(obj(item).value));
  }
  return facts;
}

/**
 * `facts_and_features` is group → section → fact, with keys that vary per
 * listing: { interior: { features: { has_fireplace: true, flooring: [...] } } }.
 * Rendered generically, so new keys show up without code changes.
 */
function factGroups(value: unknown): FactGroup[] {
  const groups: FactGroup[] = [];
  for (const [groupKey, groupValue] of Object.entries(obj(value))) {
    const loose: { label: string; value: string }[] = [];
    const sections: FactGroup["sections"] = [];
    for (const [key, v] of Object.entries(obj(groupValue))) {
      if (v && typeof v === "object" && !Array.isArray(v)) {
        const items = factItems(obj(v)).slice(0, MAX_FACTS_PER_SECTION);
        if (items.length > 0) sections.push({ title: humanize(key), items });
      } else {
        loose.push(...factItems({ [key]: v }));
      }
    }
    if (loose.length > 0) sections.unshift({ items: loose.slice(0, MAX_FACTS_PER_SECTION) });
    if (sections.length > 0) groups.push({ title: humanize(groupKey), sections });
  }
  return groups;
}

function factItems(section: Json, prefix = ""): { label: string; value: string }[] {
  const items: { label: string; value: string }[] = [];
  for (const [key, v] of Object.entries(section)) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      items.push(...factItems(obj(v), `${prefix}${humanize(key)}: `));
      continue;
    }
    const value = factValue(key, v);
    if (!value) continue;
    const label = typeof v === "boolean" ? key.replace(/^(has|is)_/, "") : key;
    items.push({ label: prefix + humanize(label), value: value.slice(0, MAX_FACT_LENGTH) });
  }
  return items;
}

function factValue(key: string, value: unknown): string | undefined {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string") return value.trim() || undefined;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return undefined;
    // Dates arrive as milliseconds since the epoch.
    if (/date/.test(key) && value > 1e11) {
      return formatDate(new Date(value).toISOString().slice(0, 10));
    }
    if (/year/.test(key)) return String(value);
    if (/amount|price|fee|tax|value|cost/.test(key)) return formatMoney(value);
    return formatNumber(value);
  }
  if (Array.isArray(value)) {
    const parts = value
      .map((entry) =>
        entry && typeof entry === "object"
          ? factItems(obj(entry))
              .map((item) => `${item.label}: ${item.value}`)
              .join(", ")
          : factValue(key, entry),
      )
      .filter(Boolean);
    return parts.join(value.some((entry) => entry && typeof entry === "object") ? "; " : ", ") || undefined;
  }
  return undefined;
}

function normalizePriceEvent(raw: unknown): PriceEvent {
  const e = obj(raw);
  const fraction = num(e.price_change_rate);
  const changePercent =
    num(e.extracted_price_change_rate) ?? (fraction !== undefined ? fraction * 100 : undefined);
  return compact({
    date: typeof e.date === "string" ? formatDate(e.date) : undefined,
    event: str(e.event),
    price: str(e.price),
    priceValue: num(e.extracted_price),
    changePercent: changePercent ? Math.round(changePercent * 10) / 10 : undefined,
    source: str(e.source),
  });
}

function normalizeTaxYear(raw: unknown): TaxYear | undefined {
  const t = obj(raw);
  const year = num(t.year);
  if (year === undefined) return undefined;
  return compact({ year, taxPaid: num(t.tax_paid), assessedValue: num(t.value) });
}

function normalizeSchool(raw: unknown): School | undefined {
  const s = obj(raw);
  const name = str(s.name);
  if (!name) return undefined;
  return compact({
    name,
    url: httpsUrl(s.link, anyHost),
    level: str(s.level),
    type: str(s.type),
    grades: str(s.grades),
    rating: num(s.rating),
    distanceMiles: num(s.distance),
  });
}

function contacts(p: Json): Contact[] {
  const list: Contact[] = [];
  const broker = obj(p.broker);
  const add = (role: string, person: unknown, company?: string) => {
    const name = str(obj(person).name);
    if (!name) return;
    list.push(
      compact({
        role,
        name,
        phone: str(obj(person).phone),
        company: company ?? str(obj(person).brokerage),
      }),
    );
  };

  add("Listing agent", p.listing_agent, str(broker.name));
  add("Co-listing agent", p.co_listing_agent, str(broker.name));
  add("Brokerage", broker);
  add("Buyer's agent", p.buyer_agent);
  add("Buyer's co-agent", p.co_buyer_agent);
  // Buildings report `listed_by` as plain text, with the phone beside it.
  add("Listed by", typeof p.listed_by === "string" ? { name: p.listed_by, phone: p.phone } : p.listed_by);
  return list;
}
