/**
 * Formatting shared by the server (the text the model reads) and the widgets.
 * Fixed to en-US: Zillow lists US homes in dollars, square feet and acres.
 */

const integer = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function formatNumber(value: number): string {
  return (Number.isInteger(value) ? integer : decimal).format(value);
}

export function formatMoney(value: number): string {
  return `$${integer.format(Math.round(value))}`;
}

export function formatPercent(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return `${rounded > 0 ? "+" : ""}${rounded}%`;
}

/** "3 bd · 2 ba · 1,865 sqft", leaving out what isn't known. */
export function factsLine(home: { beds?: number; baths?: number; sqft?: number }): string {
  const parts: string[] = [];
  if (home.beds !== undefined) parts.push(home.beds === 0 ? "Studio" : `${formatNumber(home.beds)} bd`);
  if (home.baths !== undefined) parts.push(`${formatNumber(home.baths)} ba`);
  if (home.sqft !== undefined) parts.push(`${formatNumber(home.sqft)} sqft`);
  return parts.join(" · ");
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * "2026-07-12" → "Jul 12, 2026" and "2026-07-12T14:00:00" → "Jul 12, 2026, 2:00 PM".
 * Read from the text itself, with no time zone conversion: Zillow reports
 * local dates and times. Anything else is returned unchanged.
 */
export function formatDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(value);
  if (!match) return value;
  const [, year, month, day, hour, minute] = match;
  const name = MONTHS[Number(month) - 1];
  if (!name) return value;
  const date = `${name} ${Number(day)}, ${year}`;
  if (hour === undefined) return date;
  const h = Number(hour);
  return `${date}, ${h % 12 || 12}:${minute} ${h < 12 ? "AM" : "PM"}`;
}
