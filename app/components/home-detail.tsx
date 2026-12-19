"use client";

import type { ReactNode } from "react";
import { factsLine, formatMoney, formatNumber, formatPercent } from "@/lib/zillow/format";
import type { HomeSummary, Property } from "@/lib/zillow/schema";
import { PhotoCarousel } from "./photo-carousel";
import { ExternalLink, Photo } from "./ui";

/**
 * Everything about one home: the photo gallery and headline beside each
 * other when there's room, then the sections Zillow's listing has, each
 * left out when the listing has nothing for it.
 *
 * `details` can be missing while it loads, or when it couldn't be loaded:
 * the summary from the list still renders, with the link to Zillow.
 */
export function HomeDetail({
  home,
  details,
  loading,
}: {
  home: HomeSummary;
  details: Property | undefined;
  loading: boolean;
}) {
  const photos = details && details.photos.length > 0 ? details.photos : home.photo ? [home.photo] : [];
  const facts = [factsLine(home), home.homeType].filter(Boolean).join(" · ");
  const price =
    home.price ??
    (details?.zestimate !== undefined ? `${formatMoney(details.zestimate)} Zestimate` : "Price not listed");
  const morePhotos = details ? details.photoCount - details.photos.length : 0;

  return (
    <article className="flex min-w-0 flex-col gap-5">
      <div className="grid gap-5 min-[1100px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] min-[1100px]:items-start">
        {photos.length > 0 && (
          <div className="flex min-w-0 flex-col gap-1">
            <PhotoCarousel photos={photos} subject={home.addressLine1} />
            {morePhotos > 0 && (
              <p className="text-xs text-text-tertiary">
                <ExternalLink href={home.zillowUrl}>
                  {morePhotos} more {morePhotos === 1 ? "photo" : "photos"} on Zillow
                </ExternalLink>
              </p>
            )}
          </div>
        )}

        <header className="flex flex-col gap-1.5">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-text-secondary">
            {home.status && (
              <span className="rounded-full border border-border-primary px-2 py-0.5 text-xs font-medium text-text-primary">
                {home.status}
              </span>
            )}
            {details?.statusDetail && details.statusDetail !== home.status && (
              <span>{details.statusDetail}</span>
            )}
            {details?.timeOnZillow && <span>{details.timeOnZillow} on Zillow</span>}
          </p>
          <p className="text-2xl font-semibold text-text-primary">{price}</p>
          {facts && <p className="text-base text-text-primary">{facts}</p>}
          <h2 className="text-base text-text-secondary">
            {home.name && home.name !== home.addressLine1 && (
              <span className="font-medium text-text-primary">{home.name} · </span>
            )}
            {[home.addressLine1, home.addressLine2].filter(Boolean).join(", ")}
          </h2>
          {details?.neighborhood && (
            <p className="text-sm text-text-tertiary">{details.neighborhood}</p>
          )}
          {home.note && (
            <p className="mt-1 rounded-md bg-background-secondary p-3 text-sm text-text-primary">
              {home.note}
            </p>
          )}
          <p className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-sm font-medium text-text-primary">
            <ExternalLink href={home.zillowUrl}>View on Zillow</ExternalLink>
            {details?.virtualTourUrl && (
              <ExternalLink href={details.virtualTourUrl}>3D tour</ExternalLink>
            )}
          </p>
        </header>
      </div>

      {details ? (
        <Sections property={details} />
      ) : (
        <p role="status" className="text-sm text-text-secondary">
          {loading
            ? "Loading the details…"
            : "The details couldn't be loaded here. The full listing is on Zillow."}
        </p>
      )}
    </article>
  );
}

