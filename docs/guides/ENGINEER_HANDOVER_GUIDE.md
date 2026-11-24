# Engineer Handover & Technical Takeover Guide
## Noventiq Malaysia Pipeline Tracker Platform

Welcome to the **Noventiq Malaysia Commercial Pipeline Tracker** codebase! This document provides a comprehensive technical blueprint, database setup guide, and Git collaboration standard for engineering continuity.

---

## 1. Executive Architecture & Tech Stack

The application is engineered as a high-density, low-latency commercial operations platform built strictly on **Node.js 24 LTS**.

* **Runtime:** Node.js 24 LTS (local standard: `v24.18.0`).
* **Backend:** Express 4.x with RESTful JSON endpoints, memory-first caching, and zero-trust RBAC middleware.
* **Frontend:** High-performance Vanilla JavaScript, CSS3 Grid/Flexbox, HTML5 (no heavy Webpack/Vite/React build overhead; zero bundle lag).
* **Visualization:** Chart.js 4.x (Donuts, Combo Bar/Line, Micro-Velocity Stacked Bars, Horizontal Leaderboards) + Lucide Icons.
* **Spreadsheet Processing:** SheetJS (`xlsx`) for parsing Creatio and competitor files with dynamic column mapping.
* **Datastore Tier:** Resilient Dual Datastore Architecture:
  1. **Local Mode (Default):** Zero-dependency in-memory datastore with automatic JSON persistence (`database/pipeline_store.json`).
  2. **Cloud Mode (Azure SQL):** Enterprise connection pooling via `mssql` (`tedious`) targeting Azure SQL Serverless (`sqldb-noventiq-pipeline-staging`).

---

## 2. Directory Structure & Key Files

```
├── .env.example                          # Blueprint for environment variables
├── package.json                          # Dependencies & NPM scripts (start, test)
├── README.md                             # Quick project overview & persona matrix
├── AGENTS.md                             # Core repository rules, guardrails & standards
├── PATCH_LOG.md                          # Granular audit log of every patch applied
├── src/
│   ├── server/
│   │   ├── index.js                      # Express server entrypoint & REST API endpoints
│   │   ├── config/
│   │   │   ├── db.js                     # Local datastore engine, cache & JSON persistence
│   │   │   └── azureSql.js               # Azure SQL connection pool & sync logic
│   │   └── services/
│   │       └── financialService.js       # Canonical financial formulas & Noventiq fiscal quarters
│   └── client/
│       ├── index.html                    # Single-Page Application (Grid, Analytics, Ingestion)
│       └── templates/                    # Reference templates for opportunity uploads
├── database/
│   ├── 001_azure_sql_schema.sql          # Authoritative Azure SQL DDL & initial seeds
│   ├── pipeline_store.json               # Local offline datastore (1,979 deals, users, targets)
│   └── seeds/                            # Database seed modules
├── tests/
│   └── unit/                             # 81 automated tests (node --test)
│       ├── analyticalDashboardEnhancements.test.js
│       ├── campaignAndTeamEnhancements.test.js
│       ├── e2eRbacEndpoints.test.js
│       ├── excelFilterDropdowns.test.js
│       ├── financialService.test.js
│       ├── fiscalQuarterMapping.test.js
│       ├── forecastTargets.test.js
│       ├── managementReportAndCreatioSync.test.js
│       ├── oppDashboardAndDrilldown.test.js
│       ├── opportunity13Statuses.test.js
│       ├── rbacAndIngestion.test.js
│       ├── remarksPersistenceAndRecovery.test.js
│       ├── scriptSyntaxGuard.test.js
│       ├── simplifiedOppTableAndInspector.test.js
│       └── targetedPipelinePurge.test.js
└── docs/
    ├── architecture/                     # Azure reference architecture diagrams & specs
    ├── guides/                           # Handover and operational checklists
    └── requirements/                     # BRD, TRD, and Traceability Matrix
```

---

## 3. Database Architecture & Setup

The application features a **Dual-Mode Datastore Engine**. You can run immediately with zero database installation, or connect to Azure SQL.

### Mode A: Local Mode (Default - Zero DB Setup Required)
When `AZURE_SQL_CONNECTIONSTRING` is not configured, the app uses its internal high-speed in-memory database:
* Backed by `database/pipeline_store.json`.
* Pre-loaded with **1,979 master pipeline deals**, **6 system personas**, and **FY27 executive targets**.
* Every inline edit, remark, status change, and upload persists to disk instantly.
* **Getting started:** Just run `npm install` and `npm start` — the database is ready instantly.

### Mode B: Azure SQL Database Setup (Staging / Production)
To connect to Azure SQL Database:
1. Create a `.env` file in the project root based on `.env.example`:
   ```bash
   cp .env.example .env
   ```
