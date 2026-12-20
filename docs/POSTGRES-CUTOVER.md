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


## 2026-12-14 — fresh candidate CI evidence; production gate remains NO-GO

Candidate SHA `f9156ce4c092be4b2ba4c8c15ecc76720966af81` on `feat/postgres-schema-20261211` now has both workflows green:
- [PostgreSQL validation 49295975596](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/49295975596): 10/10 passed; pg_dump/pg_restore both 16.16; four fixture-table fingerprints match before/after; AES-GCM decryptability, BIGINT and indexes pass; archive SHA-256 `e0fe7fc8ed2d4a1cc3719b6858c13fe35fe3875eacdad65d343e301126d40d1a`.
- [Connector 49295975594](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/49295975594): application tests pass and Docker smoke succeeds with a disposable PostgreSQL 16 database, applied schema, explicit DATABASE_URL, Clover Sandbox fixtures, exact release SHA health, empty public directory and OAuth-start HTTP 303.

The workflow fix is confined to the candidate branch. Main remains unchanged. These are isolated CI fixtures, not a production backup or restoration.

### Public directory dependency — separate repository
The public directory is `takatakca/on2goca`, not this connector. Its main SHA is `74bb6c6f9f19309cba90f0a6d05202014eddc060`. Google Public DNS currently resolves apex A `31.220.96.134`, www CNAME to apex and MX `0 mail.on2go.ca`. A fresh fetch on 2026-12-14 returned HTTP 503 for apex/www, `/release.txt`, `/healthz` and `/directory.json`. DNS resolution succeeds; the public HTTP surface is not currently verified healthy. The scheduled hosting-audit GitHub Actions run `49195584328` failed again on rerun attempt 2 with no steps/logs available, so it provides no additional DNS/TLS/Coolify proof.

### Production blockers not safely actionable from this context
- The connector's production HTTPS origin and dedicated Coolify resource are not identified; `on2go.ca` belongs to the separate static site and must not be assumed to host the connector.
- No production PostgreSQL target, Coolify read-only access, database credentials, source SQLite volume, immutable backup, or existing encryption key is accessible in the inspected project records.
- Therefore no production `pg_dump`, restore rehearsal against production, import, cutover, or rollback action was run. The owner approval gate for the exact service/target and cutover remains in force.
- Clover app `N4NYCJCZ17FF4` is still documented as draft/not submitted. No real merchant OAuth, real webhook, POS mutation, or merchant order flow is certified.

Do not merge PR #6/#7 or deploy this candidate as a substitute for the missing target, owner approval, production backup/restore evidence and real merchant acceptance.


## 2026-12-14 08:55 HNE — current production gate (supersedes the earlier f9156ce checkpoint)

Candidate HEAD `b831266abfb316af57faea61066cb4c6be12c6cc` has successful CI only: PostgreSQL validation [49297927861](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/49297927861) passed 10/10 with PostgreSQL/pg_dump/pg_restore 16.16 and matching four-table fixture fingerprints; Connector [49297927529](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/49297927529) passed the Docker smoke with disposable PostgreSQL and Sandbox fixtures. The Connector npm test count is 12 pass, 9 skipped, 0 fail. These are synthetic CI fixtures, not a production backup, restoration or merchant certification.

Current blockers remain unchanged: the connector's dedicated HTTPS origin and Coolify service are unidentified; no production PostgreSQL target or credentials, source SQLite volume, original encryption key, immutable backup or approved cutover window is accessible. The owner reports Coolify is returning HTTP 503; this is not a reason to infer a deployed or healthy service. `on2go.ca` is the separate static-directory site, not the connector origin. A stored public fetch at 2026-12-14 13:35Z recorded HTTP 503 for its apex/www and release/health/directory paths, but that observation is from that verifier's vantage and is not a fresh independent probe in this successor session.

No production command, database write, backup, import, merge, deployment, DNS change, Clover merchant action, email or external send was performed. Owner must first identify and explicitly authorize the exact connector service, HTTPS origin, PostgreSQL target, source backup/key access and cutover window. Then perform the documented immutable backup and separate-database restore rehearsal before considering any production cutover.


## Clover portal URL / service-origin gate — 2026-12-14 09:48 HNE

The latest located portal evidence is historical, not a fresh portal read: ON2GO production App ID `N4NYCJCZ17FF4` was recorded on 2026-10-30 as DRAFT/not submitted, with Site URL `https://on2go.ca/` and OAuth response `Code`; the 2026-10-28 production inventory recorded no ON2GO webhook. The connector constructs its callback from `APP_BASE_URL`. Clover requires the callback URI to be a valid subpath of the registered Site URL with an exact scheme/domain match ([Clover OAuth flow](https://docs.clover.com/dev/docs/oauth-flows-in-clover)).

The public directory is a separate repository/service (`takatakca/on2goca`); no verified proxy currently routes `/api/clover/connect/start`, `/api/clover/connect/callback`, or `/api/clover/webhooks` to this connector. The connector origin is still unknown. Do not infer that `on2go.ca` is the connector host or set `APP_BASE_URL` by assumption.

Before cutover, the owner must re-read the current Clover portal settings and choose one explicit topology: (1) retain `on2go.ca` as the registered Site URL and authorize/prove reverse-proxy routing for the connector paths, or (2) authorize updating Site URL, Alternate Launch Path and webhook URL to a dedicated HTTPS connector origin. Verify exact callback and webhook URLs after that decision. No portal, DNS, proxy, Coolify, merchant or production changes are authorized by this note.


## 2026-12-14 16:00 HNE — verified disposable PostgreSQL backup/restore rehearsal

Exact candidate used for this run: `d179d5a2caf491648a5fcdedd05b7640da13d389` on `feat/postgres-schema-20261211`.

- [PostgreSQL validation 49316303671](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/49316303671) completed SUCCESS, 10/10 tests, 0 fail, 0 skip.
- Job 151747129872 ran PostgreSQL 16.16 with `pg_dump` 16.16 and `pg_restore` 16.16. It created separate disposable source and target databases inside the existing CI fixture service, dumped a custom-format archive, and restored into the separate target with `--exit-on-error --single-transaction`.
- Archive SHA-256: `4326f1ea235c641e4458c53dc1a5506bfa8efd69be4cd0456230c520dedfaa38`.
- Four fixture tables each had one row; all four before/after SHA-256 fingerprints matched. AES-GCM decryptability, encrypted token byte equality, BIGINT precision and indexes passed. The SQLite-to-PostgreSQL guarded importer tests also passed target-empty, source/target fingerprint and rollback-on-mismatch checks.
- [Connector 49316303689](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/49316303689) completed SUCCESS; Docker smoke used a disposable PostgreSQL 16 database, schema 001 and fixture DATABASE_URL; exact-SHA health, empty directory and OAuth-start 303 passed.

**Boundary:** this is a CI fixture restore only. It is not a backup or restore of the live merchant SQLite volume and cannot certify production recovery. Production restore remains blocked by the unidentified Clover Coolify resource/origin, missing source volume and immutable backup, missing original 32-byte encryption key, missing production PostgreSQL target/credentials and no approved cutover window. Do not run `--apply` or change production until the owner authorizes the exact target and backup/key access.
