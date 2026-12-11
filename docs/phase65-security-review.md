# Phase 6.5 security review

## Dependency audit

The original install resolved **firebase 12.19.0 → @firebase/firestore 4.17.2 → @grpc/grpc-js 1.9.16**. A second path ran through **@firebase/firestore-compat 0.4.14** to the same Firestore package. npm reported four high entries for the affected gRPC package and its three upstream dependents. The upstream entries have no separate advisory IDs.

| Root advisory | Advisory severity | Affected gRPC versions | Fixed releases | Relevant code path |
|---|---|---|---|---|
| CVE-2026-101916 / GHSA-m9gg-hp2v-232j | High | Below 1.13.6 and 1.14.0 through 1.14.4 | 1.13.6 and 1.14.5 | Server authorizes peers using getAuthContext with client certificates optional. |
| CVE-2026-101915 / GHSA-f596-whhp-79r4 | Low | Below 1.13.6 and 1.14.0 through 1.14.4 | 1.13.6 and 1.14.5 | A gRPC server returns error text from a failed handler. |

[Certificate authorization advisory](https://github.com/advisories/GHSA-m9gg-hp2v-232j) · [Error disclosure advisory](https://github.com/advisories/GHSA-f596-whhp-79r4)

The packages were installed as production dependencies via the Firebase umbrella package. The browser uses Firebase App and Auth, the Worker accesses Firestore and Remote Config over HTTP, and the build starts no gRPC server. The vulnerable server code paths are absent from deployment bundles. The advisory was an installed dependency issue, with no identified production runtime or build-tool execution path.

npm suggested upgrading the full Firebase SDK to 13.5.0. The targeted override keeps Firebase 12.19.0 and substitutes **@grpc/grpc-js 1.13.6** under Firestore. This is outside Firestore's declared ~1.9.0 range, which is why the override is scoped to that unused dependency path and locked. The lockfile and **npm ci** make the resolved tree reproducible. The full npm audit reported zero findings after the change. Revisit the override when Firebase pins a patched gRPC release in a planned upgrade.

## Backend evidence

The Worker checks the Firebase token signature, issuer, audience and required claims, then requires the verified, allowlisted Google identity. Secrets remain in runtime bindings. The existing mocked cases exercise 401 and 403 responses, credential handling, opt-in publication, ETag conflicts, protected keys and facility IDs, audit fail-closed behavior, and the durable duplicate publication lock. The final review also aligned JSON validation with Unity for duplicate keys, integer tokens and legacy numeric values.

Use the [owner guide](game-configuration.md) for production read-only and isolated Firebase validation. Live cloud permissions and sign-in remain to be verified in those environments.

The final pass completed 7 Unity contract tests and 19 focused Admin Panel tests. TypeScript, the production build and Cloudflare's packaging dry run passed. The production browser bundle includes Firebase Auth and excludes the Worker, server secret binding names, Firestore SDK and gRPC. The Worker source map traced its one PEM header string to JOSE's PKCS#8 format check, and the bundle and mapped sources contained no PEM key payload. Local Wrangler secret files are ignored by Git.

## Local commit scope pending approval

1. **Dependency security** includes the scoped gRPC override, lockfile and npm ci.
2. **Secure Firebase backend** includes the Worker, bindings, shared Unity validation contract and audit integration.
3. **Configuration UI and editors** includes the navigation, editor forms, calculator and audit details.
4. **Tests and owner documentation** includes the verification suites, test commands, fixture generator and guides.
