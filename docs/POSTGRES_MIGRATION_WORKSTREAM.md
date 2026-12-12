# PostgreSQL migration workstream — candidate, NO-GO LIVE

Branch: feat/postgres-schema-20261211
Verified application SHA: 1a4acda97c475d23b3bc049262181a2b8d82bec9
Base: 5ab9ffa10ba499db40a619c6433106138e8883cb

## Delivered and tested
- Explicit transactional DDL: installs, removals, challenges, setup; BIGINT revisions and timestamps, BYTEA encrypted envelopes, TEXT snapshots.
- PostgreSQL runtime adapter; mandatory DATABASE_URL; no SQLite fallback.
- Offline read-only SQLite importer, guarded apply to empty target, AES-GCM validation and four-table fingerprints verified before commit.
- Per-merchant row lock before token refresh, committed rotation before menu access, snapshot CAS.
- PostgreSQL CI 49006618963: 9/9 passed, including six concurrency regressions. Connector 49006619052: 12 passed, 8 skipped, smoke failed.
- Legacy main is not certified. Corrective PR #7 remains owner-reserved.

## Remaining gates
- Actual pg_dump/pg_restore on this candidate, full four-table fingerprints and decryptability after restore.
- Docker smoke with a real isolated PostgreSQL service and explicit DATABASE_URL; current Connector workflow is blocked by the previously refused modification. Do not bypass or weaken startup validation.
- Verify lockfile without regeneration, complete green CI on the final SHA, owner-approved cutover, deployed SHA, public health and real authorized merchant certification.

See POSTGRES-CUTOVER.md. No production writes, reset, merge, deployment, external communication or purchase authorized.
