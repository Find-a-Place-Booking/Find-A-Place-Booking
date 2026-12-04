"use client";

import { useEffect, useImperativeHandle, useRef, useState } from "react";
import type { RefObject } from "react";
import { track } from "@vercel/analytics";
import { createBookingChallenge } from "@/lib/bookings/booking-security-challenge";
import styles from "./TurnstileWidget.module.css";

declare global {
  interface Window {
    turnstile?: {
      render: (element: HTMLElement, options: {
        sitekey: string;
        action: string;
        execution: "execute" | "render";
        appearance: "interaction-only" | "always";
        retry: "never" | "auto";
        "refresh-expired": "never" | "auto";
        "refresh-timeout": "never" | "auto";
        callback: (token: string) => void;
        "expired-callback": () => void;
        "error-callback": () => void;
        "timeout-callback": () => void;
      }) => string;
      execute: (container: string | HTMLElement) => void;
      reset: (widgetId: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}

export type BookingSecurityHandle = { requestToken: () => Promise<string> };
type SecurityState = "loading" | "ready" | "checking" | "verified" | "expired" | "error";

// Share a single load between mounts and allow a real retry after a failed
// script request (including browsers returning from history/BFCache).
let scriptLoad: Promise<void> | null = null;
function loadTurnstile(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  if (scriptLoad) return scriptLoad;
  scriptLoad = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    const timer = window.setTimeout(() => fail(), 12_000);
    function fail() {
      window.clearTimeout(timer);
      script.onload = null;
      script.onerror = null;
      script.remove();
      reject(new Error("The security check could not load."));
    }
    script.onload = () => {
      if (!window.turnstile) { fail(); return; }
      window.clearTimeout(timer);
      resolve();
    };
    script.onerror = fail;
    document.head.appendChild(script);
  }).catch((error: unknown) => { scriptLoad = null; throw error; });
  return scriptLoad;
}

function reportTurnstileClientEvent(event: "expired" | "error") {
  void fetch("/api/booking/security-event", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ event }),
    keepalive: true,
  }).catch(() => {});
}

export function TurnstileWidget({
  siteKey, tokenRequestRef, resetSignal, onToken, analyticsSlug, analyticsMode,
}: {
  siteKey: string;
  tokenRequestRef?: RefObject<BookingSecurityHandle | null>;
  resetSignal?: number;
  onToken?: (token: string) => void;
  analyticsSlug?: string;
  analyticsMode?: "test" | "live";
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetRef = useRef<string | null>(null);
  const challengeRef = useRef<ReturnType<typeof createBookingChallenge> | null>(null);
  if (!challengeRef.current) challengeRef.current = createBookingChallenge();
  const challenge = challengeRef.current;
  const [attempt, setAttempt] = useState(0);
  const [securityState, setSecurityState] = useState<SecurityState>("loading");
  const onDemand = Boolean(tokenRequestRef);

  useEffect(() => {
    let cancelled = false;
    setSecurityState("loading");
    onToken?.("");

    function report(event: "expired" | "error") {
      reportTurnstileClientEvent(event);
      track(event === "expired" ? "checkout_turnstile_expired" : "checkout_turnstile_error", {
        stay: analyticsSlug || "unknown", mode: analyticsMode || "live",
      });
    }

    void loadTurnstile().then(() => {
      if (cancelled || !window.turnstile || !containerRef.current) return;
      setSecurityState("ready");
      widgetRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        action: "booking_hold",
        execution: onDemand ? "execute" : "render",
        appearance: onDemand ? "interaction-only" : "always",
        retry: onDemand ? "never" : "auto",
        "refresh-expired": onDemand ? "never" : "auto",
        "refresh-timeout": onDemand ? "never" : "auto",
        callback: (token) => {
          if (cancelled) return;
          setSecurityState("verified");
          challenge.complete(token);
          onToken?.(token);
        },
        "expired-callback": () => {
          if (cancelled) return;
          setSecurityState("expired");
          challenge.fail("The security check expired. Select Reserve these dates to retry.");
          onToken?.("");
          report("expired");
        },
        "error-callback": () => {
          if (cancelled) return;
          setSecurityState("error");
          challenge.fail();
          onToken?.("");
          report("error");
        },
        "timeout-callback": () => {
          if (cancelled) return;
          setSecurityState("expired");
          challenge.fail("The security check timed out. Select Reserve these dates to retry.");
          onToken?.("");
          report("expired");
        },
      });
    }).catch(() => {
      if (!cancelled) {
        setSecurityState("error");
        challenge.fail("The security check could not load. Retry it and try again.");
        report("error");
      }
    });

    return () => {
      cancelled = true;
      challenge.fail("The security check was interrupted. Please try again.");
      if (widgetRef.current !== null) window.turnstile?.remove(widgetRef.current);
      widgetRef.current = null;
    };
  }, [siteKey, attempt, challenge, onDemand, resetSignal, onToken, analyticsSlug, analyticsMode]);

  useImperativeHandle(tokenRequestRef, () => ({
    async requestToken() {
      if (!window.turnstile || widgetRef.current === null || !containerRef.current) {
        throw new Error("The security check is still loading. Retry the security check and try again.");
      }
      setSecurityState("checking");
      try {
        const api = window.turnstile;
        const container = containerRef.current;
        return await challenge.request({ reset: id => api.reset(id), execute: () => api.execute(container) }, widgetRef.current);
      } catch (error) {
        setSecurityState("error");
        throw error;
      }
    },
  }), [challenge]);

  const message = securityState === "verified" ? "Security check complete."
    : securityState === "checking" ? "Checking security. Complete the challenge if prompted."
    : securityState === "expired" ? "Security check expired. Select Reserve these dates to retry."
    : securityState === "error" ? "Security check unavailable. Retry it or try reserving again."
    : securityState === "ready" ? (onDemand ? "Security will be checked when you reserve." : "Complete the security check to continue.")
    : "Loading the security check…";

  return (
    <div className={styles.wrap}>
      <div ref={containerRef} aria-label="Booking security verification" />
      <div className={`${styles.status} ${styles[securityState] || ""}`} aria-live="polite">
        <span>{message}</span>
        {securityState === "error" || securityState === "expired" ? (
          <button type="button" onClick={() => setAttempt(value => value + 1)}>
            Retry security check
          </button>
        ) : null}
      </div>
    </div>
  );
}
