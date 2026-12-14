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


## 2026-12-14 — latest candidate verification (supersedes older SHA/status above)

Candidate branch: `feat/postgres-schema-20261211`  
Verified candidate SHA: `f9156ce4c092be4b2ba4c8c15ecc76720966af81`  
Legacy `main` remains `fb338a6344cea069281b564dd94a135b4e160e7d`; no merge or production deployment was performed.

### Green CI on the same candidate SHA
- PostgreSQL validation [run 49295975596](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/49295975596): SUCCESS, 10 tests / 10 passed / 0 failed. PostgreSQL server, pg_dump and pg_restore are all 16.16. Restore archive SHA-256: `e0fe7fc8ed2d4a1cc3719b6858c13fe35fe3875eacdad65d343e301126d40d1a`. The four tables each contain one fictional fixture row; before/after fingerprints match exactly; AES-GCM decryptability, BIGINT precision and indexes PASS.
- Connector [run 49295975594](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/49295975594): SUCCESS. `npm test`: 12 passed, 8 PostgreSQL-only tests skipped in this no-DB invocation, 0 failed. The Docker image was built and exercised against a disposable PostgreSQL 16 container on a private Docker network; `001_connector.sql` was applied; `DATABASE_URL` was supplied; Clover credentials and API endpoint were fixtures/Sandbox only. The exact SHA health assertion, empty public directory assertion and OAuth-start HTTP 303 assertion all passed.
- Branch-only workflow correction is in `.github/workflows/check.yml`: provision disposable PostgreSQL, apply schema before app start, pass DATABASE_URL, use Clover Sandbox and clean up containers/network. Main's workflow blob remains unchanged.
- Test-only restore correction is in `test/postgres.test.mjs`; no migration DDL or runtime fallback was weakened.

### Consolidation and remaining gates
- The candidate contains one transactional schema migration, `migrations/001_connector.sql`, covering `installs`, `removals`, `challenges`, `setup`, plus the two required indexes. The offline importer validates four-table fingerprints and AES-GCM envelopes and refuses non-empty targets.
- Main and candidate are still diverged (candidate ahead 25, behind 1 at last comparison). PR #6 and PR #7 remain OPEN/DRAFT; neither is merged. Do not call the candidate deployed.
- `on2go.ca` is the separate static directory repository `takatakca/on2goca`, not the Clover connector. The connector's dedicated HTTPS origin and production Coolify service/database are still unidentified.
- Fresh public DNS-over-HTTPS check: apex A `31.220.96.134`, www CNAME `on2go.ca`, four `mysecurecloudhost.com` nameservers, MX `0 mail.on2go.ca`. Fresh direct fetches on 2026-12-14 returned HTTP 503 for apex, www, both release markers, `/healthz` and `/directory.json`. This is an observed HTTP failure from the fetch vantage, not DNS NXDOMAIN.
- No production PostgreSQL target, Coolify connector service, live database credentials, original encryption key or backup-volume access is available in the inspected project evidence. No production backup/restore, data import, OAuth installation, real webhook or merchant/POS journey has been executed. NO-GO LIVE remains.

See POSTGRES-CUTOVER.md. No merge, deployment, production write, reset, purchase, email or external send authorized/performed.
