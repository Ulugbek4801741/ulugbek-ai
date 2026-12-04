# ULUGBEK AI Taxi — Live GPS and commercial readiness

## Live GPS currently implemented in this branch

- Driver explicitly starts location sharing for the assigned ride.
- Browser Geolocation uses high accuracy and sends a coordinate approximately every 5 seconds while the taxi page remains active.
- The API accepts coordinates only from the authenticated driver assigned to an active ride.
- The passenger can read the location only with the ride's private passenger token.
- Updates are rate-limited; coordinates and accuracy are validated.
- A location older than 60 seconds is treated as stale.
- Only the latest coordinate is stored; the coordinate is cleared when a ride completes or is cancelled.
- The passenger sees the marker on the embedded OpenStreetMap, refreshing about every 5 seconds.

## Important limits — not yet a full commercial GPS stack

This implementation is foreground browser tracking. Mobile browsers may pause geolocation when the screen locks, the tab is backgrounded, battery saver is active, or the operating system suspends the browser. It is not a guaranteed background tracking service and must not be marketed as one.

For production-grade driver tracking:
1. Ship a native Android driver app with a user-visible foreground location service, persistent notification, runtime permission flow, battery-optimization guidance, and secure token storage.
2. Implement iOS background location capability separately, subject to Apple's policies and user consent.
3. Use authenticated WebSocket/SSE or a managed realtime transport for push updates at scale; current passenger refresh is HTTP polling at approximately five seconds.
4. Use a dedicated location table with retention and partitioning rather than embedding the latest location in ride JSON, plus operational monitoring and backup policies.
5. Add location consent, clear start/stop controls, access audit logs, privacy policy, retention/deletion workflow, and incident response.
6. Run device-level tests across Android versions, low-power mode, poor GPS, loss of connectivity, and app restarts.

## Other launch blockers before commercial passenger service

- SMS/OTP: select and contract a compliant SMS provider, configure sender identity and credentials, implement OTP expiry, attempt limits, resend limits, and phone ownership verification.
- Driver onboarding: independently verify identity, driving licence, vehicle documents, passenger-transport licence/permit, insurance, and self-employment/operator requirements with authoritative sources and an audited review workflow. A self-declaration is not verification.
- Fare calculation: use a maintained routing/distance provider, calculate route distance and ETA, define base fare, per-kilometre/per-minute rates, minimum fare, waiting, cancellation and surge rules, then disclose the quote before confirmation.
- Payments: complete merchant onboarding and obtain production credentials for Click, Payme and/or Uzum; implement signed callbacks, idempotency, refunds, reconciliation, and secure payment-state transitions. Never store card details.
- Emergency/safety: define an operator escalation process and verified emergency contacts; add trip sharing, SOS handling, incident audit trail, and tested escalation procedures. Do not claim integration with emergency services until an authorized interface exists.
- Operations: terms of service, privacy notice, support contact, complaint/refund policy, tax/accounting setup, driver contracts, moderation/fraud controls, uptime monitoring, and a staffed incident response process.

## Release rule

A green CI build or a Render deployment is not proof of a commercial-ready service. Before launch, verify the production API and map from real Android devices, test two independent accounts end-to-end, verify payment callbacks in provider sandboxes, and complete legal/operator checks.
