const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");
function load(name, mocks = {}) {
  const filename = path.join(root, name);
  const result = ts.transpileModule(read(name), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  }, fileName: filename, reportDiagnostics: true });
  assert.equal(result.diagnostics.filter(x => x.category === ts.DiagnosticCategory.Error).length, 0);
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.paths = module.paths;
  const originalRequire = mod.require.bind(mod);
  mod.require = id => Object.hasOwn(mocks, id) ? mocks[id] : originalRequire(id);
  mod._compile(result.outputText, filename);
  return mod.exports;
}
const { createBookingChallenge } = load("lib/bookings/booking-security-challenge.ts");
const { saveCheckoutResume, getCheckoutResume, clearCheckoutResume } = load("lib/bookings/browser-checkout-resume.ts");

test("challenge is created only at submission, reset before each execution, and uses a fresh token", async () => {
  const c = createBookingChallenge();
  const calls = [];
  const api = { reset: id => calls.push(`reset:${id}`), execute: id => calls.push(`execute:${id}`) };
  assert.deepEqual(calls, []);
  let p = c.request(api, "widget");
  c.complete("token-one");
  assert.equal(await p, "token-one");
  p = c.request(api, "widget");
  c.complete("token-two");
  assert.equal(await p, "token-two");
  assert.deepEqual(calls, ["reset:widget", "execute:widget", "reset:widget", "execute:widget"]);
});
test("a duplicate request cannot trigger a second challenge", async () => {
  const c = createBookingChallenge();
  let calls = 0;
  const api = { reset() {}, execute() { calls++; } };
  const first = c.request(api, "widget");
  await assert.rejects(c.request(api, "widget"), /already in progress/);
  c.complete("one");
  assert.equal(await first, "one");
  assert.equal(calls, 1);
});
test("stale token callback during reset cannot satisfy a new challenge", async () => {
  const c = createBookingChallenge();
  const api = { reset() { c.complete("old-token"); }, execute() {} };
  const next = c.request(api, "widget");
  c.complete("fresh-token");
  assert.equal(await next, "fresh-token");
});
test("rejected challenge can be retried without retaining its token", async () => {
  const c = createBookingChallenge();
  const api = { reset() {}, execute() {} };
  const first = c.request(api, "widget");
  c.fail("rejected");
  await assert.rejects(first, /rejected/);
  c.complete("late");
  const second = c.request(api, "widget");
  c.complete("fresh");
  assert.equal(await second, "fresh");
});
test("timeout rejects; a new request remains possible", async () => {
  const c = createBookingChallenge(5);
  const api = { reset() {}, execute() {} };
  await assert.rejects(c.request(api, "widget"), /timed out/);
  const second = c.request(api, "widget");
  c.complete("fresh");
  assert.equal(await second, "fresh");
});
test("a script/API execution exception fails closed and does not block retry", async () => {
  const c = createBookingChallenge();
  await assert.rejects(c.request({ reset() { throw Error("reset"); }, execute() {} }, "widget"), /restart/);
  await assert.rejects(c.request({ reset() {}, execute() { throw Error("execute"); } }, "widget"), /start/);
  const second = c.request({ reset() {}, execute() {} }, "widget");
  c.complete("fresh");
  assert.equal(await second, "fresh");
});
function setupWindow() {
  const map = new Map();
  global.window = {
    location: { origin: "https://www.findaplacebooking.com", href: "https://www.findaplacebooking.com/checkout?stay=depot&checkIn=2026-12-28&checkOut=2026-12-30&reservationId=reservation&checkoutToken=signed-token" },
    sessionStorage: { setItem(k, v) { map.set(k, v); }, getItem(k) { return map.get(k) ?? null; }, removeItem(k) { map.delete(k); } },
  };
  return map;
}
test("same-tab checkout is saved and restored only for its own listing", () => {
  setupWindow();
  saveCheckoutResume(new Date(Date.now() + 60_000).toISOString());
  window.location.href = "https://www.findaplacebooking.com/stays/depot";
  const href = getCheckoutResume("depot");
  assert.equal(href, "/checkout?stay=depot&checkIn=2026-12-28&checkOut=2026-12-30&reservationId=reservation&checkoutToken=signed-token");
  assert.equal(getCheckoutResume("other"), null);
});
test("expired or invalid stored checkout is not restored", () => {
  const map = setupWindow();
  saveCheckoutResume(new Date(Date.now() - 1000).toISOString());
  assert.equal(map.size, 0);
  map.set("fap:checkout-resume:depot", JSON.stringify({ href: "/checkout?stay=depot&reservationId=a&checkoutToken=b", expiry: Date.now() - 1 }));
  assert.equal(getCheckoutResume("depot"), null);
  assert.equal(map.size, 0);
  map.set("fap:checkout-resume:depot", "not-json");
  assert.equal(getCheckoutResume("depot"), null);
});
test("a different origin, path or slug cannot become a recovery link", () => {
  const map = setupWindow();
  for (const href of ["https://example.org/checkout?stay=depot&reservationId=a&checkoutToken=b", "/other?stay=depot&reservationId=a&checkoutToken=b", "/checkout?stay=other&reservationId=a&checkoutToken=b", "/checkout?stay=depot&reservationId=a"]) {
    map.set("fap:checkout-resume:depot", JSON.stringify({ href, expiry: Date.now() + 60_000 }));
    assert.equal(getCheckoutResume("depot"), null);
  }
});
test("a completed or explicitly released checkout clears the stored link", () => {
  setupWindow();
  saveCheckoutResume(new Date(Date.now() + 60_000).toISOString());
  clearCheckoutResume();
  assert.equal(getCheckoutResume("depot"), null);
});
test("blocked storage does not break checkout", () => {
  setupWindow();
  window.sessionStorage = { getItem() { throw Error("blocked"); }, setItem() { throw Error("blocked"); }, removeItem() { throw Error("blocked"); } };
  assert.doesNotThrow(() => saveCheckoutResume(new Date(Date.now() + 60_000).toISOString()));
  assert.equal(getCheckoutResume("depot"), null);
  assert.doesNotThrow(clearCheckoutResume);
});
test("checkout integration waits for fresh verification and avoids duplicate holds", () => {
  const checkout = read("components/GuestCheckout.tsx");
  assert.match(checkout, /await securityRef\.current\?\.requestToken\(\)/);
  assert.match(checkout, /if \(submittingHold\.current \|\| resuming \|\| resumeFailed\) return/);
  assert.ok(checkout.indexOf("await securityRef.current?.requestToken()") < checkout.indexOf('fetch("/api/booking/hold"'));
  assert.match(checkout, /\(turnstileSiteKey \|\| !testMode\) && !turnstileToken/);
  assert.match(checkout, /resuming && !hold/);
  assert.match(checkout, /saveCheckoutResume\(nextHold\.holdExpiresAt\)/);
  assert.match(checkout, /Retry loading your reservation/);
  assert.match(read("components/TurnstileWidget.tsx"), /execution: onDemand \? "execute" : "render"/);
});
test("booking card recovery, unchanged-date handling and release checks are wired in", () => {
  const card = read("components/BookingCard.tsx");
  assert.match(card, /Continue your reservation/);
  assert.match(card, /dates\.checkIn === checkIn && dates\.checkOut === checkOut/);
  assert.match(card, /Boolean\(resumeHref\) \|\|/);
  for (const file of ["components/CheckoutBrandExit.tsx", "components/CheckoutExitLink.tsx"])
    assert.match(read(file), /if \(releaseResponse\.ok\) clearCheckoutResume\(\)/);
});
test("all replacement TypeScript and TSX files transpile without syntax errors", () => {
  for (const dir of ["components", "lib/bookings", "lib/security"]) {
    const files = fs.readdirSync(path.join(root, dir)).filter(n => /\.tsx?$/.test(n));
    for (const file of files) {
      // In the full repo only check the files delivered in this overlay.
      if (!/^(BookingCard|CheckoutBrandExit|CheckoutExitLink|GuestCheckout|TurnstileWidget|booking-security-challenge|browser-checkout-resume|turnstile)\.tsx?$/.test(file)) continue;
      const result = ts.transpileModule(read(`${dir}/${file}`), { fileName: file, reportDiagnostics: true, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } });
      assert.deepEqual(result.diagnostics.filter(x => x.category === ts.DiagnosticCategory.Error), [], file);
    }
  }
});


