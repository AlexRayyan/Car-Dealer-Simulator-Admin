# Adjustment delivery gate
The player browser now supports a local preview only. It intentionally cannot submit a live adjustment. The preview balance is not authoritative. Existing Unity saves are whole JSON snapshots and can overwrite cloud edits on a later save. Do not directly patch saveJson from this admin UI.

Before production:
- Rotate credentials previously stored as plain variables; verify encrypted runtime binding.
- Keep reader account read-only. Use a separate narrowly scoped writer or trusted backend; assess IAM limits and rules.
- Store immutable adjustment commands with unique IDs, target canonical account, signed integer delta, resource, reason, notification preference and server timestamp. Enforce administrator identity and request idempotency server-side.
- Implement Unity consumption with durable applied-command IDs and atomic persistence of balance and receipts, including offline/retry/concurrent-device cases. Enforce actual energy cap and integer range using authoritative game logic.
- Record server audit trail and delivery state; never claim delivery merely because a command was queued.
- Validate legacy IDs and existing voucher implementation before targeting them. Global rewards should be lazy-claimed and idempotent, not bulk rewriting saves.
- Test with isolated data before enabling production writes.
