# Noventiq Malaysia Pipeline Tracker App

Enterprise commercial operations and pipeline tracking portal for Noventiq Malaysia sales leadership, team leaders, and account managers.

---

## 1. Overview & Core Features
* **Phase 1: Active Pipeline Tracking:** High-density interactive data grid managing 1,664+ pipeline deals with Excel-style multi-column filtering, inline editing, and live two-way financial sync (Revenue $\times$ Margin % = Gross Profit).
* **Phase 2: Opportunity Tracker & Ingestion:** Competitor list parser (`FY26 Competitor List.xlsx`) with automatic $+1\text{ year}$ date roll-forward, formula-based Opportunity naming, Gross Profit initialized to $\$0.00$, and one-click promotion into active Pipeline.
* **Analytical Dashboards:** Real-time quota attainment scorecards, quarterly target vs forecast charts, and team leader performance matrices for **Eddie**, **Lily**, and **Edwin**.
* **Role-Based Access Control (RBAC):** 6-tier role matrix with strict Row-Level Security (RLS) data scoping.
* **Super Admin User Management:** Built-in portal for managing users and roles directly in the application database.

---

## 2. Role Permissions Matrix

| Role | Dashboard & Table Visibility | Deal Fields Edit | Remarks Field Edit | Competitor Ingestion & Promotion | User Management |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Super Admin** | All Teams (Global) | ✅ All Deals | ✅ All Deals | ✅ Allowed | ✅ **Full Control** |
| **Co-Admin** | All Teams (Global) | ✅ All Deals | ✅ All Deals | ✅ Allowed | ❌ **Hidden & Blocked** |
| **GM / Management** | All Teams (Global) | ✅ All Deals | ✅ All Deals | ❌ Blocked | ❌ **Hidden & Blocked** |
| **Team Leaders** *(Eddie, Lily, Edwin)* | **Own Team Deals Only** | ✅ **Own Team Only** | ✅ **Own Team Only** | ❌ Blocked | ❌ **Hidden & Blocked** |
| **Account Manager** *(AM)* | **Assigned Deals Only** | ✅ **Assigned Only** | ✅ **Assigned Only** | ❌ Blocked | ❌ **Hidden & Blocked** |
| **Executive Viewer** | All Teams (Read-Only) | ❌ Locked (`🔒`) | ❌ Locked (`🔒`) | ❌ Blocked | ❌ **Hidden & Blocked** |

---

## 3. Quick Start & Local Development

### Prerequisites
* **Node.js 24 LTS** (tested on Node v24.18.0)
* **npm**

### Installation & Run
```bash
# Clone the repository
git clone https://github.com/knsarwen/noventiq-pipeline-tracker.git
cd noventiq-pipeline-tracker

# Install dependencies
npm install

# Start the application server
npm start
```

Open your browser to: **`http://localhost:8080`**

### Running Automated Tests
```bash
npm test
```
81 automated unit and regression tests verify financial calculations, role permissions, fiscal quarters, analytical dashboard metrics, and Phase 2 competitor ingestion rules.

---

## 4. Governance & Architecture Documents
* 📘 **[`docs/guides/ENGINEER_HANDOVER_GUIDE.md`](./docs/guides/ENGINEER_HANDOVER_GUIDE.md)**: **Complete Engineer Handover, Database Setup & GitHub Collaboration Guide.**
* [`PROJECT_STATUS.md`](./PROJECT_STATUS.md): Current engineering health check and readiness gates.
* [`CHANGELOG.md`](./CHANGELOG.md): Historical record of application releases.
* [`PATCH_LOG.md`](./PATCH_LOG.md): Granular technical log of all applied patches.
* [`DECISION_LOG.md`](./DECISION_LOG.md): Architecture Decision Records (ADR-001 through ADR-008).
* [`AGENTS.md`](./AGENTS.md): Operational instructions and engineering protocols.
* [`docs/requirements/traceability-matrix.md`](./docs/requirements/traceability-matrix.md): End-to-end requirements traceability matrix.
* [`docs/requirements/pipeline_tracker_requirements.md`](./docs/requirements/pipeline_tracker_requirements.md): Business & technical requirements specification.
* [`docs/guides/HUMAN_SETUP_GUIDE.md`](./docs/guides/HUMAN_SETUP_GUIDE.md): Step-by-step setup guide for Azure resources and GitHub CI/CD.
