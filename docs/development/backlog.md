# IMPLEMENTATION BACKLOG
## Noventiq Malaysia Pipeline Tracker App

---

### Epic 1: Architecture & Foundation (Milestone M0 - M1)
- [x] **BL-001**: Audit baseline prototype `index.html` and extract BRD requirements into RTM.
- [x] **BL-002**: Preserve prototype in Git and archive baseline copies.
- [x] **BL-003**: Formulate Architecture Decision Records (ADR-001 through ADR-004).
- [x] **BL-004**: Define normalized Azure SQL schema with precision monetary types.
- [x] **BL-005**: Author Bicep Infrastructure as Code templates for Dev and Prod.

### Epic 2: CI/CD & Environment Setup (Milestone M2)
- [ ] **BL-006**: Configure GitHub Actions workflow for automated testing and Azure deployment.
- [ ] **BL-007**: Configure GitHub OIDC Federated Credentials for Azure Resource Group.
- [ ] **BL-008**: Set up local development environment with Node.js backend.

### Epic 3: Pipeline Tracker Backend & Persistence (Milestone M3)
- [ ] **BL-009**: Implement Node.js/Express REST API endpoints for Pipeline deals.
- [ ] **BL-010**: Integrate Azure SQL connection pool with retry policies for serverless cold starts.
- [ ] **BL-011**: Implement two-way financial recalculation validator on backend.
- [ ] **BL-012**: Connect client-side editable table to live persistence API with optimistic locking.

### Epic 4: Opportunity Tracker & Ingestion Engine (Milestone M4)
- [ ] **BL-013**: Implement Opportunity REST API endpoints.
- [ ] **BL-014**: Build server-side `FY26 Competitor List.xlsx` parser with formula-based Opportunity naming.
- [ ] **BL-015**: Implement atomic promotion database transaction moving confirmed deals to Pipeline.
- [ ] **BL-016**: Implement raw spreadsheet archival to Azure Blob Storage.

### Epic 5: Microsoft Entra ID SSO & Governance (Milestone M5)
- [ ] **BL-017**: Implement MSAL / Passport-Azure-AD middleware for Single-Tenant corporate login.
- [ ] **BL-018**: Implement Role-Based Access Control (Admin, TeamLead, AM, Viewer).
- [ ] **BL-019**: Implement full audit logging for edits, promotions, and uploads.

### Epic 6: Testing, UAT & Release (Milestone M6 - M7)
- [ ] **BL-020**: Execute financial calculation stress tests and zero-division edge cases.
- [ ] **BL-021**: Conduct 1,664+ row table rendering and filter performance benchmarks.
- [ ] **BL-022**: User Acceptance Testing (UAT) with Malaysia sales leads.
- [ ] **BL-023**: Production deployment approval gate and live cutover.
