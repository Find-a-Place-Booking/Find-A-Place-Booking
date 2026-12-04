"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js/pure";
import type { Stripe } from "@stripe/stripe-js";

import { GuestPolicyAcceptance } from "@/components/GuestPolicyAcceptance";
import { GuestVerification } from "@/components/GuestVerification";
import { TurnstileWidget, type BookingSecurityHandle } from "@/components/TurnstileWidget";
import { saveCheckoutResume, clearCheckoutResume } from "@/lib/bookings/browser-checkout-resume";
import styles from "./GuestCheckout.module.css";

type PropertySummary = {
  unitId: string;
  slug: string;
  name: string;
  location: string;
  image?: string | null;
  maxGuests: number;
  addOns: Array<{
    id: string;
    name: string;
    description: string | null;
    amountCents: number;
    calculation: string;
  }>;
};

type Props = {
  property: PropertySummary;
  checkIn: string;
  checkOut: string;
  guests: number;
  publishableKey: string;
  testMode: boolean;
  turnstileSiteKey: string;
  initialReservationId?: string | null;
  initialCheckoutToken?: string | null;
  initialPromotionCode?: string;
};

type PricingQuote = {
  currency?: string;
  lodging_subtotal_before_discount_cents?: number;
  lodging_subtotal_cents?: number;
  discount_cents?: number;
  promotion?: {
    code?: string;
    label?: string;
  } | null;
  fee_lines?: Array<{
    id: string;
    type: string;
    label: string;
    amount_cents: number;
  }>;
  add_on_lines?: Array<{
    id: string;
    name: string;
    calculation: string;
    amount_cents: number;
  }>;
  pre_tax_total_cents?: number;
};

type Hold = {
  reservationId: string;
  checkoutToken: string;
  confirmationCode: string;
  holdExpiresAt: string;
  guestTotalCents: number;
  taxTotalCents: number;
  platformCommissionCents: number;
  commissionRateBps: number;
  quote?: PricingQuote | null;
};

type BookingStatus = {
  reservationId: string;
  confirmationCode: string;
  status: string;
  paymentStatus: string;
  holdExpiresAt?: string | null;
  guestTotalCents: number;
  taxTotalCents: number;
  platformCommissionCents: number;
  pricingSnapshot?: PricingQuote | null;
};

function money(cents: number, currency = "USD") {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(cents / 100);
}

function addOnChargeLabel(calculation: string) {
  if (calculation === "PER_NIGHT") return "per night";
  if (calculation === "PER_PERSON") return "per guest";
  if (calculation === "PER_PERSON_PER_NIGHT") return "per guest / night";
  return "per stay";
}

function persistCheckoutInUrl(
  reservationId: string,
  checkoutToken: string,
) {
  const url = new URL(window.location.href);
  url.searchParams.set("reservationId", reservationId);
  url.searchParams.set("checkoutToken", checkoutToken);
  window.history.replaceState(window.history.state, "", url.toString());
}

function clearCheckoutFromUrl() {
  const url = new URL(window.location.href);
  url.searchParams.delete("reservationId");
  url.searchParams.delete("checkoutToken");
  window.history.replaceState(window.history.state, "", url.toString());
}

function confirmedUrl(
  reservationId: string,
  checkoutToken: string,
  confirmationCode: string,
) {
  return (
    `${window.location.origin}/booking/confirmed` +
    `?reservationId=${encodeURIComponent(reservationId)}` +
    `&checkoutToken=${encodeURIComponent(checkoutToken)}` +
    `&code=${encodeURIComponent(confirmationCode)}`
  );
}

