# ULUGBEK AI Online Wallet — partner integration plan

## Product scope
- Audience: all ULUGBEK AI users.
- Product mode: real-money activity only through licensed Uzbekistan partners.
- Separate integrations: crypto-asset provider and securities investment intermediary.
- No internal custody, pooled user funds, simulated balance, or fake transaction status.

## Regulatory verification
- Crypto provider licence and current status must be checked in the official NAPP electronic register: https://napp.uz/oz/pages/erlsp
- Securities intermediary status must be checked in the official NAPP professional participants register: https://napp.uz/oz/pages/qimmatli-qog-ozlar-bozori-professional-ishtirokchilarining-reestri
- Re-check register entries before contract signing and before production enablement.

## Required partner deliverables
1. Signed commercial/technical agreement and named legal entity.
2. Exact licence category/number, current registry evidence, and permitted service scope.
3. Official API documentation, sandbox credentials, production credentials, rate limits.
4. Hosted KYC/onboarding flow and documented AML responsibilities.
5. Signed webhook specification, idempotency rules, reconciliation and dispute process.
6. Hosted checkout/account-opening URLs and redirect allowlist.
7. Data-processing terms, retention, incident response and support escalation.
8. Written approval for ULUGBEK AI to act as a referral/technical interface.

## Security requirements
- Never store partner API keys in browser code.
- Verify webhook signatures and timestamps; reject replayed events.
- Use idempotency keys for every money-moving request.
- Never mark deposits, withdrawals, orders or trades successful based on a browser redirect.
- Require partner-side KYC and explicit user confirmation for each order.
- Store only minimum necessary user/partner references; do not store card credentials or private keys.
- Audit all state transitions and reconcile them against partner statements.
- Apply per-user authorization and rate limits before any account or transaction endpoint is enabled.

## Current implementation status
The initial UI and read-only server status endpoint are being added. No provider has been contracted or technically connected. Wallet creation, KYC, deposits, withdrawals, crypto orders and stock orders remain disabled until partner due diligence, integration tests and production approval are complete.
