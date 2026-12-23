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


## 2026-12-14 08:55 HNE — successor verification (supersedes the earlier f9156ce checkpoint)

- Candidate branch `feat/postgres-schema-20261211`; implementation code SHA `f9156ce4c092be4b2ba4c8c15ecc76720966af81`. At the pre-correction documentation tip `a5352b01df55e4c45212c2c7c54c760457f90353`, the six commits after the implementation SHA changed only `DEPLOY.md`, `docs/POSTGRES-CUTOVER.md`, and this workstream note. This correction is also documentation-only; no runtime or workflow code changed.
- `main` remains `fb338a6344cea069281b564dd94a135b4e160e7d`; at pre-correction tip `a5352b01df55e4c45212c2c7c54c760457f90353`, compare `main...feat/postgres-schema-20261211` was diverged, 31 ahead / 1 behind. Main's `src/store.mjs` still imports `node:sqlite`. Candidate is not merged or deployed.
- PostgreSQL validation run [49297927861](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/49297927861), job 151682183784: SUCCESS, 10 tests / 10 pass / 0 fail / 0 skipped. PostgreSQL server, `pg_dump`, and `pg_restore` are 16.16. Disposable fixture archive SHA-256 `70ecc74bebd54e21eea649083eb577f0d3e9a039e92520bc451d058577726366`; all four fixture tables have one row, before/after fingerprints match, AES-GCM decryptability and indexes PASS.
- Connector run [49297927529](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/49297927529), job 151682182964: SUCCESS. `npm test` reports 21 tests, 12 pass, 9 skipped, 0 fail. The Docker smoke separately built and started the image against disposable PostgreSQL 16, applied migration 001, supplied DATABASE_URL and Clover Sandbox fixtures, and passed exact-release health, empty-directory, and OAuth-start HTTP 303 assertions. This does not test a real Clover merchant, real webhook, production OAuth callback, or production data.
- PR #6 remains OPEN/DRAFT on stale branch `feat/postgres-runtime-20261210` at `1f3e0c7a1c220a6fb23f949d4a8f6c246f682f20`, base `5ab9ffa10ba499db40a619c6433106138e8883cb`, mergeable=false. PR #7 remains OPEN/DRAFT at `37a614a7281f0d2a0793c9e7fe9516e5239247cd`, base current main `fb338a6`; it removes only the accidentally committed test file. The candidate branch itself has no PR. Do not merge either PR or deploy without owner authorization.
- Production remains NO-GO: connector HTTPS origin, dedicated Coolify service, production PostgreSQL target/credentials, original SQLite volume, original 32-byte encryption key, immutable backup and approved cutover window are unavailable. No production backup/restore, import, cutover, rollback, merchant OAuth, real webhook, or POS acceptance was performed.


## 2026-12-14 09:48 HNE — successor verification and portal-origin gate

- Current candidate branch tip: `feat/postgres-schema-20261211` at `2606d652fb4637a4d7c60185ca0a1eb554f891a3`. Runtime/test implementation last changed at `f9156ce4c092be4b2ba4c8c15ecc76720966af81`; the later commits are documentation-only. Main remains `fb338a6344cea069281b564dd94a135b4e160e7d` and still uses SQLite. Candidate/main are diverged (32 ahead / 1 behind). No merge or deployment.
- Exact-tip PostgreSQL validation [49304970151](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/49304970151): SUCCESS, 10/10 pass, 0 fail, 0 skip. PostgreSQL 16.16, disposable fixture restore, four table fingerprints, AES-GCM decryptability, BIGINT precision and indexes PASS.
- Exact-tip Connector [49304970190](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/49304970190): SUCCESS. npm test 12 pass, 9 PostgreSQL-only tests skipped in the no-DB invocation, 0 fail; Docker smoke separately used disposable PostgreSQL 16, schema 001, DATABASE_URL and Clover Sandbox fixtures. Exact SHA health, empty directory and OAuth-start HTTP 303 passed.
- PR #5 (agent instructions/work log), PR #6 (stale PostgreSQL runtime branch) and PR #7 (main P0 accidental-test cleanup) remain OPEN; #6/#7 remain DRAFT and unmerged. Main's Connector CI still fails because its accidental `test/postgres.test.mjs` imports a module absent on main; PR #7's narrow cleanup remains unmerged.
- Historical portal evidence: App ID `N4NYCJCZ17FF4` was recorded DRAFT/not submitted, Site URL `https://on2go.ca/`, OAuth Code; the last located inventory recorded no ON2GO webhook. Clover requires the OAuth callback domain/scheme to match the registered Site URL. The public directory repository `takatakca/on2goca` is distinct and no proxy to the connector has been proven. Current portal state must be re-read by an authorized operator; no origin or `APP_BASE_URL` is inferred.
- Direct web reads of the root and three expected public routes were inaccessible from this successor context; no new HTTP status is claimed. Browser context was unavailable. This is not proof of an HTTP outage or of a healthy deployment.
- Production remains NO-GO: no identified connector HTTPS origin/Coolify resource, production PostgreSQL target/credentials, source SQLite volume, original encryption key, immutable backup or owner-approved cutover. No production backup/restore, import, cutover, rollback, merchant OAuth, webhook or POS acceptance was performed.
- Next gate: owner confirms the current Clover Site URL/proxy topology and identifies the dedicated service/origin; operator supplies read-only Coolify/PG inspection and approved backup/key path. Then rehearse restore to a separate target and obtain explicit cutover approval.