function StripePaymentForm({
  reservationId,
  checkoutToken,
  confirmationCode,
  amountCents,
  currency,
  testMode,
}: {
  reservationId: string;
  checkoutToken: string;
  confirmationCode: string;
  amountCents: number;
  currency?: string;
  testMode: boolean;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (!stripe || !elements || busy) return;

    setBusy(true);
    setError(null);

    const returnUrl = confirmedUrl(
      reservationId,
      checkoutToken,
      confirmationCode,
    );

    const result = await stripe.confirmPayment({
      elements,
      confirmParams: {
        return_url: returnUrl,
      },
      redirect: "if_required",
    });

    if (result.error) {
      setError(
        result.error.message || "Stripe could not complete the payment.",
      );
      setBusy(false);
      return;
    }

    clearCheckoutResume();
    window.location.assign(returnUrl);
  }

  return (
    <form className={styles.paymentForm} onSubmit={submit}>
      {!testMode ? (
        <div className={styles.paymentSecurityBanner}>
          <span className={styles.securityIcon} aria-hidden="true">🔒</span>
          <div>
            <strong>Your payment is secure</strong>
            <span>
              Payment is securely processed by Stripe. Find A Place does not
              store your card details.
            </span>
          </div>
        </div>
      ) : null}

      <PaymentElement />

      {error ? <div className={styles.error}>{error}</div> : null}

      <button
        className={`button button-full ${styles.payButton}`}
        type="submit"
        disabled={!stripe || busy}
      >
        {busy
          ? "Confirming your stay…"
          : `Pay ${money(amountCents, currency || "USD")} & confirm stay`}
      </button>

      {testMode ? (
        <small>
          Stripe test mode. Use 4242 4242 4242 4242 with any future expiry.
        </small>
      ) : (
        <>
          <div className={styles.paymentTrust}>
            <strong>Secure payment powered by Stripe</strong>
            <span>
              Your payment details go directly through Stripe&apos;s secure
              payment form.
            </span>
          </div>
          <div className={styles.paymentHelp}>
            <span>Questions before you book?</span>
            <a href="/help">Get help</a>
          </div>
        </>
      )}
    </form>
  );
}

