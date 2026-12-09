# PROJECT STATUS DASHBOARD
## Noventiq Malaysia Pipeline Tracker App

* **Lead Architect & Engineer:** Antigravity (AI Technical Lead) & Project Owner (Kumrasen)
* **Remote Repository:** `https://github.com/knsarwen/noventiq-pipeline-tracker.git`
* **Active Git Commit:** `PATCH-20261130-073` (feat(client): implement team review feedback - line-by-line GP%, commas, YYYY-MM month filter, Q3 Nov connection, blank campaigns, multi-FY selector [PATCH-20261130-073])
* **Active Git Commit:** `PATCH-20261202-078` (feat: integrate Opportunity-ID-only Deal Rooms with data-table side-panel chat, @Mention Outlook sync & RBAC-scoped Pipeline AI Assistant [PATCH-20261202-078])
* **Active Git Commit:** `PATCH-20261203-079` (feat: implement all 17 Dec-3 feedback fixes & 4-part Pipeline Data Table UI/UX upgrade [PATCH-20261203-079])
* **Active Git Commit:** `PATCH-20261207-095` (fix(targets): align /api/system/targets, harden Tab 3 Actuals save & guarantee DB/restart persistence [PATCH-20261207-095])
* **Active Git Commit:** `PATCH-20261207-100` (feat(governance): add Commit Level Downgrade flagging across Excel/Dashboard, Deal Room alerts & SuperAdmin/CoAdmin clear [PATCH-20261207-100])
* **Active Git Commit:** `PATCH-20261207-101` (fix(rbac,dealroom,filters): enforce server ?view=all RBAC, dynamic @Mention scoping, note-to-remark sync, FY27 default & scoped column popovers [PATCH-20261207-101])
* **Active Git Commit:** `PATCH-20261208-103` (feat(cockpit): add 3-sub-page Executive Sales Cockpit with YTD/FY27 waterfall, Top N customer matrices, Specific KPI & Things To Check [PATCH-20261208-103])
* **Active Git Commit:** `PATCH-20261209-104` (fix(analytics): resolve all 8 sanity-audit calculation issues & enforce strict zero-mock/zero-fallback state [PATCH-20261209-104])
* **Active Git Commit:** `PATCH-20261209-105` (feat(targets): add FY27 All-in-One 5-sheet Excel Template download & bulk upload across all 3 Targets Hub tabs [PATCH-20261209-105])
* **Active Git Commit:** `PATCH-20261209-106` (fix(db): enforce awaited Azure SQL writes, startup retry & zero-deal target sync [PATCH-20261209-106])
* **Methodology:** Milestone-Based, Quality-Gated SDLC (Engineering Readiness over Calendar Deadlines)
* **Runtime Standard:** Node.js 24 LTS (local v24.18.0)

---

## 1. Executive Summary & Health Check

| Metric | Status | Details |
| :--- | :---: | :--- |
| **Overall Health** | 🟢 **GREEN** | All 17 Dec-3 feedback items (`BUgs reported 3.12.docx`) and the 4-part Pipeline Data Table UI/UX upgrade deployed: cross-filtering universal filters, combined expandable `Fiscal Quarter` tree, `Payment nature` & `Customer Type` filters, 3-level Excel Date Tree (`Year -> Month -> Day`), chronological date sorting, `Created Date` primary quarter anchoring & Lead Velocity Revenue+GP combined bar chart, `QUOTA + ACTUAL + FORECAST VIEW` banner with live `As of Today`, `Revenue ($)` / `GP ($)` summary table toggle, `Pending Creatio` preservation across `.xlsx` uploads, User Mgmt SQL `MERGE` persistence + `Sales Leader` + `Others` team, 50-row pagination with FAB clearance, sticky left/right columns, `⚙️ Columns` (`Core View`/`All Columns`) picker, and edit-on-hover cells. **99/99 automated tests passing (100%).** |
| **Active Gate** | **GATE 4 (IN PROGRESS)** | Staging Azure SQL Database online and actively synchronizing 1,979 deals; App Service staging live. |
| **External Dependency** | 🟢 **RESOLVED (DB)** / 🟡 **PENDING (SSO)** | Azure SQL Database online and operational with IP allowed. Entra ID App Registration for corporate SSO awaiting IT ticket completion. |

---

## 2. Readiness Gates Status Overview

| Gate | Name | Status | Evidence Reference |
| :--- | :--- | :---: | :--- |
| **GATE 1** | Foundation Verified | ✅ **PASSED** | RTM, setup guides, and project governance documents established. |
| **GATE 2** | Architecture & Database Approved | ✅ **PASSED** | ADR-001 to ADR-008, private link networking, normalized schema in `001_initial_schema.sql`. |
| **GATE 3** | Local Backend & Persistence Verified | ✅ **PASSED** | Node.js 24 server, REST API, RBAC middleware, Super Admin User Mgmt, 13 unit tests pass (0 failures). |
| **GATE 4** | Azure Dev Infrastructure Provisioned | ⏳ PENDING IT | Awaiting IT ticket resolution for Resource Group access to run Bicep. |
| **GATE 5** | SSO, RBAC & Integration Verified | ⏳ UPCOMING | Awaiting Entra ID App Registration from IT Helpdesk. |
| **GATE 6** | UAT & Security Validation Passed | ⏳ UPCOMING | Requires sales leadership testing with Eddie, Lily, Edwin. |
| **GATE 7** | Production Deployment Approved | ⏳ UPCOMING | Final release authorization gate. |

---

## 3. Implemented Capabilities & Verification Evidence

1. **Role-Based Access Control (RBAC) & Row-Level Security (RLS):**
   - **Super Admin:** Full system control, all deals, User Management console, competitor ingestion & promotions.
   - **Co-Admin:** Edits all deals across all teams, ingests competitor spreadsheets & promotes deals; User Management hidden & blocked.
   - **GM / Management:** Edits all deals across all teams; User Management and file uploads disabled.
   - **Team Leaders (Eddie, Lily, Edwin):** Scoped visibility: only see, edit, and add remarks for their team's deals. Other deals locked (`🔒`). Dashboard calculations strictly aggregate their team deals.
   - **Account Managers:** Scoped visibility: only see, edit, and add remarks for deals assigned directly to them. Dashboard calculations aggregate their assigned deals.
   - **Executive Viewer:** Read-only across all sections; all inputs and remarks locked (`🔒`).
2. **Super Admin User Management Portal:**
   - `GET /api/users`, `POST /api/users`, `PUT /api/users/:id` (HTTP 403 for non-super-admins).
   - Real-time user administration backed by JSON/relational database store.
3. **Phase 2 Competitor Ingestion & Promotion Engine:**
   - `POST /api/ingest/competitor`: Automated date roll-forward by $+1\text{ year}$, formula-based Opp Name `[FQ] - [Term] - [Division]`, Gross Profit initialized strictly to $\$0.00$.
   - `POST /api/opportunities/:id/promote`: One-click promotion moving confirmed deals directly to active Pipeline table.
4. **Dedicated Remarks System:**
   - Remarks column integrated into both Pipeline Deals and Opportunity tables.
   - Row-level access enforcement ensures Team Leads and AMs can only add remarks to deals they own.
5. **Zero Hardcoding Enforcement:**
   - All summaries, KPI totals, and deal counters derived dynamically via database queries.
