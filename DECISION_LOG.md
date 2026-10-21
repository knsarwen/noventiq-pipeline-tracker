# ARCHITECTURE DECISION LOG (ADR)
## Noventiq Malaysia Pipeline Tracker App

---

### ADR-001: Azure Hosting Strategy — Azure App Service (Linux) vs Azure Static Web Apps (SWA)
* **Date:** 2026-10-20
* **Status:** **APPROVED (Candidate: Azure App Service Linux - Node.js)**
* **Context:**
  The portal requires hosting the interactive frontend, processing Excel uploads up to several megabytes, connecting securely to Azure SQL Database, and enforcing corporate Microsoft Entra ID SSO.
* **Decision:**
  **Select Option A: Azure App Service (Linux, B1 Tier for Dev, Standard S1 for Prod).**
  It provides dedicated memory and CPU for handling Excel ingestion and continuous Azure SQL connection pooling, reducing operational complexity for the project team.

---

### ADR-002: Relational Persistence Engine — Azure SQL Serverless vs Cosmos DB
* **Date:** 2026-10-20
* **Status:** **APPROVED (Azure SQL Database - General Purpose Serverless)**
* **Decision:**
  **Select Azure SQL Database (General Purpose Serverless).**
  - Uses `DECIMAL(18,2)` precision for monetary values to prevent floating-point rounding errors.
  - Auto-pause feature minimizes cloud costs outside working hours.
  - ACID guarantees ensure atomic deal promotions from Opportunity Tracker to Pipeline Tracker without duplicates.

---

### ADR-003: Authentication & Identity — Microsoft Entra ID Single-Tenant SSO
* **Date:** 2026-10-20
* **Status:** **APPROVED**
* **Decision:**
  Register a single-tenant App Registration in the Noventiq corporate directory. Restrict user assignment to commercial staff and use OpenID Connect (OIDC) JWT verification. Graph API permissions are strictly minimized to `User.Read` (delegated).

---

### ADR-004: Frontend Architecture & Prototype Preservation
* **Date:** 2026-10-20
* **Status:** **APPROVED**
* **Decision:**
  **Preserve the lightweight, ultra-responsive Vanilla JS/CSS architecture.**
  Do not inject heavy frontend frameworks (such as Next.js or React) which would introduce unnecessary build complexity, dependency churn, and slower initial page load. The prototype will be served directly by the Node.js backend.

---

### ADR-005: Azure SQL Enterprise Security & Private Networking
* **Date:** 2026-10-20
* **Status:** **APPROVED (Replaces Broad Firewall Rule)**
* **Context:**
  The preliminary Bicep template contained a broad firewall rule `AllowAllWindowsAzureIps` (`0.0.0.0` to `0.0.0.0`). This allows any customer traffic across all Azure datacenters to hit the public endpoint of the SQL Server. This violates Noventiq enterprise DevSecOps standards.
* **Decision:**
  1. **Disable Public Access:** Set `publicNetworkAccess: 'Disabled'` on Azure SQL Server in production.
  2. **App Service Regional VNet Integration:** Deploy a Virtual Network (`vnet-noventiq-pipetrack-prod`) with a dedicated subnet (`snet-appservice`) delegated to `Microsoft.Web/serverfarms`.
  3. **Private Endpoint:** Connect Azure SQL Server exclusively to `snet-privateendpoints` via an Azure Private Endpoint.
  4. **Private DNS Zone:** Deploy `privatelink.database.windows.net` linked to the VNet so the App Service resolves SQL over private IP address (`10.0.2.x`).
  5. **Managed Identity Authentication:** Use System-Assigned Managed Identity for SQL database authentication, eliminating SQL admin usernames/passwords in connection strings.
  6. **Development Connectivity:** For local developer debugging during Sprint build, developers connect via approved corporate VPN or explicitly whitelisted individual client IP rules, or test against local SQL containers.

---

### ADR-006: Node.js 24 LTS Runtime Standard
* **Date:** 2026-10-20
* **Status:** **APPROVED**
* **Context:**
  The project environment on the host developer workstation is running **Node.js v24.18.0**. Proposing Node.js 20 introduces unnecessary runtime drift between local developer workstations, GitHub CI runners, and Azure App Service Linux containers.
* **Decision:**
  Standardize on **Node.js 24 LTS** across:
  - `package.json` engines (`"node": ">=24.0.0"`)
  - GitHub Actions CI/CD workflows (`node-version: '24.x'`)
  - Azure App Service configuration (`linuxFxVersion: 'NODE|24-lts'`)
  - Local development setup documentation

---

### ADR-007: Milestone-Based Quality-Gated SDLC
* **Date:** 2026-10-20
* **Status:** **APPROVED**
* **Context:**
  The initial project documentation targeted a calendar date (October 30, 2026). Artificial date-driven delivery risks compromising testing, security reviews, and corporate governance.
* **Decision:**
  Adopt a **milestone-based, quality-driven software development lifecycle** governed by 7 sequential readiness gates (Gates 1 through 7). No gate may be advanced until all acceptance and verification criteria are satisfied with concrete evidence.
