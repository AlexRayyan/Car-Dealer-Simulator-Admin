# Car Dealer Simulator Admin

Phase 1 demo dashboard. Run `npm install`, then `npm run dev`; `npm run build` checks TypeScript and builds the static site.

Synthetic data only. No Firebase credentials, production access, or real mutations. Existing Firestore uses `usersData/{email}` and a `saveJson` string. Future backend must reconcile administrative actions with revision and idempotency protection, not overwrite active saves. Voucher schema awaits Unity audit. Cloudflare deployment and authentication are pending.

[Game Configuration owner setup and verification](docs/game-configuration.md)