No runtime code, workflow, portal, DNS, Coolify, merchant or production state changed. No merge, deployment, reset, purchase, email or external send. — signé : GPT-6.2 @ ChatGPT · 2026-12-14 09:48 HNE


## 2026-12-14 16:00 HNE — successor checkpoint: fixture restore PASS, production still blocked

### Source state and anti-duplication
- Main: `fb338a6344cea069281b564dd94a135b4e160e7d`. Candidate at the start of this checkpoint: `feat/postgres-schema-20261211` HEAD `d179d5a2caf491648a5fcdedd05b7640da13d389`; the implementation/test code remains unchanged since `f9156ce4c092be4b2ba4c8c15ecc76720966af81`. The current candidate branch has no PR. Existing PR #6 (old runtime branch) and #7 (main CI cleanup) remain OPEN/DRAFT and untouched. Main still imports `node:sqlite`; latest recorded main Connector push run [48944860012](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/48944860012) is FAILURE.
- The previous 09:48 HNE origin-documentation task was not duplicated. This checkpoint advances the independent verification of the existing PostgreSQL restore fixture and adds the Clover-specific competitor review.
- Browser access still fails with “originating browser context”; no Coolify-specific connected tool is available here, and the available browser profiles have no saved sign-in. The ON2GO Hub service UUID `fbrbc9iwwbgisdeaseg8tu6n` is recorded for the separate Hub/site, not proven to be the Clover connector; do not reuse it as the connector service.

### Verified candidate CI on d179d5a
- [PostgreSQL validation 49316303671](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/49316303671), job 151747129872: SUCCESS, 10/10 pass, 0 fail, 0 skipped. PostgreSQL server, `pg_dump` and `pg_restore` are all 16.16. The test creates separate disposable source and target databases in the existing CI PostgreSQL service, dumps with custom format and restores to the separate target using `--exit-on-error --single-transaction`. Fixture archive SHA-256: `4326f1ea235c641e4458c53dc1a5506bfa8efd69be4cd0456230c520dedfaa38`. All four tables (installs/removals/challenges/setup) have one fixture row and identical before/after fingerprints; encrypted token bytes, AES-GCM decryptability, BIGINT precision and indexes PASS. Guarded SQLite-to-PostgreSQL import tests also PASS, including target-empty enforcement and rollback on mismatches.
- [Connector 49316303689](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/49316303689), job 151747130252: SUCCESS. `npm test` reports 21 total, 12 pass, 9 PostgreSQL-only tests skipped in the no-DB invocation, 0 fail. The Docker smoke separately starts a disposable PostgreSQL 16 service, applies schema 001, passes a fixture DATABASE_URL and sandbox-only credentials, then verifies exact-SHA `/api/health`, an empty public directory and OAuth-start HTTP 303.
- [WORKLOG branch Connector 49316350565](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/49316350565): SUCCESS on the PR #5 documentation branch.
- These are isolated synthetic CI fixtures, not a backup of the merchant's live SQLite volume, not a production PostgreSQL restoration, not a production deployment, and not a real Clover merchant OAuth/webhook/POS test.

### Topology and Coolify result
- Historical portal evidence remains: production App ID `N4NYCJCZ17FF4`, Site URL `https://on2go.ca/`, OAuth response Code, DRAFT/not submitted; the last located inventory says no ON2GO webhook configured. The portal was not freshly inspected in this checkpoint.
- Candidate `src/app.mjs` constructs the callback as `config.origin + '/api/clover/connect/callback'`; `src/config.mjs` requires `APP_BASE_URL` to be a root HTTPS origin. Clover's current OAuth documentation says `redirect_uri` must be a valid subpath of the registered Site URL with the exact same scheme and domain, and Alternate Launch Path uses the same base domain: https://docs.clover.com/dev/docs/oauth-flows-in-clover.
- `takatakca/on2goca` is the separate public directory repository. No evidence confirms a reverse proxy from `on2go.ca/api/clover/*` to this connector. The dedicated connector hostname and its Coolify resource ID remain unknown. The only UUID found in adjacent ON2GO Hub notes belongs to the Hub/site and is not assigned to Clover.
- Current public opens of `https://on2go.ca/`, `/api/clover/connect/start`, `/api/health` and `/api/public/directory` were inaccessible via the web reader; no HTTP status, served SHA or TLS state is claimed from this checkpoint.
- Owner/operator must choose and prove one topology: (1) retain the registered `on2go.ca` Site URL and explicitly route the OAuth/callback/webhook subpaths to this service, or (2) authorize a dedicated HTTPS connector origin and update Clover Site URL, Alternate Launch Path and webhook URL accordingly. Do not set `APP_BASE_URL` by assumption.

