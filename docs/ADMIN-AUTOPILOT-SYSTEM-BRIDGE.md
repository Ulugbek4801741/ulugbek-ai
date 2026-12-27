# Admin Autopilot + SystemBridge

## Purpose

The existing Admin Autopilot remains the watchdog for the Developer Agent and learning worker. This integration adds an optional, authenticated command queue; it does not replace the watchdog.

## Enablement

Set `ULUGBEK_SYSTEM_BRIDGE_SECRET` in the server environment to a cryptographically random secret with at least 32 characters. Keep it private and do not commit it to GitHub. If it is missing or too short, the application starts normally and the bridge command endpoint stays disabled.

The adapter generates a separate random internal admin credential at process startup. It is held only in memory and is never sent to the browser. Requests to the command endpoint must pass the existing `requireAdmin` session middleware.

## Admin command endpoint

`POST /api/admin/autopilot/command`

JSON examples:

```json
{ "action": "DIAGNOSE", "payload": { "source": "admin-console" } }
```

```json
{ "action": "PROPOSE_PATCH", "payload": { "scope": "repository-audit" } }
```

```json
{ "action": "STOP_ALL", "payload": {} }
```

Allowed actions:

- `DIAGNOSE`: queues `selfRecovery.run()` and returns its report.
- `PROPOSE_PATCH`: queues the real Developer Agent `auditOnce()`, then returns pending review proposals. This is read-only; it does not create or apply source-code patches.
- `STOP_ALL`: stops the watchdog, Developer Agent, learning worker, and self-recovery scheduler, then stops accepting new bridge tasks. This is an emergency process-level stop and requires an authenticated admin session.

Every queued command receives a timestamp, random nonce, and HMAC proof before submission. The bridge validates the proof and timestamp and rejects replayed requests. Queue processing is sequential and bounded.

## Safety boundaries

- Existing routes and watchdog behavior are preserved.
- The bridge does not execute shell commands or repository code.
- No source-code writes, Git push/merge, or production deployment are enabled.
- The bridge is process-local; a restart creates a new in-memory queue and internal admin credential.
- Configure the secret in Render only after reviewing the code and confirming the desired enablement.
