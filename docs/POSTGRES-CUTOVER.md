# PostgreSQL cutover — NO-GO LIVE; owner authorization required

## Preconditions
Do not run production commands until the owner explicitly approves the exact target and cutover. Resolve PR #7 separately. Confirm dedicated HTTPS origin, Coolify service, PostgreSQL target, secret handling, and maintenance window. Require fully green CI on the exact release SHA, independent restore proof, and rollback plan. No SQLite runtime fallback.

## Offline migration
Stop all old writers and preserve a coherent SQLite backup via SQLite backup API; never copy an active WAL database alone. Keep backup immutable and retain the original 32-byte CLOVER_TOKEN_KEY separately in the approved vault. Provision an empty dedicated PostgreSQL database; use private environment configuration, never print URLs, tokens or keys. Apply migrations/001_connector.sql using psql with ON_ERROR_STOP=1. Run:
```sh
node scripts/import-sqlite.mjs --dry-run /private/backup.sqlite
node scripts/import-sqlite.mjs --apply /private/backup.sqlite --allow-target-write
```
The second command is reserved for an explicitly authorized target. The importer checks all four table counts and fingerprints, validates AES-GCM envelopes, refuses nonempty targets, and rolls back on mismatch.

## Backup and restoration gate
Use disposable PostgreSQL databases only for rehearsal, with fictional rows in all four tables and a fixture encryption key. Use pg_dump -Fc and pg_restore --exit-on-error --single-transaction into a separate empty database. Compare canonical SHA-256 fingerprints using fingerprint(table, rows) from scripts/sqlite-dry-run.mjs for all four tables, plus decryptability and schema/index checks. Do not record row contents or credentials. Record exact SHA, PostgreSQL/client versions, archive SHA-256, four counts and fingerprint comparisons, and exit statuses. Keep production backup access restricted.

## Docker gate
The current Connector workflow omits DATABASE_URL and a PostgreSQL service. Runtime branch 1f3e0c7 historically passed its smoke, but that is not evidence for this candidate. Owner must authorize any previously refused workflow correction. For an approved isolated runner, start PostgreSQL, apply migration, build Dockerfile with SOURCE_COMMIT, and pass DATABASE_URL reachable from the container. Check /api/health exact release, empty /api/public/directory and 303 OAuth start using fictional credentials. No calls to real Clover. Never add a SQLite fallback, fake health, or conditional test bypass.

## Cutover and rollback
Owner alone authorizes merge/deploy, database import and service changes. Verify deployed SHA and health from external HTTPS, then approved merchant OAuth, webhook invalidation, directory and physical POS/printer/KDS as applicable. Before new writes, rollback may restore the original service and immutable source. After new writes, stop writers and reconcile newer token rotations and removals before any rollback; never discard new credentials or reactivate deleted merchants. Preserve audit receipts. Do not treat a merge or a green fixture test as LIVE.
