# PROJECT STATUS DASHBOARD
## Noventiq Malaysia Pipeline Tracker App

* **Lead Architect & Engineer:** Antigravity (AI Technical Lead) & Project Owner (Kumrasen)
* **Remote Repository:** `https://github.com/knsarwen/noventiq-pipeline-tracker.git`
* **Active Git Commit:** `e6a2b89` (RBAC, Super Admin User Management, Competitor Ingestion)
* **Methodology:** Milestone-Based, Quality-Gated SDLC (Engineering Readiness over Calendar Deadlines)
* **Runtime Standard:** Node.js 24 LTS (local v24.18.0)

---

## 1. Executive Summary & Health Check

| Metric | Status | Details |
| :--- | :---: | :--- |
| **Overall Health** | 🟢 **GREEN** | Phase 1 & Phase 2 completed; Database RBAC & Super Admin User Mgmt active; 13/13 tests passing. |
| **Active Gate** | **GATE 3 (PASSED)** $\rightarrow$ **GATE 4** | Local backend, RBAC, and Phase 2 ingestion fully operational; ready for Azure infra deployment. |
| **External Dependency** | 🟡 **PENDING IT** | Entra ID App Registration & Resource Group access ticket submitted to Helpdesk. |

---

## 2. Readiness Gates Status Overview

| Gate | Name | Status | Evidence Reference |
| :--- | :--- | :---: | :--- |
| **GATE 1** | Foundation Verified | ✅ **PASSED** | RTM, setup guides, and project governance documents established. |
| **GATE 2** | Architecture & Database Approved | ✅ **PASSED** | ADR-001 to ADR-007, private link networking, normalized schema in `001_initial_schema.sql`. |
| **GATE 3** | Local Backend & Persistence Verified | ✅ **PASSED** | Node.js 24 server, REST API, RBAC middleware, Super Admin User Mgmt, 9 unit tests pass. |
| **GATE 4** | Azure Dev Infrastructure Provisioned | ⏳ PENDING IT | Awaiting IT ticket resolution for Resource Group access to run Bicep. |
| **GATE 5** | SSO, RBAC & Integration Verified | ⏳ UPCOMING | Awaiting Entra ID App Registration from IT Helpdesk. |
| **GATE 6** | UAT & Security Validation Passed | ⏳ UPCOMING | Requires sales leadership testing with Eddie, Lily, Edwin. |
| **GATE 7** | Production Deployment Approved | ⏳ UPCOMING | Final release authorization gate. |

---

## 3. Implemented Capabilities & Verification Evidence

1. **Role-Based Access Control (RBAC):**
   - `Admin` (Super Admin): Full deal access + exclusive User Management portal + Excel uploads.
   - `TeamLeader` (Eddie, Lily, Edwin): View all deals, but can only edit deals in their assigned team.
   - `AccountManager`: Can only edit deals assigned to their name.
   - `Viewer`: Read-only access across all tables; all inputs locked with `🔒`.
2. **Super Admin User Management (DB-Driven):**
   - `GET /api/users`, `POST /api/users`, `PUT /api/users/:id` (HTTP 403 for non-admins).
   - Dynamic user provisioning directly into the database.
3. **Phase 2 Competitor List Ingestion Engine:**
   - `POST /api/ingest/competitor`
   - Opp Name formula: `[FQ] - [Term] - [Division]`
   - Shipment Date: $+1\text{ year}$ roll-forward from EndDate
   - Gross Profit: initialized strictly to `$0.00`, Margin: `0.0%`
4. **Zero Hardcoding Enforcement:**
   - All counters, totals, and dropdowns derived dynamically from active database queries.
