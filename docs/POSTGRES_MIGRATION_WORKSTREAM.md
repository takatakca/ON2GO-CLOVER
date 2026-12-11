# PostgreSQL migration workstream (draft, not production-ready)

Branch: `feat/postgres-schema-20261211`
Base: `5ab9ffa10ba499db40a619c6433106138e8883cb`
Schema commit: `df7dab4b3e59775a58b3b9ffc51b1bceb4a5ef14`

## Scope delivered in this commit
- Adds an additive PostgreSQL DDL migration for the four existing SQLite persistence tables: installs, removals, challenges and setup.
- Uses BIGINT for millisecond epoch values and revision counters, BYTEA for the existing encrypted token envelope, and TEXT for snapshots/state.
- Adds indexes for refresh scheduling and expired OAuth challenge cleanup.
- Migration is transaction-wrapped and serialized with a transaction-scoped advisory lock.

## Explicitly not done
- No runtime adapter conversion; `src/store.mjs` still uses `node:sqlite`.
- No `pg` driver dependency or DATABASE_URL configuration.
- No SQLite export/import, token re-encryption, data movement, backup or restore.
- No Coolify access, production database validation, deployment, OAuth, webhook or POS test.
- No production schema has been applied. This SQL is a reviewed starting point only, not an executable cutover plan.

## Required next engineering steps
1. Design and implement a PostgreSQL store adapter preserving the current store interface; use parameterized queries and explicit transactions.
2. Preserve AES-256-GCM token blobs byte-for-byte and retain merchant ID as AAD. Add round-trip tests with fixed fixtures.
3. Review SQLite-specific semantics: `INSERT OR REPLACE`, `ON CONFLICT`, `max()`, `BEGIN IMMEDIATE`, conditional updates and row-count behavior. Implement equivalent PostgreSQL semantics (including atomic webhook handling and compare-and-swap token refresh).
4. Add automated PostgreSQL integration tests using an isolated ephemeral/test database in CI; test concurrency, rollback, OAuth challenge one-time use, uninstall ordering, webhook atomicity, stale snapshots and restart persistence.
5. Define a consistent SQLite backup/export format and a dry-run importer. Compare counts and checksums for all four tables; validate decryptability with the existing key without logging secrets or plaintext tokens.
6. Prove restore to a disposable PostgreSQL instance before proposing any production cutover. Keep SQLite backup untouched and define rollback.
7. Only after owner/operator supplies controlled Coolify/database access and approves the change: schedule reversible cutover, verify deployed SHA, health, persistence, OAuth, webhook and directory propagation.

## Safety
Never print credentials, tokens, OAuth codes, encryption keys, customer data or private Clover payloads. Do not deploy SQLite or this partial PostgreSQL branch. No purchase, email, DNS change, merchant action or Clover Marketplace submission is authorized by this work.
