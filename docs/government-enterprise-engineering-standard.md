# ULUGBEK AI Government & Enterprise Engineering Standard

Status: architecture baseline / implementation plan (not a certification or claim of production readiness).

## Mission

Build a high-assurance, Uzbek-first AI software-engineering workspace for lawful civilian government and enterprise systems. The product must help teams specify, design, implement, verify, document, and maintain complex services. "Military-grade precision" is treated as a quality aspiration: measurable requirements, traceability, disciplined change control, independent verification, and fail-safe operation. It is not a claim of military certification.

## Product workspaces

1. Policy and legal research: source-backed summaries, version/date tracking, jurisdiction labels, uncertainty statements, and human legal review.
2. Public digital services: accessible citizen portals, applications, case tracking, notifications, and multilingual UX.
3. Organization management: role-based workflows, records, approvals, reporting, and audit trails.
4. Data and analytics: governed datasets, provenance, quality checks, retention rules, and reproducible reports.
5. Software engineering: requirements, architecture, UI/UX prototypes, frontend, backend, APIs, database migrations, mobile clients, tests, deployment plans, and maintenance.
6. Security and assurance: threat models, dependency checks, access reviews, audit evidence, incident runbooks, and privacy assessments.

## Engineering agent roles

- Orchestrator: converts a request into acceptance criteria, milestones, risks, and bounded tasks.
- Requirements analyst: identifies users, legal constraints, edge cases, and measurable acceptance tests.
- Solution architect: produces system context, component boundaries, data flows, integration contracts, and architecture decision records.
- UX/UI designer: produces responsive, accessible design systems, user journeys, wireframes, and implementation-ready component specs.
- Frontend engineer: implements web and mobile interfaces.
- Backend engineer: implements APIs, domain logic, queues, and integrations.
- Data engineer: designs schemas, migrations, data lineage, retention, and backup/restore.
- Security engineer: performs threat modeling and defensive security review.
- QA engineer: creates unit, integration, end-to-end, accessibility, and regression tests.
- Independent reviewer: checks evidence, requirements coverage, security findings, and release readiness.
- Release engineer: prepares reproducible builds, staged rollout, rollback, and monitoring.

Agents must report evidence and limitations. Role names do not imply that every role is currently implemented or that agents are independent experts.

## Non-negotiable quality gates

1. Requirements gate: every requested feature has an owner, acceptance criteria, priority, and traceable test.
2. Design gate: user flows, responsive layouts, accessibility, and error/empty/loading states are reviewed before implementation.
3. Architecture gate: trust boundaries, data classification, integration contracts, failure modes, and scaling assumptions are documented.
4. Security gate: least privilege, secure session handling, secrets isolation, encryption in transit/at rest where supported, dependency scanning, input validation, rate limits, and audit logging are reviewed.
5. Data gate: provenance, consent/legal basis, minimization, retention, backup, restore, and deletion behavior are specified.
6. Test gate: tests run in CI; failures block release. Critical workflows require integration and end-to-end coverage.
7. Release gate: staging verification, operator checklist, monitoring, rollback plan, and explicit human approval are required.
8. Operations gate: uptime, latency, error rates, security events, backup health, and incident response are monitored.

## High-impact action policy

AI agents may draft code, tests, reports, and deployment plans inside an isolated workspace. They must not independently:
- publish or change official government policy;
- decide eligibility, benefits, enforcement, taxation, legal status, or other rights-affecting outcomes;
- send official notices or messages to citizens;
- access, export, or disclose protected personal data;
- alter production databases, permissions, secrets, DNS, billing, or infrastructure;
- deploy to production or execute irreversible migrations.

Such actions require explicit authorization by a named human role, least-privilege credentials, a recorded reason, and an auditable approval event. Use synthetic or properly anonymized data in development and tests.

## Model strategy

Use a provider-neutral adapter so approved models can be selected per task. Compare models using the same repository tasks and a recorded evaluation set. Evaluate correctness, test pass rate, security findings, latency, cost, Uzbek-language quality, and reproducibility. Do not claim one model is universally best. Keep provider keys on the server; never put them in Android/browser code or Git history. External providers receive only the minimum task context approved for that provider.

## Initial implementation sequence

- Phase 0: inventory existing ULUGBEK AI modules, routes, permissions, data stores, deployment settings, and tests.
- Phase 1: add a requirements-to-tests workflow and traceable project workspace.
- Phase 2: add design brief, user-flow, component-spec, and accessible UI review outputs.
- Phase 3: connect isolated coding workspaces to Git branches and pull requests; never write directly to production branches.
- Phase 4: add CI test orchestration, dependency/security checks, and independent review.
- Phase 5: add controlled staging deployment, health checks, monitoring, and human-approved release.
- Phase 6: pilot with a low-risk public information service using synthetic data before any sensitive or rights-affecting workflow.

## Definition of done

A feature is not "complete" because an agent generated code. It is complete only when:
- acceptance criteria are mapped to tests;
- tests and security checks have recorded results;
- accessibility and responsive behavior are checked;
- data handling and permissions are reviewed;
- deployment and rollback are documented;
- a human reviewer approves the release;
- observed production behavior matches the documented claim.

## Current repository baseline

The repository README currently describes an early web/Android MVP with a task planner, Express endpoints, optional model integrations, a rule-based fallback, and safety controls. It explicitly distinguishes planning from autonomous execution and states that model training, unrestricted crawling, and production deployment are not automatically implemented. This document is a target standard, not proof that these capabilities already exist.
