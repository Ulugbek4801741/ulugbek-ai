# Parallel agent orchestration

## What starts the workers

The Render process keeps background work disabled by default. Set the following
service environment variables to enable only the workers you intend to run:

- `ENABLE_AUTOPILOT=true` — starts the admin watchdog and Self-Recovery.
- `ENABLE_DEVELOPER_AGENT=true` — starts the read-only GitHub repository auditor.
- `ENABLE_BACKGROUND_LEARNING=true` — starts the bounded public knowledge and language-learning workers.
- `AGENT_ORCHESTRATOR_INTERVAL_MS=900000` — optional orchestration interval (minimum 60 seconds).

The orchestrator is started only when both `ENABLE_AUTOPILOT` and
`ENABLE_DEVELOPER_AGENT` are enabled (or the legacy
`ENABLE_BACKGROUND_WORKERS=true` switch enables all of them). It has a
single-process in-flight guard and runs independent diagnostics, repository
audit, watchdog check, and learning status collection with
`Promise.allSettled`.

## Admin endpoints

- `GET /api/admin/agent-orchestrator/status`
- `POST /api/admin/agent-orchestrator/run`

Both require the existing administrator session. The manual run endpoint does
not accept arbitrary code or shell commands.

## SystemBridge is a separate feature

`ULUGBEK_SYSTEM_BRIDGE_SECRET` (32+ characters) enables the authenticated
SystemBridge command adapter. Its absence does **not** prevent the background
workers above from starting. The current adapter generates its internal admin
key in memory; it does not read `ULUGBEK_ADMIN_KEY_HASH`. Do not add secrets to
GitHub files or commit them.

## Safety and limitations

- Developer Agent performs a read-only audit and creates reviewable proposals;
  it does not apply patches.
- This orchestrator does not execute `npm test` or Android builds inside the
  Render web process. GitHub Actions remains the test/build authority.
- No merge, source-code write, or production deployment is performed.
- The SystemBridge queue remains bounded and sequential; parallelism here is
  only across independent agent checks.
- Keep the Render service at one instance if using local in-process locks.
  `WEB_CONCURRENCY=1` alone is not a substitute for setting the Render
  instance count to one.
- Start background learning selectively on small/free instances because it
  adds network and memory load.