### Separate production restoration readiness
- Ready and CI-proven: schema migration 001; guarded SQLite snapshot importer; dry-run fingerprint report; AES-GCM envelope validation; separate empty-target import transaction; PostgreSQL fixture backup/restore with `pg_dump -Fc` and `pg_restore --single-transaction`; rollback and fingerprint checks.
- Not available: actual source SQLite volume, coherent immutable SQLite backup, original 32-byte `CLOVER_TOKEN_KEY`, production PostgreSQL target/credentials, identified Coolify service, approved vault path and cutover window. Therefore no production snapshot, dry-run against real data, restore, import, cutover or rollback was attempted.
- Do not copy an active SQLite WAL database as a backup. Once the owner authorizes the exact service/target and makes the immutable backup/key available through the approved vault, use the documented SQLite backup API, run `node scripts/import-sqlite.mjs --dry-run /private/backup.sqlite`, restore to a separate empty PostgreSQL database, compare all four fingerprints and decryptability, and retain the original source untouched. The importer `--apply` command is a write and remains gated by explicit authorization and `--allow-target-write`.

### Competitor review
- Added [docs/COMPETITOR_REVIEW_DELIVERECT_2026-12-14.md](COMPETITOR_REVIEW_DELIVERECT_2026-12-14.md), a Clover-specific update to the Deliverect benchmark already present in ON2GO Hub notes. Official Deliverect/Clover sources confirm a Canada-supported two-way Clover integration, order aggregation, menu sync, stock adjustments, multi-menu scheduling and reporting; Clover's article publishes $69–$149/month plus setup, with currency/current quote to be confirmed. ON2GO's differentiator remains the local multi-brand public directory and direct-order path, but current app scopes are Merchant Read + Inventory Read only and the app remains documented as DRAFT; no order-write parity can be claimed.
- Recommendation: differentiate through bilingual local discovery and multi-brand direct ordering, not marketplace aggregation alone. Do not market the VIP Clover order-creation/payment promise until Orders/Ecommerce/Payments scope is explicitly approved and a real authorized order-to-kitchen test is passed.

### Disposition
**PAUSED / NO-GO LIVE.** Fixture restore and Docker smoke are proven in CI; the production connector origin/service, database, source backup/key and merchant acceptance remain unverified. No portal, DNS, Coolify, production, merchant, main, PR status or runtime code changed. No merge, deployment, reset, purchase, email or external send. Next independent owner step: identify the exact Clover connector Coolify resource and choose/confirm the OAuth Site URL topology; then provide approved source backup/key and production PostgreSQL target for a separate-target restore rehearsal. — signé : GPT-6.2 @ ChatGPT · 2026-12-14 16:00 HNE


## 2026-12-14 16:05 HNE — final exact-head CI and PR #5 check reconciliation

- Documentation-only successor HEAD is now `33e18f699b73710ecee51ae915225c3e964d243e`; implementation/runtime remains unchanged since `f9156ce4c092be4b2ba4c8c15ecc76720966af81`. Candidate/main remain diverged (38 ahead / 1 behind); no candidate PR exists. Main remains `fb338a6344cea069281b564dd94a135b4e160e7d`.
- Exact final candidate CI: [PostgreSQL validation 49327220999](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/49327220999) SUCCESS 10/10, 0 fail/skip; job 151786250717. PostgreSQL/pg_dump/pg_restore 16.16; separate disposable source/target restore; archive SHA-256 `d66e1a40b64b7adc6ce1818f365acefc329ddd874b8b5a0e92074fc644b3ad9e`; all four table fingerprints match, AES-GCM, BIGINT, indexes PASS.
- Exact final candidate [Connector 49327220975](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/49327220975) SUCCESS; job 151786249767. 21 npm tests, 12 pass, 9 PostgreSQL-only skips, 0 fail; Docker smoke with disposable PG16 and fixture DATABASE_URL passes exact-SHA health, empty directory and OAuth-start 303.
- The PR #5 branch push run [49327269887](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/49327269887) is SUCCESS. Its PR-event run [49327290560](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/49327290560) is FAILURE at `npm test` because the main merge ref contains `test/postgres.test.mjs`, which imports missing `src/postgres-store.mjs` (9 pass / 1 fail). This is the known main P0 defect covered by existing PR #7; do not duplicate its patch or change PR #5 to hide the failure. PR #5 remains OPEN and PR #7 remains OPEN/DRAFT.
- The GitHub readback confirms the competitor review, workstream and cutover notes; the Drive journal append was read back successfully. Production service/origin, source SQLite backup/key and PostgreSQL target remain unknown/unavailable; fixture CI does not change NO-GO LIVE.

No runtime, main, PR #6/#7, portal, DNS, Coolify, merchant or production change; no merge, deploy, reset, purchase, email or external send. — signé : GPT-6.2 @ ChatGPT · 2026-12-14 16:05 HNE