2. Set your connection string in `.env`:
   ```env
   AZURE_SQL_CONNECTIONSTRING=Server=tcp:sql-noventiq-pipeline-staging.database.windows.net,1433;Initial Catalog=sqldb-noventiq-pipeline-staging;User ID=noventiqadmin;Password=<YOUR_STRONG_PASSWORD>;Encrypt=True;TrustServerCertificate=False;Connection Timeout=60;
   PORT=8080
   ```
3. Execute the schema script on Azure SQL:
   * Open `database/001_azure_sql_schema.sql` in **Azure Data Studio**, **SSMS**, or via `sqlcmd`.
   * Run the script against `sqldb-noventiq-pipeline-staging`.
   * It creates 5 tables:
     * `Users`: User accounts, emails, roles, and assigned teams.
     * `PipelineDeals`: Active pipeline deals with 83 raw attributes preserved.
     * `OpportunityDeals`: Uploaded renewal opportunities prior to promotion.
     * `ForecastTargets`: Multi-year country and team quota targets.
     * `AuditLogs`: Audit trail of deal edits, remarks history, and sync events.
4. **Data Sync Endpoints**:
   * `POST /api/sync/sql`: Pushes local in-memory deals to Azure SQL with automatic UPSERT.
   * `POST /api/sync/sql/pull`: Pulls remote Azure SQL deals into local state.
   * `POST /api/sync/sql/recover`: Recovers remarks and audit history from SQL logs.

---

## 4. Quick Start: Local Development

### 1. Prerequisites
* **Node.js 24 LTS** installed (`node -v` $\ge$ `24.0.0`).
* **Git** installed and authenticated with GitHub.

### 2. Setup & Execution
```bash
# 1. Clone repository
git clone https://github.com/knsarwen/noventiq-pipeline-tracker.git
cd noventiq-pipeline-tracker

# 2. Install dependencies
npm install

# 3. Create .env from template (optional for local mode)
cp .env.example .env

# 4. Start local development server
npm start
```

Open your browser to: **`http://localhost:8080`**

### 3. Running Automated Tests
```bash
npm test
```
* Runs all 81 unit & integration tests in isolated sequential execution (`--test-concurrency=1`).
* **Verification standard:** All 81 tests must pass (100%) before committing or pushing.

---

## 5. GitHub Collaboration & Team Workflow (How We Work Together)

To ensure smooth collaboration between engineers without stepping on each other's work or creating Git merge conflicts:

### A. The Branching Model (Trunk-Based with Feature Branches)
* **`main` Branch:** Protected production branch. **Never commit directly to `main` when collaborating.**
* **Feature Branches:** Create short-lived branches for each feature or bug fix:
  * Features: `feat/<your-name>-<feature-description>` (e.g. `feat/john-creatio-export`)
  * Bug fixes: `fix/<your-name>-<bug-description>` (e.g. `fix/sarwen-margin-rounding`)

### B. Daily Collaboration Workflow
```mermaid
flowchart TD
    A["1. Sync main locally\ngit checkout main && git pull origin main"] --> B["2. Create feature branch\ngit checkout -b feat/my-new-feature"]
    B --> C["3. Implement changes\nEdit code in src/ or tests/"]
    C --> D["4. Run automated test suite\nnpm test (Must be 81/81 pass)"]
    D --> E["5. Commit changes atomically\ngit commit -m 'feat(...): description'"]
    E --> F["6. Sync with remote main\ngit fetch origin && git rebase origin/main"]
    F --> G["7. Push branch to GitHub\ngit push -u origin feat/my-new-feature"]
    G --> H["8. Open Pull Request (PR)\nReview diff & merge to main"]
```

#### Step 1: Always Start from Fresh `main`
```bash
git checkout main
git pull origin main
git checkout -b feat/your-feature-name
```

#### Step 2: Avoid Data File Conflicts (`database/pipeline_store.json`)
> [!IMPORTANT]
> When testing locally in the browser, `database/pipeline_store.json` may record your local edits or deal updates.
> * **Do NOT commit `database/pipeline_store.json`** during routine feature development.
> * Before committing code changes, discard local database modifications:
>   ```bash
>   git checkout database/pipeline_store.json
>   ```
> * Or tell Git to temporarily ignore local runtime changes to that file:
>   ```bash
>   git update-index --skip-worktree database/pipeline_store.json
>   ```
>   *(To re-enable tracking later: `git update-index --no-skip-worktree database/pipeline_store.json`)*.

#### Step 3: Run Tests Before Every Commit
```bash
npm test
```
If any test fails, fix the code before committing. Never push failing tests.

#### Step 4: Commit with Clear Conventional Messages
Follow the standard convention:
* `feat(analytics): add export to excel button on leaderboard`
* `fix(formula): correct margin calculation when revenue is zero`
* `test(rbac): add unit test for team leader row lock`

#### Step 5: Keep Your Branch Rebased on `main`
Before pushing, ensure you have your colleague's latest changes:
```bash
git fetch origin
git rebase origin/main
```
If conflicts occur, resolve them in code, run `npm test`, then continue `git rebase --continue`.

