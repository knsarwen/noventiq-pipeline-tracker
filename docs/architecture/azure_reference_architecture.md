# AZURE REFERENCE ARCHITECTURE & TECHNICAL SPECIFICATION
## Noventiq Malaysia Pipeline Tracker App

---

## 1. Enterprise Logical Architecture & Private Networking

```
+-----------------------------------------------------------------------------------------+
|                                    USER ACCESS LAYER                                    |
|   Noventiq Malaysia Sales User / AM / Team Leader (Eddie, Lily, Edwin) / Admin          |
|   Browser: Edge / Chrome (HTTPS TLS 1.3)                                                |
+-----------------------------------------------------------------------------------------+
                                           |
                                   [1. OIDC SSO Authentication]
                                           v
+-----------------------------------------------------------------------------------------+
|                              MICROSOFT ENTRA ID (TENANT)                                |
|   - Single-Tenant App Registration: "Pipeline Tracker App"                              |
|   - Token Issuance (ID Token + Access Token with App Roles: TeamLead, AM, Admin)       |
+-----------------------------------------------------------------------------------------+
                                           |
                                [2. Authenticated HTTPS Request]
                                           v
+-----------------------------------------------------------------------------------------+
|                   AZURE APP SERVICE (LINUX - NODE.JS 24 LTS)                            |
|   Resource: app-noventiq-pipetrack-prod (B1 Dev / S1 Prod)                              |
|   - Serves refined standalone index.html, CSS tokens, Chart.js, Lucide, SheetJS         |
|   - REST API: /api/pipeline, /api/opportunity, /api/ingest, /api/auth                   |
|   - System-Assigned Managed Identity                                                    |
|   - Regional VNet Integration enabled on subnet 'snet-appservice'                       |
+-----------------------------------------------------------------------------------------+
                                           |
                     [Private Virtual Network: 10.0.0.0/16]
                                           |
       +-----------------------------------+-----------------------------------+
       |                                                                       |
       v                                                                       v
+------------------------------------------+  +--------------------------------------------+
|   SUBNET: snet-appservice (10.0.1.0/24)  |  |  SUBNET: snet-privateendpoints (10.0.2.0/24) |
|   Delegated to: Microsoft.Web/serverfarms |  |  - Private Endpoint for Azure SQL (10.0.2.4)|
|   Outbound routing for web app traffic   |  |  - Private Endpoint for Blob Storage (10.0.2.5)
+------------------------------------------+  +--------------------------------------------+
                                                               |
                                            [Private Link & Private DNS Zone]
                                            privatelink.database.windows.net
                                                               v
                                              +-----------------------------------------+
                                              |         AZURE SQL DATABASE              |
                                              |   Server: sql-noventiq-pipetrack-prod   |
                                              |   Database: sqldb-pipetrack-prod        |
                                              |   Tier: General Purpose Serverless      |
                                              |   - Public Network Access: DISABLED     |
                                              |   - Entra ID Managed Identity Auth      |
                                              |   - Decimal(18,2) monetary precision    |
                                              |   - ACID deal promotion transactions    |
                                              +-----------------------------------------+
```

---

## 2. Network Security Evaluation & Corporate Firewall Policy

### A. Vulnerability of Broad "Allow Azure Services" (`0.0.0.0`) Rule
* The default Azure SQL rule `AllowAllWindowsAzureIps` opens port 1433 to any Azure subscription worldwide.
* **Remediation:** Removed completely. Public network access is disabled (`publicNetworkAccess: 'Disabled'`).

### B. Enterprise Private Link Specification
1. **Virtual Network (`vnet-noventiq-pipetrack-prod`):** Address space `10.0.0.0/16` in Southeast Asia.
2. **Subnet 1 (`snet-appservice`):** `10.0.1.0/24`, delegated exclusively to `Microsoft.Web/serverfarms`.
3. **Subnet 2 (`snet-privateendpoints`):** `10.0.2.0/24`, network security policies enabled.
4. **Private Endpoint (`pe-sql-pipetrack-prod`):** Connects to subresource `sqlServer` with target IP `10.0.2.4`.
5. **Private DNS Zone (`privatelink.database.windows.net`):** Linked to the VNet to resolve the logical SQL server's FQDN to `10.0.2.4`.

### C. Managed Identity Authentication (Zero Stored Credentials)
* App Service uses its Azure-assigned identity (`Principal ID`) to request an Azure AD token for `https://database.windows.net/`.
* Connection string does **not** contain SQL passwords:
  `Server=tcp:sql-noventiq-pipetrack-prod.database.windows.net,1433;Database=sqldb-pipetrack-prod;Authentication=Active Directory Managed Identity;Encrypt=True;`

---

## 3. Database Schema & Relational Design

### Core Entity Relationships:
* **`Teams`**: Constrained strictly to `'Eddie'`, `'Lily'`, `'Edwin'`.
* **`Users`**: Mapped to Entra ID emails, assigned roles (`'Viewer'`, `'AccountManager'`, `'TeamLeader'`, `'Admin'`).
* **`PipelineDeals`**: 1,664+ records, `Revenue` (`DECIMAL(18,2)`), `GrossProfit` (`DECIMAL(18,2)`), `MarginPct` (`DECIMAL(5,2)`).
* **`Opportunities`**: Prospective records, stage machine (`'Open'`, `'Committed at Risk'`, `'Committed'`, `'Confirmed'`).
* **`QuarterlyTargets`**: FY27 targets by team leader and quarter.
* **`AuditLogs`**: Immutable append-only log capturing entity changes with JSON snapshots.

---

## 4. Cost Breakdown & Regional Pricing Assumptions

* **Region:** Southeast Asia (Singapore)
* **Currency:** USD (and estimated MYR at 1 USD = 4.40 MYR)

| Service | Development Tier | Monthly Dev Cost (USD / MYR) | Production Tier | Monthly Prod Cost (USD / MYR) |
| :--- | :--- | :--- | :--- | :--- |
| **Azure App Service (Linux)** | B1 Basic (1 Core, 1.75 GB RAM) | $13.14 / ~RM 58 | S1 Standard (1 Core, 1.75 GB RAM) | $73.00 / ~RM 321 |
| **Azure SQL Database** | GP Serverless (0.5 - 1 vCore, 60m pause) | ~$15.00 - $25.00 / ~RM 66 - 110 | GP Serverless (1 - 2 vCore, 120m pause) | ~$60.00 - $90.00 / ~RM 264 - 396 |
| **Azure Blob Storage** | Standard LRS (Hot tier, 5 GB) | $0.20 / ~RM 1 | Standard LRS (Hot tier, 25 GB) | $1.00 / ~RM 4 |
| **Private Endpoint & DNS** | 1 Private Endpoint + DNS Zone | $7.80 / ~RM 34 | 2 Private Endpoints (SQL + Storage) | $15.60 / ~RM 69 |
| **Azure Key Vault** | Standard (low operations) | $0.10 / ~RM 1 | Standard | $0.50 / ~RM 2 |
| **Application Insights** | 5 GB/mo free grant | $0.00 / ~RM 0 | Pay-as-you-go (~10 GB/mo) | ~$12.00 / ~RM 53 |
| **TOTAL ESTIMATED MONTHLY** | — | **~$36.00 – $46.00 / ~RM 160 – 204** | — | **~$162.00 – $192.00 / ~RM 712 – 845** |
