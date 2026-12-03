# ULUGBEK AI service module audit and redesign plan

Date: 2026-12-03
Scope: ULUGBEK AI only. No ASILBEK AI code, data, servers, credentials, or memory are involved.

## Current top-level navigation

The top-right three-dot menu is implemented in `public/index.html` and `public/mini-menu.js`. Before this change it mixed AI prompts, direct page links, and business-service prompts in one long ungrouped list. Taxi and advertising were not directly discoverable from that menu. The business hub is created by `public/business-hub.js`; the service entries are store, logistics, advertising, taxi, courses, and social.

This PR groups the menu into:
- Biznes xizmatlari
- Ta’lim va media
- AI yordamchi va vositalar
- Xavfsizlik

It also adds a local search field and makes the existing store, logistics, advertising, taxi, courses, social, business-creation, and business-automation actions discoverable from the three-dot menu.

## Existing module inventory and honest status

| Module | Existing implementation | Current limitation / next work |
|---|---|---|
| Online store | `public/regional-marketplace.js` plus `modules/regional-marketplace-api.js`: API-backed product catalog, search, region filters, seller listings, requests, orders, seller/buyer views, and order chat | Payment processing is not configured; sellers are not independently verified; delivery is not guaranteed. Improve storefront, product detail, seller trust, order tracking, and mobile filters without claiming payment integration. |
| Logistics | Business hub form for shipment reference, recipient, phone, destination, and local status | Current records use browser localStorage. No carrier API, live courier assignment, GPS tracking, or server-backed shipment state was verified. Define a shipment API contract before implementing dispatch/tracking. |
| Advertising | Business hub draft ad title/body/URL and local status | Current records use browser localStorage. No ad delivery network, audience targeting, billing, conversion analytics, or campaign API was verified. Start with campaign drafts and measurable local preview; do not spend money or publish externally without approval. |
| Taxi | Business hub driver/service name, phone, vehicle, route, and price offer | Current records use browser localStorage. This is a driver/route listing form, not a ride-hailing service. No maps, fare engine, driver dispatch, location tracking, or payment provider was verified. Define provider, location, consent, safety, and booking contracts first. |
| Courses | `public/courses.html` and `public/courses.js`: server-backed course catalog, search/category/type filters, teacher/student/parent roles, lessons, tests, progress, rankings, and approvals | Improve course discovery, learning paths, lesson player, progress dashboard, and accessibility. Preserve the existing backend contract and approval rules. |
| Social | `public/social.html`, `public/social.js`, and `modules/social-network.js` | Inspect each post, group, messaging, media, moderation, and privacy flow before visual redesign. |
| Video Studio | `public/video-studio.html/.js/.css` | Verify real generation providers and job status before advertising any generation capability. |

## Reference review and patterns to adapt

- Yandex Go: upfront fare and route estimate, clear ride class choice, multi-stop editing, driver chat, and map tracking. Adapt the interaction sequence only after a real transport/driver API is specified. Reference: https://go.yandex.uz/en_tr/
- MyTaxi Uzbekistan redesign case: destination entry, pickup map, car/fare selection, language choice, and clear ride confirmation flow. Reference: https://marketing.uz/brend-goda-2021/uz/uploads/works/pdf/3dd8cc97469bb1b8356a4d2c3ee20f89.pdf
- Coursera: topic/category discovery, career paths, institution/teacher credibility, free previews, and structured programs. Reference: https://www.coursera.org/
- Udemy: search-first catalog, popular skill discovery, instructor-led courses, and clear course detail. Reference: https://www.udemy.com/en/
- Shopify: responsive storefront themes, custom menus/filters, product discovery, order management, shipping, and checkout patterns. Reference: https://www.shopify.com/products
- Meta Business Suite: campaign-level organization, objective-aligned metrics, reporting, audience insights, and A/B testing. Reference: https://business.facebook.com/business/learn/lessons/meta-business-suite-inbox-insights

## Current design tokens observed

- Main chat: white/light neutral surfaces, text `#202123`, border `#e5e7eb`, blue accent `#315fe9`; dark/warm/green themes are supported through CSS variables.
- Regional marketplace: pale neutral background `#f7f8fa`, deep green `#0d7a5f`, rounded product cards and mobile bottom navigation.
- Courses: pale blue-grey `#f5f7fb`, blue `#347cf6`, purple `#8158e8`, orange `#ff8a24`, horizontal course rails and responsive catalog cards.

The redesigned menu deliberately uses the main chat CSS variables so it remains consistent with the user's selected theme. It does not force one fixed palette across all modules.

## Safe implementation sequence

1. Make every existing service discoverable from the three-dot menu (this PR).
2. Improve the API-backed online store UI while preserving its existing endpoint contract.
3. Upgrade courses discovery and learner experience without changing roles or payment approvals.
4. Specify and implement server-side logistics records before adding carrier integrations.
5. Specify taxi booking, location consent, fare calculation, dispatch, and cancellation contracts before building a real ride flow.
6. Build advertising campaign drafts and analytics only after defining ad account permissions and external publishing approval.
7. Audit social and video modules separately, including moderation, privacy, and real provider readiness.

## Safety boundaries

- No production deploy or restart.
- No main merge.
- No secrets, tokens, permissions, billing, or paid provider changes.
- No destructive data operations or migrations.
- No fake taxi dispatch, courier tracking, payment, ad delivery, or AI media generation claims.
- Each module should have its own API-contract tests and regression tests before it is described as operational.
