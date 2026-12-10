# LedgerLens

A live settlement feed for x402 payments. Every line is a real sandbox settlement from FurlPay: amount, fee, chain, status and the simulator reference, merged with the event stream that produced it.

## What it shows

```
settlement   settled · 1.00 USDC   ord_sbx_9e609dc0e5ee0c9a513aceff   0xsim_43cede3c…
event        furlpay:sandbox:settlement.deposit_detected
event        furlpay:sandbox:settlement.settled
event        furlpay:sandbox:settlement.created
```

- **Two sources, one timeline.** `GET /api/sandbox/settlements` and `GET /api/sandbox/events` are merged newest-first, so a payment and the events that moved it sit on the same line of history.
- **Totals that mean something.** Only `settled` settlements count toward gross and fees; pending ones stay visible but out of the numbers.
- **A button that makes one.** `POST /api/simulate` runs a real sandbox payment (entity → KYB simulate → quote → idempotent settlement → deposit) so the feed has something live to watch. Verified: `ord_sbx_9e609dc0e5ee0c9a513aceff`, 1.00 USDC, fee 0.0025, `0xsim_43cede3c…`.

## Run

```bash
cp .env.example .env     # paste a self-serve sandbox key
node server.mjs          # http://127.0.0.1:8799
node --test              # 6 tests against a stub FurlPay
```

## Tests

```
# tests 6  # pass 6  # fail 0
```

Merging order, settled-only totals, line fields, snapshot across both endpoints, the HTTP feed, and the simulate endpoint returning a settled receipt.

## Design notes

- Events without a timestamp sort last rather than crashing the feed.
- The explorer never caches a key in the browser: the server holds it, the page only reads `/api/feed`.
- Refreshes every 15 seconds, which is the slowest useful cadence for a sandbox feed; a production build would subscribe to the webhook stream instead of polling.

## Limits

- Sandbox only (`simulated: true`, `0xsim_*` references); no mainnet value moves.
- In-memory keys and entities reset when FurlPay rotates sandbox state.
- The UI is a single page with no build step; it is meant as a reference, not a hosted product.

Built for the FurlPay Build Challenge — Wildcard. MIT.
