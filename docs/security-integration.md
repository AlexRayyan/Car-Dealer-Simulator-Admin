# Production integration gate

The current UI is a synthetic demo, not an authenticated admin application. Do not deploy it as a production admin panel.

- Configure Google sign-in with Firebase Auth using public client configuration only.
- Worker API must verify Firebase ID token signature, issuer, audience, expiry and authorized admin role on every privileged request. Never trust a frontend role or email alone.
- Keep service credentials in Worker secrets; deny direct client access to administrative collections.
- Use paginated player reads; never expose cached player data publicly. Disable shared HTTP caching for personal data.
- Queue rewards and edits separately from saveJson; reconcile with atomic idempotency and revision protection. Audit each mutation server-side.
- Verify deployed rules and existing Unity voucher implementation before enabling writes.
- Protected preview requires access control before any real data is connected.
- CI currently checks compilation and bundling only; runtime, authorization and synchronization tests remain mandatory.
