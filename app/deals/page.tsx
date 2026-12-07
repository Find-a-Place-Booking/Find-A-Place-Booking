import type { Metadata } from "next";
import Link from "next/link";

import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { PropertyCard } from "@/components/PropertyCard";
import { getPublishedProperties } from "@/lib/public/listings";
import { annotateAndSortPartnerFirst } from "@/lib/public/partner-priority";
import { isCampingOrRv } from "@/lib/public/stay-type-order";

// Remaining offer redemptions are read from the live listing index on each request.
export const dynamic = "force-dynamic";

const title = "Save 25% on Selected Stays";
const description =
  "Explore limited introductory offers from independent Find A Place hosts and save 25% on lodging for eligible bookings. Dates and availability apply.";
const shareImage = "/media/find-a-place-hero-poster.jpg";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/deals" },
  openGraph: {
    type: "website",
    siteName: "Find A Place Booking",
    title: `${title} | Find A Place Booking`,
    description,
    url: "/deals",
    images: [{ url: shareImage, alt: "Find A Place Booking getaways" }],
  },
  twitter: {
    card: "summary_large_image",
    title: `${title} | Find A Place Booking`,
    description,
    images: [shareImage],
  },
};

export default async function DealsPage() {
  const published = await getPublishedProperties({ featuredPriority: true });
  // Match the existing homepage introductory offer collection exactly.
  const deals = await annotateAndSortPartnerFirst(
    published.filter(
      (stay) => Number(stay.introOfferRemaining || 0) > 0 && !isCampingOrRv(stay.type, stay.name),
    ),
  );

  return (
    <>
      <Header />
      <main className="results-main">
        <section className="marketplace-section marketplace-band" aria-labelledby="deals-heading">
          <div className="shell">
            <div className="section-heading marketplace-heading">
              <div>
                <p className="eyebrow dark">Limited introductory offers</p>
                <h1 id="deals-heading">Save 25% on your next getaway.</h1>
                <p>Find a cabin, cottage or one-of-a-kind stay and save 25% on lodging for eligible bookings with participating hosts.</p>
                <p>Offers have limited redemptions and are subject to dates and availability. Taxes and fees are not discounted.</p>
              </div>
              <Link className="under-link" href="/stays" prefetch={false}>
                Browse all stays →
              </Link>
            </div>
            {deals.length > 0 ? (
              <>
                <p>{deals.length} {deals.length === 1 ? "participating stay" : "participating stays"} with offers currently listed. Select a stay to check dates and see your booking total.</p>
                <div className="home-property-grid">
                  {deals.map((property) => (
                    <PropertyCard key={property.slug} property={property} surface="deals_page" />
                  ))}
                </div>
              </>
            ) : (
              <div>
                <h2>No introductory offers to display right now.</h2>
                <p>Check back for new offers, or explore all of our published stays.</p>
                <Link className="under-link" href="/stays" prefetch={false}>Find your next stay →</Link>
              </div>
            )}
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