function Sections({ property: p }: { property: Property }) {
  return (
    <>
      {p.keyFacts.length > 0 && (
        <Section title="Key facts">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 min-[640px]:grid-cols-4">
            {p.keyFacts.map((fact) => (
              <div key={fact.label} className="flex min-w-0 flex-col">
                <dt className="text-xs text-text-tertiary">{fact.label}</dt>
                <dd className="text-sm font-medium break-words text-text-primary">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </Section>
      )}

      {(p.description || p.highlights.length > 0) && (
        <Section title={p.kind === "building" ? "About this building" : "About this home"}>
          {p.highlights.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {p.highlights.map((highlight) => (
                <li
                  key={highlight}
                  className="rounded-full bg-background-secondary px-2.5 py-1 text-xs text-text-primary"
                >
                  {highlight}
                </li>
              ))}
            </ul>
          )}
          {p.description?.split(/\n{2,}/).map((paragraph, i) => (
            <p key={i} className="max-w-prose text-sm leading-relaxed whitespace-pre-line text-text-secondary">
              {paragraph}
            </p>
          ))}
        </Section>
      )}

      {p.openHouses.length > 0 && (
        <Section title="Open houses">
          <ul className="text-sm text-text-primary">
            {p.openHouses.map((openHouse) => (
              <li key={openHouse}>{openHouse}</li>
            ))}
          </ul>
        </Section>
      )}

      {p.floorPlans.length > 0 && (
        <Section title="Floor plans">
          <ul className="flex flex-col divide-y divide-border-secondary">
            {p.floorPlans.map((plan, i) => (
              <li key={i} className="flex items-center gap-3 py-2 text-sm">
                {plan.image && (
                  <span className="block aspect-[4/3] w-24 shrink-0 overflow-hidden rounded-md">
                    <Photo src={plan.image} alt={`Floor plan: ${plan.name}`} contain />
                  </span>
                )}
                <span className="flex flex-1 flex-wrap items-baseline justify-between gap-x-4">
                  <span className="text-text-primary">
                    <span className="font-medium">{plan.name}</span>
                    {factsLine(plan) && (
                      <span className="text-text-secondary"> · {factsLine(plan)}</span>
                    )}
                  </span>
                  {plan.price && <span className="font-medium text-text-primary">{plan.price}</span>}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {p.facts.length > 0 && (
        <Section title="Facts and features">
          <div className="flex flex-col divide-y divide-border-secondary">
            {p.facts.map((group, i) => (
              <details key={group.title} open={i === 0} className="group py-2">
                <summary className="cursor-pointer rounded-sm py-1 text-sm font-medium text-text-primary focus-visible:ring-2 focus-visible:ring-ring-primary focus-visible:outline-none">
                  {group.title}
                </summary>
                <div className="grid gap-x-8 gap-y-4 pt-2 pb-1 min-[640px]:grid-cols-2">
                  {group.sections.map((section, j) => (
                    <div key={j} className="flex min-w-0 flex-col gap-1">
                      {section.title && (
                        <h4 className="text-xs font-medium tracking-wide text-text-tertiary uppercase">
                          {section.title}
                        </h4>
                      )}
                      <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3 gap-y-1 text-sm">
                        {section.items.map((item, k) => (
                          <div key={k} className="contents">
                            <dt className="text-text-secondary">{item.label}</dt>
                            <dd className="break-words text-text-primary">{item.value}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ))}
                </div>
              </details>
            ))}
          </div>
        </Section>
      )}

      {p.priceHistory.length > 0 && (
        <Section title="Price history">
          <Table
            columns={["Date", "Event", "Price"]}
            rows={p.priceHistory.map((event) => [
              event.date ?? "–",
              event.event ?? "–",
              <>
                {event.price ?? (event.priceValue !== undefined ? formatMoney(event.priceValue) : "–")}
                {event.changePercent !== undefined && (
                  <span className="text-text-tertiary"> ({formatPercent(event.changePercent)})</span>
                )}
              </>,
            ])}
          />
        </Section>
      )}

      {p.taxHistory.length > 0 && (
        <Section title="Tax history">
          <Table
            columns={["Year", "Property taxes", "Tax assessment"]}
            rows={p.taxHistory.map((year) => [
              String(year.year),
              year.taxPaid !== undefined ? formatMoney(year.taxPaid) : "–",
              year.assessedValue !== undefined ? formatMoney(year.assessedValue) : "–",
            ])}
          />
        </Section>
      )}

      {p.schools.length > 0 && (
        <Section title="Nearby schools">
          <ul className="flex flex-col gap-2">
            {p.schools.map((school, i) => (
              <li key={i} className="flex items-center gap-3 text-sm">
                <span
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-background-secondary text-xs font-semibold text-text-primary tabular-nums"
                  aria-label={
                    school.rating !== undefined ? `Rated ${school.rating} out of 10` : "Not rated"
                  }
                >
                  {school.rating !== undefined ? `${formatNumber(school.rating)}/10` : "–"}
                </span>
                <span className="flex min-w-0 flex-col">
                  {school.url ? (
                    <ExternalLink href={school.url} className="text-text-primary">
                      {school.name}
                    </ExternalLink>
                  ) : (
                    <span className="text-text-primary">{school.name}</span>
                  )}
                  <span className="text-xs text-text-tertiary">
                    {[
                      school.level,
                      school.type,
                      school.grades && `Grades ${school.grades}`,
                      school.distanceMiles !== undefined && `${formatNumber(school.distanceMiles)} mi`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {p.contacts.length > 0 && (
        <Section title="Listed by">
          <ul className="flex flex-col gap-1 text-sm">
            {p.contacts.map((contact, i) => (
              <li key={i} className="text-text-primary">
                <span className="text-text-secondary">{contact.role}: </span>
                {[contact.name, contact.company, contact.phone].filter(Boolean).join(" · ")}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <footer className="flex flex-col gap-1 border-t border-border-secondary pt-4 text-xs text-text-tertiary">
        <p>
          Listing information from Zillow{p.mls ? ` (${p.mls})` : ""}. It can be out of date:{" "}
          <ExternalLink href={p.zillowUrl}>check the listing on Zillow</ExternalLink> for the
          current price and status.
        </p>
        {(p.views !== undefined || p.saves !== undefined) && (
          <p>
            {[
              p.views !== undefined && `${formatNumber(p.views)} views`,
              p.saves !== undefined && `${formatNumber(p.saves)} saves`,
            ]
              .filter(Boolean)
              .join(" · ")}{" "}
            on Zillow
          </p>
        )}
      </footer>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-border-secondary pt-4">
      <h3 className="text-base font-semibold text-text-primary">{title}</h3>
      {children}
    </section>
  );
}

/** A small table whose last column holds amounts. */
function Table({ columns, rows }: { columns: string[]; rows: ReactNode[][] }) {
  const align = (i: number) => (i === columns.length - 1 ? "text-right" : "text-left");
  return (
    <div className="overflow-x-auto">
      <table className="w-full max-w-2xl border-collapse text-sm">
        <thead>
          <tr>
            {columns.map((column, i) => (
              <th
                key={column}
                scope="col"
                className={`border-b border-border-primary py-1.5 pr-3 text-xs font-medium text-text-tertiary last:pr-0 ${align(i)}`}
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r}>
              {row.map((cell, i) => (
                <td
                  key={i}
                  className={`border-b border-border-secondary py-1.5 pr-3 text-text-primary tabular-nums last:pr-0 ${align(i)}`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
