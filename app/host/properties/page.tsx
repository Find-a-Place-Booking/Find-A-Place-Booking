import Link from "next/link";

import {
  createPropertyFromOnboarding,
  duplicatePropertySetup,
  setPropertyMarketplaceVisibility,
} from "@/app/host/properties/actions";
import { DashboardShell } from "@/components/DashboardShell";
import { PropertyPublicationControl } from "@/components/PropertyPublicationControl";
import { createClient } from "@/lib/supabase/server";
import {
  getHostProperties,
  getPropertyCreationState,
} from "@/lib/host/properties";

import styles from "./properties.module.css";

function money(cents: number | null) {
  if (cents == null) return "Rate not set";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

function statusLabel(status: string) {
  if (status === "PAUSED") return "Disabled";
  return status
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (value) => value.toUpperCase());
}

export default async function PropertiesPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    marketplace?: string;
    marketplace_error?: string;
    copy_error?: string;
  }>;
}) {
  const [query, properties, creation] = await Promise.all([
    searchParams,
    getHostProperties(),
    getPropertyCreationState(),
  ]);

  const supabase = await createClient();
  const propertyIds = properties.map((property) => property.id);
  const videos = new Map<string, { main: boolean; seconds: number }>();
  const cancellationByProperty = new Map<string, string>();

  if (propertyIds.length) {
    const { data: units } = await supabase
      .from("property_units")
      .select("id,property_id,cancellation_policy")
      .in("property_id", propertyIds)
      .eq("is_primary", true);

    if (units?.length) {
      const owners = new Map<string, string>();
      for (const unit of units) owners.set(unit.id, unit.property_id);
      const { data: rows, error } = await supabase
        .from("property_videos")
        .select("unit_id,is_primary,duration_seconds")
        .in("unit_id", Array.from(owners.keys()));
      if (error) console.warn("Host video summary unavailable", error.code);
      for (const row of rows ?? []) {
        const propertyId = owners.get(row.unit_id);
        if (propertyId) videos.set(propertyId, {
          main: Boolean(row.is_primary),
          seconds: Math.round(Number(row.duration_seconds) || 0),
        });
      }
    }

    for (const unit of units ?? []) {
      cancellationByProperty.set(
        unit.property_id as string,
        (unit.cancellation_policy as string | null) || "",
      );
    }
  }

  function hasSpecificCancellation(propertyId: string) {
    const value = (
      cancellationByProperty.get(propertyId) || ""
    ).trim().toLowerCase();

    return Boolean(
      value &&
        !["flexible", "moderate", "firm", "strict"].includes(value) &&
        value.length >= 20,
    );
  }

  const readyDraft = creation.readyDraft;
  const canCreateFromDraft = Boolean(
    readyDraft && !readyDraft.created_property_id,
  );

  return (
    <DashboardShell active="Properties" title="Properties">
      <div className="dash-toolbar">
        <div>
          <p>
            Manage your listings and control which published properties are
            currently visible in the Find A Place marketplace. Open a draft
            to finish its setup, then use Publish listing in Marketplace visibility
            near the bottom of its editor. Eligible listings go live immediately.
          </p>
        </div>
        <div className="property-toolbar-actions">
          <Link
            className="button button-small button-quiet"
            href="/host/onboarding"
          >
            Host setup
          </Link>
          <Link
            className="button button-small"
            href="/host/properties/new"
          >
            + Add property
          </Link>
        </div>
      </div>

      {query.error ? (
        <div className={`admin-message error ${styles.notice}`}>
          We couldn&apos;t create the property. Please try again, or contact
          Find A Place if the problem continues.
        </div>
      ) : null}

      {query.copy_error ? (
        <div className={`admin-message error ${styles.notice}`}>
          Could not copy that property. Nothing was changed on your existing listings.
        </div>
      ) : null}

      {query.marketplace === "disabled" ? (
        <div className={`admin-message success ${styles.notice}`}>
          <strong>Listing disabled.</strong> It has been removed from the
          public marketplace. Existing reservations and calendar records were
          left intact.
        </div>
      ) : null}

      {query.marketplace === "enabled" ? (
        <div className={`admin-message success ${styles.notice}`}>
          <strong>Listing enabled.</strong> It is public in the marketplace
          again.
        </div>
      ) : null}

      {query.marketplace_error ? (
        <div className={`admin-message error ${styles.notice}`}>
          {query.marketplace_error}
        </div>
      ) : null}

      {canCreateFromDraft ? (
        <section className="property-draft-import">
          <div>
            <p className="eyebrow dark">Saved setup</p>
            <h2>
              Create your first property from the details you already entered.
            </h2>
            <p>
              We can carry over the property name, location, capacity,
              amenities, policies, rates, fees and calendar preference from
              your host setup so you do not have to enter them twice.
            </p>
          </div>
          <form action={createPropertyFromOnboarding}>
            <input
              type="hidden"
              name="organizationId"
              value={readyDraft!.organization_id}
            />
            <button className="button" type="submit">
              Create property from saved setup →
            </button>
          </form>
        </section>
      ) : null}

      <section className="panel real-property-table">
        {properties.length ? (
          <div className={styles.list}>
            {properties.map((property) => {
              const video = videos.get(property.id);
              const isLive = property.status === "PUBLISHED";
              const isPaused = property.status === "PAUSED";

              return (
                <div className={styles.row} key={property.id}>
                  <Link
                    href={`/host/properties/${property.slug}`}
                    className={styles.identity}
                  >
                    <div className={styles.thumb}>
                      {property.coverImageUrl ? (
                        <img
                          src={property.coverImageUrl}
                          alt={`${property.name} cover`}
                        />
                      ) : (
                        <span>
                          {property.imageCount
                            ? `${property.imageCount} photo${
                                property.imageCount === 1 ? "" : "s"
                              }`
                            : "No photos"}
                        </span>
                      )}
                    </div>

                    <div className={styles.copy}>
                      <strong>{property.name}</strong>
                      <span>
                        {[
                          property.propertyType,
                          property.publicArea ||
                            [property.city, property.state]
                              .filter(Boolean)
                              .join(", "),
                        ]
                          .filter(Boolean)
                          .join(" · ") || "Location not complete"}
                      </span>
                      {video && (
                        <small style={{ color: "#11634e", fontWeight: 700, whiteSpace: "normal" }}>
                          ✓ Video saved{video.seconds ? " · " + video.seconds + " sec" : ""}
                          {video.main ? " · Main media" : ""}
                        </small>
                      )}
                      <small
                        className={
                          isLive
                            ? styles.live
                            : isPaused
                              ? styles.paused
                              : undefined
                        }
                      >
                        {isLive
                          ? "Enabled · live in marketplace"
                          : isPaused
                            ? "Disabled · hidden from marketplace"
                            : "Not published yet"}
                      </small>
                    </div>
                  </Link>

                  <div className={styles.stat}>
                    <small>Status</small>
                    <strong>{statusLabel(property.status)}</strong>
                  </div>

                  <div className={styles.stat}>
                    <small>Capacity</small>
                    <strong>
                      {property.maxGuests
                        ? `${property.maxGuests} guests`
                        : "Not set"}
                    </strong>
                  </div>

                  <div className={`${styles.stat} ${styles.rate}`}>
                    <small>Weeknight</small>
                    <strong>{money(property.weeknightCents)}</strong>
                  </div>

                  <div className={styles.actions}>
                    {video && (
                      <Link className={styles.edit}
                        prefetch={false}
                        href={`/host/properties/${property.slug}#property-video`}
                        aria-label={`Preview video for ${property.name}`}>
                        Preview video
                      </Link>
                    )}
                    {isLive ? (
                      <form action={setPropertyMarketplaceVisibility}>
                        <input
                          type="hidden"
                          name="propertyId"
                          value={property.id}
                        />
                        <input
                          type="hidden"
                          name="slug"
                          value={property.slug}
                        />
                        <input type="hidden" name="returnTo" value="list" />
                        <input type="hidden" name="intent" value="DISABLE" />
                        <button
                          className={`${styles.toggle} ${styles.disable}`}
                          type="submit"
                        >
                          Disable listing
                        </button>
                      </form>
                    ) : isPaused ? (
                      <PropertyPublicationControl
                        mode="enable"
                        propertyId={property.id}
                        slug={property.slug}
                        returnTo="list"
                        missingCancellation={
                          !hasSpecificCancellation(property.id)
                        }
                      />
                    ) : null}

                    <form action={duplicatePropertySetup}>
                      <input type="hidden" name="sourcePropertyId" value={property.id} />
                      <button
                        type="submit"
                        className={styles.edit}
                        title="Copy listing details, amenities, house rules and base rates into a new draft. Photos, address, taxes, calendars and bookings stay separate."
                      >
                        Copy setup
                      </button>
                    </form>
                    <Link
                      className={styles.edit}
                      href={`/host/properties/${property.slug}`}
                    >
                      {isLive || isPaused ? "Edit property" : "Finish & publish"}
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="panel-empty panel-empty-large">
            <strong>No properties yet.</strong>
            <span>
              {canCreateFromDraft
                ? "Use your saved setup above to create the first property."
                : "Add a property to start building your listing."}
            </span>
            <Link
              className="button button-small"
              href="/host/properties/new"
            >
              Add a property
            </Link>
          </div>
        )}
      </section>
    </DashboardShell>
  );
}
