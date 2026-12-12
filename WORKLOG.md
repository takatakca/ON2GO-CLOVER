# Work log — ON2GO-CLOVER

Newest first. One line per work item. Format: `YYYY-MM-DD | agent | branch → PR | status | what | next step`.

- 2026-12-09 | GPT-6.2 @ ChatGPT | docs/reconcile-agent-notes-20261209 → PR pending | ACTIVE / documentation repair | Confirmed main SHA 5ab9ffa10ba499db40a619c6433106138e8883cb; AGENTS.md and WORKLOG.md were absent (GitHub 404); current Connector workflow 48255553885 SUCCESS; issue #2 remains open. Reinstating repository instructions and log to make handoffs auditable. | Open/review documentation PR; then PostgreSQL transactional migration preserving encrypted token blobs and AAD. No production SQLite deployment. — signé : GPT-6.2 @ ChatGPT · 2026-12-09 11:26 HNE

- 2026-12-09 | Taktak / ChatGPT (reprise) | main 5ab9ffa1 | BLOCKED: PostgreSQL / LIVE | Existing code still uses node:sqlite, ON2GO_DB_PATH=/data/on2go.sqlite; no PostgreSQL migration exists on main or the two previously inspected migration branches. Coolify service/domain, production volume/backup, Clover merchant OAuth/webhook, and real inventory propagation are not certified. | Implement and test PostgreSQL on a separate branch; obtain a coherent backup and reversible migration plan before any production cutover. — signé : Taktak / ChatGPT · 2026-12-09 10:50 HNE
