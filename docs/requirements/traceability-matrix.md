# REQUIREMENTS TRACEABILITY MATRIX (RTM)
## Noventiq Malaysia Pipeline Tracker App

* **Baseline Document:** `pipeline_tracker_requirements.md` (BRD v1.0)
* **Status Legend:**
  - 🟡 **PROTOTYPE_SIMULATED:** Functional in browser prototype using client-side JavaScript / in-memory arrays. Not persisted to database.
  - ⏳ **BACKEND_PENDING:** Backend API endpoint / controller required.
  - ⏳ **DATABASE_PENDING:** Azure SQL schema table / migration required.
  - ⏳ **PENDING_IT:** External dependency on Noventiq IT Helpdesk (Entra ID / Azure RBAC).
  - 🟢 **PRODUCTION_VERIFIED:** Implemented, persisted in database, integration tested, and deployed to Azure.

| Req ID | BRD Section | Description & Business Rule | Technical Module | Database / API Dependency | Test Case ID | Actual Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **PLT-FR-001** | Sec 4.1 | High-level universal filter bar across both modules | UI Filter Engine | `GET /api/filters/metadata` | TC-FLT-001 | 🟡 PROTOTYPE_SIMULATED |
| **PLT-FR-002** | Sec 4.1 | Dynamic AM Owner multi-select checklist | UI Filter Engine | `Users` / `PipelineDeals.AM` | TC-FLT-002 | 🟡 PROTOTYPE_SIMULATED |
| **PLT-FR-003** | Sec 4.1 | Dynamic SS multi-select checklist | UI Filter Engine | `PipelineDeals.SS` | TC-FLT-003 | 🟡 PROTOTYPE_SIMULATED |
| **PLT-FR-004** | Sec 4.1 | Quarter filter (Q1, Q2, Q3, Q4) | UI Filter Engine | `PipelineDeals.Quarter` | TC-FLT-004 | 🟡 PROTOTYPE_SIMULATED |
| **PLT-FR-005** | Sec 4.1 | Team Leader filter strictly: Eddie, Lily, Edwin | UI Filter Engine | `Teams` / `PipelineDeals.Team` | TC-FLT-005 | 🟡 PROTOTYPE_SIMULATED |
| **PLT-FR-006** | Sec 4.1 | Commit Level filter (Committed, At Risk, Upside, Uncommitted) | UI Filter Engine | `PipelineDeals.Stage` | TC-FLT-006 | 🟡 PROTOTYPE_SIMULATED |
| **PLT-FR-007** | Sec 4.1 | Solution Family filter (5 standard families) | UI Filter Engine | `SolutionFamilies` | TC-FLT-007 | 🟡 PROTOTYPE_SIMULATED |
| **PLT-FR-008** | Sec 4.1 | Omni-search bar matching ID, Customer, AM, SS | UI Search Engine | Client index / SQL FullText | TC-FLT-008 | 🟡 PROTOTYPE_SIMULATED |
| **PLT-FR-009** | Sec 4.2.A | Pipeline Analytical Dashboard with target attainment | Pipeline Analytics | `GET /api/pipeline/summary` | TC-PIP-001 | 🟡 PROTOTYPE_SIMULATED |
| **PLT-FR-010** | Sec 4.2.A | Team Leader quota breakdown table (Eddie, Lily, Edwin) | Pipeline Analytics | `QuarterlyTargets` table | TC-PIP-002 | 🟡 PROTOTYPE_SIMULATED |
| **PLT-FR-011** | Sec 4.2.B | 1,664+ deal table with Excel-style column filters & sort | Pipeline Grid | `GET /api/pipeline/deals` | TC-PIP-003 | 🟡 PROTOTYPE_SIMULATED |
| **PLT-FR-012** | Sec 4.2.B | Inline editable fields for all sections in Pipeline table | Pipeline Grid | `PUT /api/pipeline/deals/:id` | TC-PIP-004 | ⏳ BACKEND_PENDING |
| **PLT-FR-013** | Sec 4.2.B | Two-way mathematical sync: Revenue $\times$ Margin $\rightarrow$ Profit | Financial Engine | Backend validator | TC-FIN-001 | 🟡 PROTOTYPE_SIMULATED |
| **PLT-FR-014** | Sec 4.2.B | Filtered CSV export honoring active criteria | Export Engine | Client CSV stream | TC-EXP-001 | 🟡 PROTOTYPE_SIMULATED |
| **PLT-FR-015** | Sec 4.2.C | Gap & Opportunity Planner simulation multiplier | Planning Simulator | `QuarterlyTargets` calculation | TC-PLN-001 | 🟡 PROTOTYPE_SIMULATED |
| **PLT-FR-016** | Sec 4.3.A | Opportunity Tracker Analytical Dashboard | Opportunity Analytics | `GET /api/opportunities/summary` | TC-OPP-001 | 🟡 PROTOTYPE_SIMULATED |
| **PLT-FR-017** | Sec 4.3.B | Opportunity Data Table with inline edits across all sections | Opportunity Grid | `PUT /api/opportunities/:id` | TC-OPP-002 | ⏳ BACKEND_PENDING |
| **PLT-FR-018** | Sec 4.3.B | One-click promotion to Pipeline on "Confirmed" | Deal State Machine | `POST /api/opportunities/:id/promote` | TC-OPP-003 | ⏳ BACKEND_PENDING |
| **PLT-FR-019** | Sec 4.3.C | Ingestion engine for `FY26 Competitor List.xlsx` | Ingestion Engine | `POST /api/ingest/competitor-list` | TC-ING-001 | ⏳ BACKEND_PENDING |
| **PLT-FR-020** | Sec 4.3.C | Opp Name formula: `[FQ] - [AT/AB/MB] - [RevDivision]` | Ingestion Engine | Ingestion parser | TC-ING-002 | 🟡 PROTOTYPE_SIMULATED |
| **PLT-FR-021** | Sec 4.3.C | Shipment Date roll-forward by $+1$ year from EndDate | Ingestion Engine | Date math service | TC-ING-003 | 🟡 PROTOTYPE_SIMULATED |
| **PLT-FR-022** | Sec 4.3.C | Gross Profit initialized to $0 for competitor leads | Ingestion Engine | Ingestion transformer | TC-ING-004 | 🟡 PROTOTYPE_SIMULATED |
| **PLT-SEC-001**| Sec 5.1 | Microsoft Entra ID Single-Tenant SSO login | Identity Provider | MSAL / Entra ID App Reg | TC-SEC-001 | ⏳ PENDING_IT |
| **PLT-SEC-002**| Sec 5.2 | Role-Based Access Control (Viewer, AM, Team Lead, Admin) | Authorization Engine | JWT Claims + App Roles | TC-SEC-002 | ⏳ BACKEND_PENDING |
| **PLT-SEC-003**| Sec 5.2 | Audit logging of all deal modifications | Audit Subsystem | `AuditLogs` table | TC-SEC-003 | ⏳ DATABASE_PENDING |
| **PLT-NFR-001**| Sec 3.1 | Standalone portal decoupled from MS Teams chrome | Layout Engine | N/A | TC-UX-001 | 🟢 PROTOTYPE_VERIFIED |
| **PLT-NFR-002**| Sec 3.1 | Clean top navigation with no "Phase" wording | Navigation Engine | N/A | TC-UX-002 | 🟢 PROTOTYPE_VERIFIED |
| **PLT-NFR-003**| Sec 4.2 | Sub-1.5 second initial rendering for 1,664+ deal records | Performance Engine | Pagination & Virtualization | TC-PERF-001 | 🟢 PROTOTYPE_VERIFIED |
| **PLT-OPS-001**| Sec 6.1 | Azure App Service (Linux) + Azure SQL Serverless hosting | Cloud Infrastructure | Azure Bicep Template | TC-OPS-001 | 🟡 TEMPLATE_PREPARED |
| **PLT-OPS-002**| Sec 6.2 | GitHub Actions automated CI/CD deployment with OIDC | DevOps Pipeline | GitHub Workflow YAML | TC-OPS-002 | 🟡 TEMPLATE_PREPARED |