test("server Turnstile enforcement rejects bad tokens and distinguishes diagnostics", async () => {
  const originalFetch = global.fetch;
  const originalSecret = process.env.TURNSTILE_SECRET_KEY;
  const originalHostname = process.env.TURNSTILE_EXPECTED_HOSTNAME;
  const originalWarn = console.warn;
  const originalInfo = console.info;
  const originalError = console.error;
  console.warn = console.info = console.error = () => {};
  let mode = "LIVE";
  const { verifyBookingTurnstile } = load("lib/security/turnstile.ts", { "@/lib/payments/booking-runtime": { stripeEnvironment: () => mode } });
  try {
    delete process.env.TURNSTILE_SECRET_KEY;
    await assert.rejects(verifyBookingTurnstile({ token: "t" }), /Live checkout requires/);
    mode = "TEST";
    assert.deepEqual(await verifyBookingTurnstile({}), { success: true, bypassed: true });
    mode = "LIVE";
    process.env.TURNSTILE_SECRET_KEY = "mock-secret";
    process.env.TURNSTILE_EXPECTED_HOSTNAME = "www.findaplacebooking.com";
    const mock = data => { global.fetch = async () => ({ ok: true, json: async () => data }); };
    mock({ success: true, action: "booking_hold", hostname: "www.findaplacebooking.com" });
    assert.deepEqual(await verifyBookingTurnstile({token: "valid"}), {success: true, bypassed: false});
    assert.equal((await verifyBookingTurnstile({})).success, false);
    for (const [response, message] of [
      [{ success: false, "error-codes": ["timeout-or-duplicate"] }, /expired or was already used/],
      [{ success: false, "error-codes": ["invalid-input-secret"] }, /not configured correctly/],
      [{ success: true, action: "other", hostname: "www.findaplacebooking.com" }, /action could not be verified/],
      [{ success: true, action: "booking_hold", hostname: "untrusted.example" }, /domain could not be verified/],
      [{ success: false, "error-codes": ["internal-error"] }, /temporarily unavailable/],
      [{ success: false, "error-codes": ["invalid-input-response"] }, /not accepted/],
    ]) {
      mock(response);
      const result = await verifyBookingTurnstile({ token: "test-token" });
      assert.equal(result.success, false);
      assert.match(result.error, message);
      assert.ok(!result.error.includes("mock-secret") && !result.error.includes("test-token"));
    }
  } finally {
    global.fetch = originalFetch;
    console.warn = originalWarn; console.info = originalInfo; console.error = originalError;
    if (originalSecret === undefined) delete process.env.TURNSTILE_SECRET_KEY; else process.env.TURNSTILE_SECRET_KEY = originalSecret;
    if (originalHostname === undefined) delete process.env.TURNSTILE_EXPECTED_HOSTNAME; else process.env.TURNSTILE_EXPECTED_HOSTNAME = originalHostname;
  }
});
