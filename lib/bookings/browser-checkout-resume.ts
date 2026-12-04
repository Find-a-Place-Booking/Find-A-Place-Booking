// Same-tab recovery only. The server still validates the signed checkout token.
const prefix = "fap:checkout-resume:";

export function saveCheckoutResume(expiresAt: string) {
  try {
    const url = new URL(window.location.href);
    const slug = url.searchParams.get("stay");
    const expiry = Date.parse(expiresAt);
    if (url.pathname !== "/checkout" || !slug || !url.searchParams.get("reservationId") ||
        !url.searchParams.get("checkoutToken") || !Number.isFinite(expiry) || expiry <= Date.now()) return;
    window.sessionStorage.setItem(prefix + slug, JSON.stringify({ href: url.pathname + url.search, expiry }));
  } catch { /* Storage is optional; the existing URL remains resumable. */ }
}

export function getCheckoutResume(slug: string): string | null {
  try {
    const raw = window.sessionStorage.getItem(prefix + slug);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { href?: string; expiry?: number };
    if (typeof saved.expiry !== "number" || !Number.isFinite(saved.expiry) || saved.expiry <= Date.now() || typeof saved.href !== "string") {
      window.sessionStorage.removeItem(prefix + slug);
      return null;
    }
    const url = new URL(saved.href, window.location.origin);
    if (url.origin !== window.location.origin || url.pathname !== "/checkout" ||
        url.searchParams.get("stay") !== slug || !url.searchParams.get("reservationId") ||
        !url.searchParams.get("checkoutToken")) return null;
    return url.pathname + url.search;
  } catch { return null; }
}

export function clearCheckoutResume() {
  try {
    const slug = new URL(window.location.href).searchParams.get("stay");
    if (slug) window.sessionStorage.removeItem(prefix + slug);
  } catch { /* Storage is optional. */ }
}