export function GuestCheckout({
  property,
  checkIn,
  checkOut,
  guests,
  publishableKey,
  testMode,
  turnstileSiteKey,
  initialReservationId,
  initialCheckoutToken,
  initialPromotionCode = "",
}: Props) {
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [pets, setPets] = useState(0);
  const [selectedAddOnIds, setSelectedAddOnIds] = useState<string[]>([]);
  const [promotionCode, setPromotionCode] = useState(initialPromotionCode);
  const [hold, setHold] = useState<Hold | null>(null);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [identityStripePromise, setIdentityStripePromise] =
    useState<PromiseLike<Stripe | null> | null>(null);
  const [paymentStripePromise, setPaymentStripePromise] =
    useState<PromiseLike<Stripe | null> | null>(null);
  const [busy, setBusy] = useState(
    Boolean(initialReservationId && initialCheckoutToken),
  );
  const [error, setError] = useState<string | null>(null);
  const [holdSecondsLeft, setHoldSecondsLeft] = useState<number | null>(null);
  const [verificationComplete, setVerificationComplete] = useState(false);
  const [policyComplete, setPolicyComplete] = useState(false);
  const securityRef = useRef<BookingSecurityHandle | null>(null);
  const submittingHold = useRef(false);
  const [resuming, setResuming] = useState(Boolean(initialReservationId && initialCheckoutToken));
  const [resumeFailed, setResumeFailed] = useState(false);

  const resetExpiredCheckout = useCallback((message?: string) => {
    clearCheckoutResume();
    clearCheckoutFromUrl();
    setResuming(false);
    setResumeFailed(false);
    setHold(null);
    setClientSecret(null);
    setPaymentStripePromise(null);
    setVerificationComplete(false);
    setPolicyComplete(false);
    setHoldSecondsLeft(null);
    setError(
      message ||
        "Your hold expired. Your details are still here—confirm the dates and continue again.",
    );
  }, []);

  useEffect(() => {
    // Keep the platform Stripe.js instance available for the optional
    // identity-verification feature. With the default feature flag off,
    // no Identity session is created and it is not a booking gate.
    setIdentityStripePromise(loadStripe(publishableKey));
  }, [publishableKey]);

  const startPayment = useCallback(async (targetHold: Hold) => {
    setBusy(true);
    setError(null);

    try {
      const paymentResponse = await fetch("/api/booking/payment-intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reservationId: targetHold.reservationId,
          checkoutToken: targetHold.checkoutToken,
        }),
      });

      const paymentPayload = await paymentResponse.json();

      if (
        paymentResponse.ok &&
        paymentPayload.reservationStatus === "CONFIRMED"
      ) {
        clearCheckoutResume();
        window.location.replace(
          confirmedUrl(
            targetHold.reservationId,
            targetHold.checkoutToken,
            paymentPayload.confirmationCode || targetHold.confirmationCode,
          ),
        );
        return;
      }

      if (!paymentResponse.ok) {
        const paymentErrorMessage =
          paymentPayload.error || "Unable to start Stripe payment.";

        if (
          paymentResponse.status === 409 &&
          /hold expired|dates changed/i.test(paymentErrorMessage)
        ) {
          resetExpiredCheckout(
            `${paymentErrorMessage} Your contact details and selections are still here.`,
          );
          return;
        }

        throw new Error(paymentErrorMessage);
      }

      if (paymentPayload.paymentIntentStatus === "succeeded") {
        clearCheckoutResume();
        window.location.replace(
          confirmedUrl(
            targetHold.reservationId,
            targetHold.checkoutToken,
            targetHold.confirmationCode,
          ),
        );
        return;
      }

      if (!paymentPayload.clientSecret || !paymentPayload.connectedAccountId) {
        throw new Error("Stripe payment session is unavailable.");
      }

      if (paymentPayload.holdExpiresAt) {
        setHold((current) =>
          current?.reservationId === targetHold.reservationId
            ? {
                ...current,
                holdExpiresAt: paymentPayload.holdExpiresAt,
              }
            : current,
        );
      }

      // Direct-charge PaymentIntents live on the host's connected Stripe
      // account, so Stripe.js must be initialized in that account context.
      setPaymentStripePromise(
        loadStripe(publishableKey, {
          stripeAccount: paymentPayload.connectedAccountId,
        }),
      );
      setClientSecret(paymentPayload.clientSecret);
    } catch (paymentError) {
      setError(
        paymentError instanceof Error
          ? paymentError.message
          : "Unable to start Stripe payment.",
      );
    } finally {
      setBusy(false);
    }
  }, [publishableKey, resetExpiredCheckout]);

  useEffect(() => {
    if (!initialReservationId || !initialCheckoutToken) return;

    const reservationId = initialReservationId;
    const checkoutToken = initialCheckoutToken;
    let cancelled = false;

    async function resumeExistingReservation() {
      setResuming(true);
      setResumeFailed(false);
      setBusy(true);
      setError(null);

      try {
        const statusResponse = await fetch(
          `/api/booking/status?reservationId=${encodeURIComponent(
            reservationId,
          )}&checkoutToken=${encodeURIComponent(checkoutToken)}`,
          { cache: "no-store" },
        );

        const statusPayload = await statusResponse.json().catch(() => null);
        if (cancelled) return;

        if ((statusResponse.status === 403 && statusPayload?.error === "Booking access could not be verified.") ||
            (statusResponse.status === 404 && statusPayload?.error === "Reservation not found.")) {
          resetExpiredCheckout("This reservation link could not be reopened. Recheck availability to start again.");
          return;
        }
        if (!statusResponse.ok || !statusPayload) {
          throw new Error(
            statusPayload?.error || "Unable to recover this booking.",
          );
        }

        const status = statusPayload as BookingStatus;

        if (status.status === "CONFIRMED") {
          clearCheckoutResume();
          window.location.replace(
            confirmedUrl(
              reservationId,
              checkoutToken,
              status.confirmationCode,
            ),
          );
          return;
        }

        if (status.status === "CANCELLED") {
          resetExpiredCheckout("This reservation was cancelled. Recheck availability to start a new booking.");
          return;
        }

        if (
          status.status === "EXPIRED" ||
          (status.holdExpiresAt &&
            new Date(status.holdExpiresAt).getTime() <= Date.now())
        ) {
          if (!cancelled) {
            resetExpiredCheckout(
              "That checkout hold expired. No payment was taken. Recheck the dates and continue when you are ready.",
            );
          }
          return;
        }

        const resumedHold: Hold = {
          reservationId,
          checkoutToken,
          confirmationCode: status.confirmationCode,
          holdExpiresAt: status.holdExpiresAt || new Date().toISOString(),
          guestTotalCents: status.guestTotalCents,
          taxTotalCents: status.taxTotalCents,
          platformCommissionCents: status.platformCommissionCents,
          commissionRateBps: 0,
          quote: status.pricingSnapshot ?? null,
        };

        if (!cancelled) {
          setHold(resumedHold);
          setSelectedAddOnIds(
            status.pricingSnapshot?.add_on_lines?.map((line) => line.id) ?? [],
          );
          setPromotionCode(status.pricingSnapshot?.promotion?.code ?? "");
          setVerificationComplete(false);
          setPolicyComplete(false);
        }
      } catch (resumeError) {
        if (!cancelled) {
          setResumeFailed(true);
          setError(
            resumeError instanceof Error
              ? resumeError.message
              : "Unable to recover this booking.",
          );
        }
      } finally {
        if (!cancelled) { setResuming(false); setBusy(false); }
      }
    }

    resumeExistingReservation();

    return () => {
      cancelled = true;
    };
  }, [
    initialReservationId,
    initialCheckoutToken,
    resetExpiredCheckout,
  ]);

  useEffect(() => {
    if (hold?.holdExpiresAt) saveCheckoutResume(hold.holdExpiresAt);
  }, [hold?.holdExpiresAt, hold?.reservationId]);

  useEffect(() => {
    if (!hold?.holdExpiresAt) {
      setHoldSecondsLeft(null);
      return;
    }

    function updateHoldTimer() {
      const expiresAt = new Date(hold!.holdExpiresAt).getTime();
      const seconds = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setHoldSecondsLeft(seconds);
    }

    updateHoldTimer();
    const timer = window.setInterval(updateHoldTimer, 1000);

    return () => window.clearInterval(timer);
  }, [hold?.holdExpiresAt]);

  // Keep the guest-facing process simple. Verification/policy checks still run
  // underneath exactly as before; only the visible journey is Reserve -> Pay.
  const checkoutStage = clientSecret ? 1 : 0;

  const holdTimeLabel =
    holdSecondsLeft == null
      ? null
      : holdSecondsLeft <= 0
        ? "Hold expired"
        : `${Math.floor(holdSecondsLeft / 60)}:${String(
            holdSecondsLeft % 60,
          ).padStart(2, "0")}`;

  const nights = useMemo(() => {
    const start = new Date(`${checkIn}T12:00:00`);
    const end = new Date(`${checkOut}T12:00:00`);

    return Math.max(
      0,
      Math.round((end.getTime() - start.getTime()) / 86400000),
    );
  }, [checkIn, checkOut]);

  async function createHold() {
    if (submittingHold.current || resuming || resumeFailed) return;
    submittingHold.current = true;
    setBusy(true);
    setError(null);

    try {
      const turnstileToken = turnstileSiteKey
        ? await securityRef.current?.requestToken()
        : null;
      if ((turnstileSiteKey || !testMode) && !turnstileToken) {
        throw new Error("The security check is unavailable. Please retry it before reserving.");
      }
      const holdResponse = await fetch("/api/booking/hold", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          unitId: property.unitId,
          checkIn,
          checkOut,
          guests,
          pets,
          addOnIds: selectedAddOnIds,
          promotionCode: promotionCode.trim() || null,
          guestName,
          guestEmail,
          guestPhone,
          turnstileToken,
        }),
      });

      const holdPayload = await holdResponse.json().catch(() => null);

      if (!holdResponse.ok) {
        throw new Error(holdPayload?.error || "Unable to hold these dates. Please try again.");
      }

      if (!holdPayload?.reservationId || !holdPayload?.checkoutToken || !holdPayload?.holdExpiresAt) {
        throw new Error("The booking response was incomplete. Please try again.");
      }
      const nextHold = holdPayload as Hold;

      persistCheckoutInUrl(
        nextHold.reservationId,
        nextHold.checkoutToken,
      );

      saveCheckoutResume(nextHold.holdExpiresAt);
      setVerificationComplete(false);
      setPolicyComplete(false);
      setClientSecret(null);
      setPaymentStripePromise(null);
      setHold(nextHold);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to start checkout.",
      );
    } finally {
      submittingHold.current = false;
      setBusy(false);
    }
  }

  const handleVerificationComplete = useCallback(async () => {
    setVerificationComplete(true);
  }, []);

  const handlePolicyAccepted = useCallback(async () => {
    if (!hold) return;
    setPolicyComplete(true);
    await startPayment(hold);
  }, [hold, startPayment]);

  async function retryHeldPayment() {
    if (!hold) return;

    if (holdSecondsLeft === 0) {
      resetExpiredCheckout();
      return;
    }

    setVerificationComplete(true);
    setPolicyComplete(true);
    await startPayment(hold);
  }

  return (
    <div className={styles.layout}>
      <section className={styles.checkoutCard}>
        <p className="eyebrow dark">
          {testMode ? "Test checkout" : "Secure checkout"}
        </p>
        <h1>
          {clientSecret
            ? "Complete your reservation"
            : hold
              ? "Your dates are held"
              : "Reserve your stay"}
        </h1>

        <div className={styles.progress} aria-label="Booking progress">
          {["Reserve", "Pay"].map((label, index) => (
            <div
              className={`${styles.progressItem} ${
                index < checkoutStage
                  ? styles.progressDone
                  : index === checkoutStage
                    ? styles.progressActive
                    : ""
              }`}
              key={label}
            >
              <span>{index < checkoutStage ? "✓" : index + 1}</span>
              <strong>{label}</strong>
            </div>
          ))}
        </div>

        {!testMode ? (
          <div className={styles.trustStrip} aria-label="Checkout protections">
            <span><b aria-hidden="true">🔒</b> Secure checkout</span>
            <span><b aria-hidden="true">✓</b> Dates checked before payment</span>
            <span><b aria-hidden="true">✓</b> Payment processed by Stripe</span>
          </div>
        ) : null}

        {!hold ? (
          <p className={styles.stageIntro}>
            No charge yet. Add your contact details and any extras, and we&apos;ll
            verify availability and hold these dates before you pay.
          </p>
        ) : null}

        {resuming && !hold ? (
          <p>Recovering your booking…</p>
        ) : resumeFailed && !hold ? (
          <div className={styles.error}>
            <p>{error || "We could not load your existing reservation."}</p>
            <button type="button" className="button button-full" onClick={() => window.location.reload()}>Retry loading your reservation</button>
          </div>
        ) : hold && !clientSecret ? (
          <>
            <div className={styles.holdNotice}>
              <div className={styles.holdMessage}>
                <span className={styles.holdCheck} aria-hidden="true">✓</span>
                <div>
                  <strong>Your dates are reserved</strong>
                  <span>
                    We&apos;re holding this stay while you finish booking ·
                    Reservation {hold.confirmationCode}
                  </span>
                </div>
              </div>
              {holdTimeLabel ? (
                <span className={styles.holdTimer}>
                  <b>{holdTimeLabel}</b>
                  <small>{holdSecondsLeft === 0 ? "Choose dates again if payment will not start." : "remaining on this hold"}</small>
                </span>
              ) : null}
            </div>

            {holdSecondsLeft === 0 ? (
              <div className={styles.error}>
                <p>
                  This checkout hold expired. No payment was taken. Your
                  contact details and selections are still here.
                </p>
                <button
                  className="button button-full"
                  type="button"
                  onClick={() => resetExpiredCheckout()}
                >
                  Recheck dates and continue
                </button>
              </div>
            ) : !verificationComplete && identityStripePromise ? (
              <GuestVerification
                reservationId={hold.reservationId}
                checkoutToken={hold.checkoutToken}
                guestEmail={guestEmail}
                stripePromise={identityStripePromise}
                testMode={testMode}
                onVerified={handleVerificationComplete}
              />
            ) : verificationComplete && !policyComplete ? (
              <GuestPolicyAcceptance
                reservationId={hold.reservationId}
                checkoutToken={hold.checkoutToken}
                onAccepted={handlePolicyAccepted}
              />
            ) : verificationComplete && policyComplete ? (
              <>
                {error ? <div className={styles.error}>{error}</div> : null}
                {busy ? (
                  <div className={styles.loadingPayment}>
                    <strong>Opening secure payment…</strong>
                    <span>Your dates are still held.</span>
                  </div>
                ) : error ? (
                  <button
                    className="button button-full"
                    type="button"
                    onClick={retryHeldPayment}
                  >
                    Retry secure payment
                  </button>
                ) : (
                  <div className={styles.loadingPayment}>
                    <strong>Opening secure payment…</strong>
                    <span>Your dates are still held.</span>
                  </div>
                )}
              </>
            ) : (
              <div className={styles.loadingPayment}>
                <strong>Preparing your reservation…</strong>
                <span>This usually takes only a moment.</span>
              </div>
            )}
          </>
        ) : !clientSecret ? (
          <>
            <div className={styles.guestGrid}>
              <label>
                <span>Name</span>
                <input
                  autoComplete="name"
                  value={guestName}
                  onChange={(event) => setGuestName(event.target.value)}
                />
              </label>

              <label>
                <span>Email</span>
                <input
                  type="email"
                  autoComplete="email"
                  value={guestEmail}
                  onChange={(event) => setGuestEmail(event.target.value)}
                />
              </label>

              <label>
                <span>Phone</span>
                <input
                  type="tel"
                  autoComplete="tel"
                  value={guestPhone}
                  onChange={(event) => setGuestPhone(event.target.value)}
                />
              </label>

              <label>
                <span>Pets</span>
                <select
                  value={pets}
                  onChange={(event) => setPets(Number(event.target.value))}
                >
                  {[0, 1, 2, 3, 4].map((count) => (
                    <option key={count} value={count}>
                      {count}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className={styles.extrasSection}>
              {property.addOns.length ? (
                <div className={styles.extrasList}>
                  <strong>Optional extras</strong>
                  {property.addOns.map((addOn) => (
                    <label className={styles.addOnOption} key={addOn.id}>
                      <input
                        type="checkbox"
                        checked={selectedAddOnIds.includes(addOn.id)}
                        onChange={(event) =>
                          setSelectedAddOnIds((current) =>
                            event.target.checked
                              ? current.includes(addOn.id)
                                ? current
                                : [...current, addOn.id]
                              : current.filter((id) => id !== addOn.id),
                          )
                        }
                      />
                      <span>
                        <b>{addOn.name}</b>
                        {addOn.description ? <small>{addOn.description}</small> : null}
                      </span>
                      <em>
                        {money(addOn.amountCents)} {addOnChargeLabel(addOn.calculation)}
                      </em>
                    </label>
                  ))}
                </div>
              ) : null}

              <label className={styles.promoField}>
                <span>Promo code <small>{initialPromotionCode ? "New host discount applied" : "optional"}</small></span>
                <input
                  value={promotionCode}
                  maxLength={40}
                  autoCapitalize="characters"
                  onChange={(event) => setPromotionCode(event.target.value)}
                  placeholder="Enter code"
                />
              </label>
            </div>

            <div className={styles.checkoutReassurance}>
              <span className={styles.reassuranceIcon} aria-hidden="true">✓</span>
              <div>
                <strong>No charge yet</strong>
                <span>
                  We&apos;ll verify availability, hold your dates, show the final
                  total, and let you review the policies before payment.
                </span>
              </div>
            </div>

            {error ? <div className={styles.error}>{error}</div> : null}

            {turnstileSiteKey ? (
              <TurnstileWidget
                siteKey={turnstileSiteKey}
                tokenRequestRef={securityRef}
              />
            ) : testMode ? (
              <small>Security verification is bypassed in this test environment.</small>
            ) : null}

            <button
              className={`button button-full ${styles.reserveButton}`}
              type="button"
              onClick={createHold}
              disabled={
                busy ||
                !guestName.trim() ||
                !guestEmail.trim() ||
                !guestPhone.trim() ||
                !checkIn ||
                !checkOut
              }
            >
              {busy ? "Reserving your dates…" : "Reserve these dates"}
            </button>

            {!testMode ? (
              <div className={styles.actionTrust}>
                <span aria-hidden="true">🔒</span>
                <span>Secure checkout · payment handled by Stripe</span>
              </div>
            ) : null}
          </>
        ) : paymentStripePromise && hold ? (
          <>
            <div className={styles.holdNotice}>
              <div className={styles.holdMessage}>
                <span className={styles.holdCheck} aria-hidden="true">✓</span>
                <div>
                  <strong>Your dates are reserved</strong>
                  <span>
                    This stay is being held while you complete secure payment ·
                    Reservation {hold.confirmationCode}
                  </span>
                </div>
              </div>
              {holdTimeLabel ? (
                <span className={styles.holdTimer}>
                  <b>{holdTimeLabel}</b>
                  <small>{holdSecondsLeft === 0 ? "This hold may need to be restarted." : "remaining on this hold"}</small>
                </span>
              ) : null}
            </div>

            <div className={styles.paymentStage}>
              <div className={styles.paymentHeading}>
                <small>Final step · secure checkout</small>
                <strong>Complete your reservation</strong>
                <span>
                  Your dates are held. Pay the total shown in your booking
                  summary to confirm your stay.
                </span>
              </div>

              <Elements
                stripe={paymentStripePromise}
                options={{
                  clientSecret,
                  appearance: {
                    theme: "stripe",
                  },
                }}
              >
                <StripePaymentForm
                  reservationId={hold.reservationId}
                  checkoutToken={hold.checkoutToken}
                  confirmationCode={hold.confirmationCode}
                  amountCents={hold.guestTotalCents}
                  currency={hold.quote?.currency || "USD"}
                  testMode={testMode}
                />
              </Elements>
            </div>
          </>
        ) : (
          <>
            {error ? <div className={styles.error}>{error}</div> : null}
            <div className={styles.loadingPayment}>
              <strong>Opening secure payment…</strong>
              <span>Your dates are still held.</span>
            </div>
          </>
        )}
      </section>

      <aside className={styles.summary}>
        {property.image ? (
          <img src={property.image} alt={property.name} />
        ) : null}

        <strong>{property.name}</strong>
        <span>{property.location}</span>

        {hold ? (
          <div className={styles.summaryHeld}>
            <span aria-hidden="true">✓</span>
            <strong>Dates held for you</strong>
          </div>
        ) : (
          <div className={styles.summaryReady}>
            <span aria-hidden="true">🔒</span>
            <strong>Secure reservation checkout</strong>
          </div>
        )}

        <div className={styles.summaryRows}>
          <div><span>Check in</span><b>{checkIn}</b></div>
          <div><span>Check out</span><b>{checkOut}</b></div>
          <div><span>Nights</span><b>{nights}</b></div>
          <div><span>Guests</span><b>{guests}</b></div>

          {hold?.quote ? (
            <>
              <div>
                <span>Lodging</span>
                <b>
                  {money(
                    hold.quote.lodging_subtotal_before_discount_cents ??
                      hold.quote.lodging_subtotal_cents ??
                      0,
                    hold.quote.currency || "USD",
                  )}
                </b>
              </div>

              {(hold.quote.discount_cents ?? 0) > 0 ? (
                <div className={styles.discountRow}>
                  <span>
                    Promo {hold.quote.promotion?.code || ""}
                  </span>
                  <b>
                    −{money(
                      hold.quote.discount_cents ?? 0,
                      hold.quote.currency || "USD",
                    )}
                  </b>
                </div>
              ) : null}

              {hold.quote.fee_lines?.map((line) => (
                <div key={line.id}>
                  <span>{line.label}</span>
                  <b>{money(line.amount_cents, hold.quote?.currency || "USD")}</b>
                </div>
              ))}

              {hold.quote.add_on_lines?.map((line) => (
                <div key={line.id}>
                  <span>{line.name}</span>
                  <b>{money(line.amount_cents, hold.quote?.currency || "USD")}</b>
                </div>
              ))}
            </>
          ) : null}

          {hold?.taxTotalCents ? (
            <div><span>Taxes</span><b>{money(hold.taxTotalCents, hold.quote?.currency || "USD")}</b></div>
          ) : null}

          {hold ? (
            <div className={styles.total}>
              <span>Total</span>
              <b>{money(hold.guestTotalCents, hold.quote?.currency || "USD")}</b>
            </div>
          ) : null}
        </div>

        {hold ? (
          <div className={styles.summaryTotalCallout}>
            <span>Total to confirm your stay</span>
            <strong>{money(hold.guestTotalCents, hold.quote?.currency || "USD")}</strong>
          </div>
        ) : null}

        {testMode ? (
          <small>
            Stripe test mode is active. No live money will move.
          </small>
        ) : (
          <div className={styles.summarySecurity}>
            <span aria-hidden="true">🔒</span>
            <div>
              <strong>Secure payment</strong>
              <small>Powered by Stripe. Card details are not stored by Find A Place.</small>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
