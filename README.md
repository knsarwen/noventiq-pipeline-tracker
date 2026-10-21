# Noventiq Malaysia Pipeline Tracker App

[![Quality Gate](https://github.com/knsarwen/noventiq-pipeline-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/knsarwen/noventiq-pipeline-tracker/actions/workflows/ci.yml)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D24.0.0-brightgreen.svg)](https://nodejs.org/)
[![License: Proprietary](https://img.shields.io/badge/License-Proprietary%20Noventiq-blue.svg)](#)

Enterprise commercial revenue management and pipeline tracking portal for **Noventiq Malaysia Commercial Operations**.

---

## 1. Overview
The **Pipeline Tracker App** replaces manual, fragmented sales spreadsheets with a unified, real-time commercial portal.

* **Pipeline Tracker:** Tracks 1,664+ active enterprise deals, quarterly gross profit targets, attainment progress across sales team leaders (**Eddie**, **Lily**, **Edwin**), and gap coverage.
* **Opportunity Tracker:** Captures prospective leads and renewal schedules (`FY26 Competitor List.xlsx`), featuring automated opportunity naming, shipment date roll-forward, and one-click promotion into active pipeline stages.
* **Universal High-Level Filters:** Multi-criteria real-time filtering across Account Managers, Solution Sales specialists, Quarters, Teams, Commit Levels, and Solution Families.

---

## 2. Architecture & Tech Stack
* **Frontend:** Standalone HTML5 / Vanilla CSS Design System / Chart.js / Lucide Icons / SheetJS.
* **Backend:** Node.js 24 LTS / Express.js REST API.
* **Persistence:** Azure SQL Database (Serverless General Purpose) with ACID transaction guarantees.
* **Identity:** Microsoft Entra ID (Single-Tenant Noventiq Corporate SSO).
* **Private Networking:** Azure App Service VNet Integration with dedicated Private Endpoints (zero public SQL exposure).
* **Cloud & CI/CD:** Azure App Service Linux, Azure Blob Storage, Azure Bicep IaC, and GitHub Actions.

---

## 3. Project Structure
```
noventiq-pipeline-tracker/
├── .github/workflows/          # Automated CI/CD pipelines (Dev & Prod)
├── database/
│   ├── migrations/             # SQL schema migrations (001_initial_schema.sql)
│   └── seeds/                  # Seed datasets
├── docs/
│   ├── architecture/           # Azure reference architecture & networking
│   ├── development/            # Backlog, milestones, known issues
│   ├── guides/                 # Human setup guides & action checklists
│   └── requirements/           # Traceability matrix & BRD/TRD specifications
├── infra/                      # Azure Bicep Infrastructure as Code templates
├── src/
│   ├── client/                 # Standalone web portal frontend & assets
│   └── server/                 # Node.js 24 Express REST API & services
├── tests/                      # Automated unit tests for financial calculations
├── AGENTS.md                   # Operational protocols & DevSecOps standards
├── CHANGELOG.md                # Release versioning
├── DECISION_LOG.md             # Architecture Decision Records (ADR-001 to 007)
├── PATCH_LOG.md                # Detailed audit history of patches
├── PROJECT_STATUS.md           # Live readiness gates & project health
└── package.json                # Node.js 24 dependencies & scripts
```

---

## 4. Getting Started Locally

### Prerequisites
* **Node.js:** `>= 24.0.0` (tested on v24.18.0)
* **npm:** `>= 10.0.0`

### Installation & Run
```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Open browser at http://localhost:3000
```

### Running Automated Tests
```bash
npm test
```

---

## 5. Security & Data Governance
* **Zero Hardcoded Secrets:** Application uses Azure Managed Identities for database access and GitHub OIDC Federated Credentials for CI/CD.
* **Financial Calculations:** All monetary figures enforce `DECIMAL(18,2)` precision with server-side mathematical validation.
* **Corporate SSO:** Access restricted strictly to `Noventiq Holdings PLC` Entra ID accounts.
