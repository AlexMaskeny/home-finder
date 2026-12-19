import type { HomesResult, Property } from "./schema";

/**
 * Made-up homes for the standalone preview: opening the widget's page in a
 * browser tab, outside ChatGPT, where there is no tool result to render.
 * Nothing here comes from Zillow, and none of it is sent by the MCP server.
 */

function placeholderPhoto(label: string, hue: number): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 640">` +
    `<rect width="960" height="640" fill="hsl(${hue} 30% 72%)"/>` +
    `<path d="M300 420V300l180-130 180 130v120z" fill="hsl(${hue} 30% 88%)"/>` +
    `<text x="480" y="520" font-family="sans-serif" font-size="34" text-anchor="middle" ` +
    `fill="hsl(${hue} 30% 28%)">${label}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function photos(count: number, hue: number): string[] {
  return Array.from({ length: count }, (_, i) =>
    placeholderPhoto(`Sample photo ${i + 1}`, hue + i * 18),
  );
}

const EMPTY = {
  highlights: [],
  keyFacts: [],
  facts: [],
  priceHistory: [],
  taxHistory: [],
  schools: [],
  floorPlans: [],
  openHouses: [],
  contacts: [],
};

export const SAMPLE_DETAILS: Property[] = [
  {
    ...EMPTY,
    kind: "home",
    zpid: "100000001",
    zillowUrl: "https://www.zillow.com/",
    addressLine1: "123 Example St",
    addressLine2: "Sampleville, TX 78700",
    neighborhood: "Old Sample",
    status: "For sale",
    statusDetail: "Active",
    timeOnZillow: "5 days",
    views: 1280,
    saves: 64,
    price: "$585,000",
    priceValue: 585000,
    zestimate: 579300,
    rentZestimate: 3150,
    beds: 3,
    baths: 2,
    sqft: 1865,
    homeType: "Single family",
    yearBuilt: 1998,
    description:
      "A made-up listing for previewing the widget outside ChatGPT. Light-filled single-story " +
      "home with an open kitchen, a covered patio and a fenced yard.\n\nWalking distance to the " +
      "sample park and the example farmers market.",
    highlights: ["Covered patio", "Updated kitchen", "Fenced yard"],
    keyFacts: [
      { label: "Type", value: "Single family" },
      { label: "Year built", value: "1998" },
      { label: "Lot", value: "7,405 sqft" },
      { label: "Price/sqft", value: "$314" },
      { label: "HOA", value: "$45/mo" },
      { label: "Zestimate", value: "$579,300" },
      { label: "Rent Zestimate", value: "$3,150/mo" },
      { label: "Property tax rate", value: "1.92%" },
    ],
    facts: [
      {
        title: "Interior",
        sections: [
          {
            title: "Bedrooms and bathrooms",
            items: [
              { label: "Bedrooms", value: "3" },
              { label: "Full bathrooms", value: "2" },
            ],
          },
          {
            title: "Features",
            items: [
              { label: "Flooring", value: "Hardwood, Tile" },
              { label: "Fireplace", value: "Yes" },
            ],
          },
        ],
      },
      {
        title: "Property",
        sections: [
          {
            title: "Parking",
            items: [
              { label: "Garage", value: "Yes" },
              { label: "Total spaces", value: "2" },
            ],
          },
        ],
      },
    ],
    priceHistory: [
      { date: "Dec 14, 2026", event: "Listed for sale", price: "$585,000", priceValue: 585000 },
      { date: "Jun 3, 2019", event: "Sold", price: "$412,000", priceValue: 412000, changePercent: 3.1 },
    ],
    taxHistory: [
      { year: 2025, taxPaid: 10480, assessedValue: 545000 },
      { year: 2024, taxPaid: 9930, assessedValue: 520000 },
    ],
    schools: [
      { name: "Sample Elementary", level: "Elementary", grades: "K-5", rating: 8, distanceMiles: 0.4 },
      { name: "Example High", level: "High", grades: "9-12", rating: 6, distanceMiles: 1.7 },
    ],
    openHouses: ["Dec 20, 2026, 1:00 PM – 3:00 PM"],
    contacts: [
      { role: "Listing agent", name: "Sam Sample", phone: "555-0100", company: "Example Realty" },
    ],
    mls: "Sample MLS · MLS #0000001",
    photos: photos(6, 200),
    photoCount: 6,
  },
  {
    ...EMPTY,
    kind: "home",
    zpid: "100000002",
    zillowUrl: "https://www.zillow.com/",
    addressLine1: "45 Placeholder Ave #2",
    addressLine2: "Sampleville, TX 78701",
    status: "For sale",
    timeOnZillow: "21 days",
    price: "$449,900",
    priceValue: 449900,
    beds: 2,
    baths: 2.5,
    sqft: 1320,
    homeType: "Townhouse",
    yearBuilt: 2015,
    description: "A made-up townhome for previewing the widget outside ChatGPT.",
    keyFacts: [
      { label: "Type", value: "Townhouse" },
      { label: "Year built", value: "2015" },
      { label: "HOA", value: "$210/mo" },
    ],
    photos: photos(3, 20),
    photoCount: 3,
  },
  {
    ...EMPTY,
    kind: "building",
    lotId: 1000000003,
    zillowUrl: "https://www.zillow.com/",
    name: "The Example Lofts",
    addressLine1: "9 Demo Blvd",
    addressLine2: "Sampleville, TX 78702",
    status: "For rent",
    price: "From $1,495/mo",
    priceValue: 1495,
    homeType: "Apartment",
    description: "A made-up apartment building for previewing the widget outside ChatGPT.",
    floorPlans: [
      { name: "S1", beds: 0, baths: 1, sqft: 480, price: "$1,495/mo" },
      { name: "A2", beds: 1, baths: 1, sqft: 690, price: "$1,820–$1,990/mo" },
    ],
    contacts: [{ role: "Listed by", name: "Example Property Management", phone: "555-0101" }],
    // No photos: shows the placeholder.
    photos: [],
    photoCount: 0,
  },
];

const NOTES = [
  "Best match: single story, inside the budget, walkable to the park.",
  "Smaller, but the newest of the three and the lowest price.",
  undefined,
];

export const SAMPLE_RESULT: HomesResult = {
  title: "Sample homes (preview data, not from Zillow)",
  homes: SAMPLE_DETAILS.map((property, index) => ({
    kind: property.kind,
    zpid: property.zpid,
    lotId: property.lotId,
    zillowUrl: property.zillowUrl,
    name: property.name,
    addressLine1: property.addressLine1,
    addressLine2: property.addressLine2,
    status: property.status,
    price: property.price,
    priceValue: property.priceValue,
    beds: property.beds,
    baths: property.baths,
    sqft: property.sqft,
    homeType: property.homeType,
    photo: property.photos[0],
    note: NOTES[index],
  })),
};
