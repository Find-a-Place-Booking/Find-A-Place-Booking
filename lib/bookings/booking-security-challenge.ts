/** Cloudflare tokens are short-lived and single-use. Obtain one per submission. */
export type BookingChallengeApi = {
  reset: (widgetId: string) => void;
  execute: (widgetId: string) => void;
};

type Pending = {
  resolve: (token: string) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

export function createBookingChallenge(timeoutMs = 120_000) {
  let pending: Pending | null = null;

  function settle(token: string | null, message?: string) {
    const request = pending;
    if (!request) return;
    pending = null;
    clearTimeout(request.timer);
    if (token) request.resolve(token);
    else request.reject(new Error(message || "The security check could not be completed. Please try again."));
  }

  return {
    request(api: BookingChallengeApi, widgetId: string): Promise<string> {
      if (pending) return Promise.reject(new Error("A security check is already in progress."));
      // Reset first, so callbacks from clearing the previous challenge cannot
      // resolve the next request before execution begins.
      try { api.reset(widgetId); }
      catch { return Promise.reject(new Error("Unable to restart the security check. Please try again.")); }
      return new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => settle(null, "The security check timed out. Please try again."), timeoutMs);
        pending = { resolve, reject, timer };
        try { api.execute(widgetId); }
        catch { settle(null, "Unable to start the security check. Please try again."); }
      });
    },
    complete(token: string) { settle(token || null); },
    fail(message?: string) { settle(null, message); },
  };
}
