# PROJECT STATUS DASHBOARD
## Noventiq Malaysia Pipeline Tracker App

* **Lead Architect & Engineer:** Antigravity (AI Technical Lead) & Project Owner (Kumrasen)
* **Remote Repository:** `https://github.com/knsarwen/noventiq-pipeline-tracker.git`
* **Active Git Commit:** `PATCH-20261130-073` (feat(client): implement team review feedback - line-by-line GP%, commas, YYYY-MM month filter, Q3 Nov connection, blank campaigns, multi-FY selector [PATCH-20261130-073])
* **Active Git Commit:** `PATCH-20261201-076` (fix: persist authoritative upload Refresh Time in Azure SQL AuditLogs, remove live-time fallback & move Payment nature column into visible viewport [PATCH-20261201-076])
* **Methodology:** Milestone-Based, Quality-Gated SDLC (Engineering Readiness over Calendar Deadlines)
* **Runtime Standard:** Node.js 24 LTS (local v24.18.0)

---

## 1. Executive Summary & Health Check

| Metric | Status | Details |
| :--- | :---: | :--- |
| **Overall Health** | 🟢 **GREEN** | Full platform revamp deployed with team review feedback incorporated. 5-Tier Analytical Dashboard operational with dual-row Executive KPI cards, today-anchored Micro-Level Activity & Velocity Storyteller, 3 Category Distribution Donuts, Top Accounts Table, 12-Month Forecast vs Quota Combo Chart with dynamic monthly curves, zeroed mock actuals ($0.00 default), 100% reliable indexed click drilldowns, directly editable drilldown modal table, line-by-line GP% with live reactive updates, number formatting with commas, YYYY-MM month filter grouping, Q3 November connection fix, blank campaign handling, and Multi-Fiscal Year Selector (`FY27`, `FY28`, `Previous FY`). 84/84 automated tests passing (100%). |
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
