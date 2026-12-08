# GLOBAL PROBLEM SOLVER — BUSINESS AI v1

## Product goal
A phone-first Uzbek business operations workspace for micro and small businesses in Uzbekistan. The first release helps an owner capture leads, track sales, manage a simple product/service catalogue, record orders and daily cash flow, and prepare AI-assisted customer replies. It must prove a measurable business outcome before expanding.

## Initial customer
Start with one narrow segment: service businesses and small shops in Bukhara/Kogon (repair services, training centres, small retailers, local service providers). The first pilot should be owner-operated and usable from a low-end Android phone.

## MVP scope
1. Business profile: business name, category, location, currency (UZS), timezone (Asia/Tashkent).
2. CRM: customer name, phone, consent/source, need, status, notes, next follow-up date.
3. Sales pipeline: new -> contacted -> offer -> negotiation -> won/lost; record amount only when the owner confirms it.
4. Catalogue: products/services, price, stock (optional), active/inactive.
5. Orders: customer, items, quantity, agreed price, delivery/status; no payment collection in v1.
6. Daily finance ledger: income/expense entries manually confirmed by owner; show totals, never claim bank reconciliation.
7. AI assistant: draft Uzbek/Russian customer messages, summarize a lead, suggest next actions, prepare an offer outline. AI output is always a draft until a human approves it.
8. Reports: leads, conversion, sales totals, overdue follow-ups, top products/services.
9. Data export and account deletion/export workflow.
10. Activity/audit log for every write operation.

## Explicitly out of scope for v1
- Automatic payments, money transfers, tax filing, bank scraping, autonomous pricing, automatic outbound messages, scraping personal accounts, credit scoring, payroll, and legal/accounting advice.
- Telegram/Instagram/Payme/Click integrations are labelled not connected until credentials, official permissions, and end-to-end tests exist.

## Technical architecture
- Frontend: responsive vanilla JS/CSS pages, mobile-first, accessible forms, low-bandwidth payloads.
- Backend: existing Node.js 20+ Express service; versioned /api/business/v1 routes.
- Database: PostgreSQL (Neon if available). Tenant isolation is mandatory: every business-owned row carries business_id; all queries scope by authenticated membership. Do not use localStorage or a shared JSON file as production source of truth.
- Authentication: reuse the platform's established identity/session only after confirming its security model; otherwise implement a dedicated business account flow with hashed passwords or verified OTP, secure HttpOnly cookies, CSRF/origin checks, rate limits, and session revocation.
- Roles: owner, manager, operator, read_only.
- AI: provider adapter; native fallback for non-generative operations; provider keys remain server-side. Never send a customer's personal data to an external model unless the business has explicitly enabled that provider and consent/privacy notice is shown.
- Background work: queue only after the first synchronous workflow is stable; retries must be idempotent.
- Observability: request IDs, structured error logs, health checks, audit events; never log passwords, tokens, or full customer messages.

## Core data model
- businesses(id, name, category, region, currency, timezone, created_at)
- business_memberships(id, business_id, user_id, role, created_at)
- customers(id, business_id, name, phone, email, source, consent_status, created_at, updated_at)
- leads(id, business_id, customer_id, need, stage, estimated_value, next_follow_up_at, created_at, updated_at)
- products(id, business_id, name, description, price_uzs, stock_qty, active, created_at, updated_at)
- orders(id, business_id, customer_id, status, total_uzs, notes, created_at, updated_at)
- order_items(id, business_id, order_id, product_id, title_snapshot, quantity, unit_price_uzs)
- ledger_entries(id, business_id, kind, amount_uzs, category, note, occurred_at, created_by)
- ai_drafts(id, business_id, customer_id, purpose, provider, content, status, created_at, approved_at)
- audit_events(id, business_id, actor_user_id, action, entity_type, entity_id, metadata_json, created_at)

All amounts are integer UZS; validate non-negative values and prevent cross-business foreign-key references. Use database constraints and indexes for business_id + created_at/status.

## Security and reliability requirements
- Enforce tenant isolation in every endpoint and test cross-tenant access denial.
- Validate and normalize Uzbek phone numbers; do not require a phone if another contact method is supplied.
- Escape all user content in the UI; use parameterized SQL.
- Rate-limit login, AI generation, and write routes.
- AI drafts cannot trigger external actions.
- No payment, message, delete, or account-level destructive action without explicit human confirmation.
- Daily backups and tested restore before production customer onboarding.
- Keep secrets only in Render environment variables/secret store.

## Acceptance tests for v1
1. A new business owner can create a business profile on a phone.
2. Owner can create, edit, search, and archive a customer.
3. Owner can move a lead through each valid stage and see correct counts.
4. Owner can create products/services and record an order with correct totals.
5. Owner can record income/expense and see correct daily/monthly totals.
6. A second business cannot read, modify, or infer the first business's records (403/404).
7. Unauthenticated requests cannot read or mutate business data.
8. AI message generation returns a draft, clearly labelled, and never sends it.
9. Data export is complete and machine-readable.
10. Tests pass; production health endpoint and a real mobile browser smoke test pass before announcing launch.

## Current repository audit (2026-12-08)
- Repository: Ulugbek4801741/ulugbek-ai; Node.js/Express; deployed Render service ulugbek-ai1 points to this repository's main branch.
- Existing /sales.html and /api/sales provide an admin-only sales workspace with CRM leads, a 10-role workflow catalogue, draft-only outreach, and Ollama Cloud adapter.
- Existing sales records are stored in sales-department.json; this is not PostgreSQL and does not provide multi-tenant SaaS isolation.
- Existing /sales.html requires an administrator session. It is not yet a customer self-service onboarding flow.
- Existing business hub in public/business-hub.js stores products, shipments, ads, taxis and courses in browser localStorage; this is not shared server-side business storage.
- The Render service currently reports the ulugbek-ai1 service on the free plan, while the repository Blueprint describes a paid plan and disk. The live service configuration must be reconciled before relying on persistent disk.
- Therefore the existing workspace is a useful internal prototype, not yet a production-ready multi-business SaaS. Do not describe v1 as live until database persistence, tenant isolation, authentication, backups, and mobile smoke tests are complete.

## Delivery sequence
Phase A — baseline: inspect live environment, current tests, database connectivity and admin auth; add regression tests.
Phase B — data foundation: PostgreSQL schema/migrations, tenant-scoped repository layer, auth and roles.
Phase C — core UI/API: business onboarding, CRM, catalogue, orders and ledger.
Phase D — AI assistance: opt-in provider adapter, draft-only workflows and audit events.
Phase E — QA: unit/integration tests, cross-tenant security tests, phone-browser smoke tests, backup/restore.
Phase F — pilot: onboard 3–5 local businesses, measure weekly active usage, time saved, lead response time and paid conversion; only then expand.