#### Step 6: Push & Open Pull Request
```bash
git push -u origin feat/your-feature-name
```
Open a Pull Request on GitHub. Once reviewed and tests pass, merge into `main` using **Squash and Merge**.

---

## 6. Business Logic & Core Domain Rules

When writing or modifying code, strictly adhere to these enterprise financial and domain rules:

### 1. Financial Calculation Formulas
* **Gross Profit:**
  $$\text{Gross Profit} = \text{Revenue} \times \left(\frac{\text{Margin \%}}{100}\right)$$
* **Margin Percentage:**
  $$\text{Margin \%} = \left(\frac{\text{Gross Profit}}{\text{Revenue}}\right) \times 100$$
* **Attainment & Gap:**
  $$\text{Attainment \%} = \left(\frac{\text{Actual Margin}}{\text{Quota Margin}}\right) \times 100$$
  $$\text{Gap-to-Go} = \text{Quota Margin} - \text{Actual Margin}$$
* *Rule:* Never use raw binary float calculations for persistent monetary totals in the database; enforce exact two-decimal precision.

### 2. Noventiq Fiscal Calendar Mapping
* The Noventiq fiscal year **starts on April 1st**:
  * **Q1:** April, May, June (e.g. `2026-04`, `2026-05`, `2026-06` $\rightarrow$ `Q1`)
  * **Q2:** July, August, September (e.g. `2026-07`, `2026-08`, `2026-09` $\rightarrow$ `Q2`)
  * **Q3:** October, November, December (e.g. `2026-10`, `2026-11`, `2026-12` $\rightarrow$ `Q3`)
  * **Q4:** January, February, March (e.g. `2027-01`, `2027-02`, `2027-03` $\rightarrow$ `Q4`)
* For subsequent fiscal years: months map with FY suffix (e.g. `2027-04` $\rightarrow$ `Q1'28`).
* Implemented in `src/server/services/financialService.js` $\rightarrow$ `calculateNoventiqQuarter(dateStr)`.

### 3. Probability-Weighted Pipeline Realization
The Weighted Pipeline analytics use the authoritative probability realization multipliers:
* **Committed:** $1.0\times$ ($100\%$)
* **Committed At Risk:** $0.8\times$ ($80\%$)
* **Upside:** $0.4\times$ ($40\%$)
* **Uncommitted:** $0.1\times$ ($10\%$)

### 4. Role-Based Access Control (RBAC) Matrix
The application enforces strict Row-Level Security across 6 roles:
1. **Super Admin** (`admin@noventiq.com`): Full global visibility, deal edit, remarks edit, ingestion, purge, and User Management.
2. **Co-Admin** (`coadmin@noventiq.com`): Full visibility, deal edit, remarks edit, and ingestion. User Management is blocked.
3. **GM / Management** (`gm@noventiq.com`): Global read/edit for active pipeline deals and remarks. Ingestion and User Management blocked.
4. **Team Leader** (`eddie@...`, `lily@...`, `edwin@...`): **Strict Row-Level Security**. Can only view and edit deals belonging to their assigned team (**Eddie**, **Lily**, or **Edwin**). Other teams are hidden or locked.
5. **Account Manager (AM)** (`syafiq@noventiq.com`): Can only view and edit deals specifically assigned to them.
6. **Executive Viewer** (`viewer@noventiq.com`): Strictly Read-Only (`🔒`). Cannot edit fields or add remarks.

> [!TIP]
> **Testing Roles Locally:** Use the **Persona Switcher** dropdown in the top-right corner of the application UI to switch between roles on the fly and verify RLS behavior.

---

## 7. Patch Logging & Repository Governance

In accordance with [`AGENTS.md`](../../AGENTS.md):
* Whenever you complete a significant feature, refactor, or fix, append an entry to [`PATCH_LOG.md`](../../PATCH_LOG.md).
* Use the standard patch header format:
  ```markdown
  ### [PATCH-YYYYMMDD-XXX] Title of Patch
  * **Date / Time:** YYYY-MM-DD HH:MM:SS +08:00
  * **Category:** Core Feature / Bugfix / Architecture
  * **Changed Files:** list of files
  * **Description:** Bullet points of changes
  * **Verification:** Test results (e.g. 81/81 tests passing)
  ```

---

## 8. Need Help or Escalation?
* **Project Owner & Lead:** Sarwen Kumar Naidu (`sarwen.kumar@noventiq.com`)
* **Authoritative BRD/TRD:** [`docs/requirements/pipeline_tracker_requirements.md`](../requirements/pipeline_tracker_requirements.md)
* **Architecture Decisions:** [`DECISION_LOG.md`](../../DECISION_LOG.md)
* **Status & Readiness Gates:** [`PROJECT_STATUS.md`](../../PROJECT_STATUS.md)
