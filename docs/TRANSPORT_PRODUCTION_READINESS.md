# ULUGBEK Taxi & Logistics — production readiness

## What this release implements

- Dedicated Neon PostgreSQL database support through `TRANSPORT_DATABASE_URL`; taxi and logistics data are isolated from VIZOR and the general AI memory database.
- One-time, conflict-safe migration of existing taxi and logistics JSONB rows from the legacy `DATABASE_URL` database when it is reachable. Keep the legacy variable until migration has been checked.
- Native Capacitor Android foreground location service. It requests location permission, displays a persistent notification, sends authenticated GPS updates about every five seconds, restarts after some process interruptions, and stops when the driver stops sharing.
- Uzbek TTS warning for nearby speed-camera points returned by the server.
- Radar lookup via OpenStreetMap Overpass. These are community-mapped points, not an official or complete government camera registry. Absence of a point does not mean there is no camera. The app's warning tells drivers to follow the posted speed limit; it is not a speed-enforcement evasion feature.
- Play Mobile SMS OTP adapter, hashed short-lived OTP storage, attempt limits, 24-hour verification token, and optional enforcement for passenger, driver, shipper and carrier registration.
- SOS event storage with order-token authorization and a direct 112 dial action. It does not notify or dispatch government emergency services automatically.
- Taxi and logistics forms expose SMS verification and SOS controls.

## Required production environment variables

Set these on the Render service `ulugbek-ai1` only:

- `TRANSPORT_DATABASE_URL`: Neon pooled Postgres URL for the dedicated ULUGBEK-TRANSPORT-PROD project.
- `TRANSPORT_DATABASE_SSL=require`
- `SMS_OTP_SECRET`: unique random secret, at least 32 characters.
- `PLAYMOBILE_API_BASE_URL`, `PLAYMOBILE_USERNAME`, `PLAYMOBILE_PASSWORD`, `PLAYMOBILE_SENDER`: credentials and sender name supplied by Play Mobile. The configured endpoint must be HTTPS because the API uses Basic authentication; if the provider only supplies HTTP, request a secure endpoint or gateway before sending production credentials.
- After a real OTP delivery test, set `REQUIRE_SMS_VERIFICATION=true`.

Do not remove the old `DATABASE_URL` until the first deploy has copied any legacy taxi/logistics rows and their counts have been compared. The app's taxi and logistics modules prefer `TRANSPORT_DATABASE_URL` once set.

## Integrations that still require provider onboarding

### SMS

The adapter uses Play Mobile's documented HTTP API with Basic authentication and a `POST /send` request. Production delivery cannot be tested until Play Mobile supplies the account-specific base URL, username, password and approved sender ID.

### Driver documents

There is no public, verified government API configured in this repository to validate a driver's identity, licence card or vehicle documents. Do not treat typed licence numbers or uploaded scans as independent verification. The service must remain pending manual/contracted verification until the competent authority or licensed verification provider grants an API and the operator has a review procedure.

### Payments

Merchant callback handlers are implemented for Payme Business JSON-RPC, CLICK Shop API Prepare/Complete and Uzum Merchant API check/create/confirm/reverse/status. They validate provider credentials/signatures, compare the callback amount to the active fare, persist idempotent transactions in PostgreSQL, and update the ride/shipment payment state. No real merchant credentials are configured. Each provider remains disabled until the business has merchant agreements, service/merchant IDs and secret keys. Configure callback URLs in each merchant cabinet and run sandbox tests for duplicate, reversal, wrong-amount and signature-failure cases before enabling paid rides. Do not mark a ride paid from a browser redirect; only a verified server callback can do that.\n\n- Payme Business callback: `POST /api/transport/payments/payme`; account fields: `service` (taxi or logistics) and `order_id` (`taxi:<ride-id>` or `logistics:<order-id>`).\n- CLICK Shop API Prepare and Complete callback: `POST /api/transport/payments/click`; set both callback URLs to this endpoint and use `merchant_trans_id=taxi:<ride-id>` or `logistics:<order-id>`.\n- Uzum Merchant API: `POST /api/transport/payments/uzum/check`, `/create`, `/confirm`, `/reverse`, and `/status`; `params.account.order_id` uses the same account code.\n- Payment provider readiness can be checked at `GET /api/transport/payments/status`.

- CLICK: `CLICK_SERVICE_ID`, `CLICK_MERCHANT_ID`, `CLICK_MERCHANT_USER_ID`, `CLICK_SECRET_KEY`
- Payme: `PAYME_MERCHANT_ID`, `PAYME_KEY`
- Uzum Merchant API: `UZUM_SERVICE_ID`, `UZUM_MERCHANT_ID`, `UZUM_API_USERNAME`, `UZUM_API_PASSWORD`

### SOS

The SOS button writes a private event to PostgreSQL and opens the phone dialler for Uzbekistan's unified emergency number 112. It does not transmit the event to 112 or an operator centre. Never describe it as automatic emergency dispatch.

### Radar / navigation

Radar points come from OpenStreetMap community tagging through Overpass and may be missing, outdated or incorrectly tagged. They are not an official speed-camera feed. Routing in the current web navigator still uses public community routing/geocoding services and is not a contracted SLA-backed commercial routing provider. A production navigation provider and offline map licensing are still required for commercial reliability.

## Device and field testing still required

The GitHub Android workflow builds a debug APK. It is not a signed release APK and cannot be distributed as a production release until a release signing key, Play/App signing configuration and privacy disclosures are provided.

Before commercial launch:
1. Install the debug APK on two physical Android phones.
2. Start a ride or shipment, start foreground GPS, lock the driver phone for 15–30 minutes, and verify the persistent notification and server location timestamps.
3. Check GPS accuracy, battery use, service recovery after network loss, and stop-sharing behavior.
4. Verify turn prompts and radar warnings on a closed/safe test route; do not test by manipulating a phone while driving.
5. Test OTP delivery for each major Uzbek mobile operator.
6. Run provider sandbox payments and reconciliation.
7. Complete the legal/operator, driver licence, insurance, data-protection and fiscal receipt requirements before accepting public commercial rides.

## Data handling

- Driver/passenger tokens are stored as hashes in the transport records.
- OTP values are HMAC-hashed and expire after five minutes; verification tokens expire after 24 hours.
- SOS records contain reference ID, time and submitted coordinates. Restrict database and operator access and define retention/deletion rules before launch.
- Location is collected only after the driver explicitly starts sharing for an active assigned ride or shipment.
