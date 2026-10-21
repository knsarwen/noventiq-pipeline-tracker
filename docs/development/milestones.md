# QUALITY-GATED SOFTWARE DEVELOPMENT LIFECYCLE
## Noventiq Malaysia Pipeline Tracker App

This project follows a **milestone-based, quality-driven SDLC**. No gate advances until all acceptance and verification criteria are satisfied with tangible test evidence.

---

## The 7 Engineering Readiness Gates

| Gate ID | Gate Name | Core Objectives | Acceptance & Verification Criteria | Current Status |
| :--- | :--- | :--- | :--- | :---: |
| **GATE 1** | **Foundation Verified** | Baseline prototype safeguarded; BRD requirements extracted; Git repository initialized. | - Git baseline commit exists and is clean.<br>- RTM maps 100% of requirements.<br>- Prototype backup archived. | ✅ **PASSED** |
| **GATE 2** | **Architecture & Database Approved** | Azure reference architecture, SQL schema, DevSecOps standards, and private networking ratified. | - ADR-001 to ADR-007 approved.<br>- SQL schema with `DECIMAL(18,2)` types defined.<br>- Private networking & least-privilege evaluated. | ✅ **PASSED** |
| **GATE 3** | **Local Backend & Persistence Verified** | Node.js 24 backend API, local SQL database migrations, deal persistence, and financial calculation validator running locally. | - Server runs on Node 24.<br>- Deals persist across hard browser refreshes.<br>- Promotion executes within ACID transaction.<br>- Unit tests pass with 0 errors. | 🔄 **READY TO START** |
| **GATE 4** | **Azure Dev Infrastructure Provisioned** | Resource Group, VNet, App Service, and Azure SQL Serverless provisioned in Azure via Bicep. | - IT grants Contributor role.<br>- `main.bicep` deploys with 0 errors.<br>- App Service Managed Identity granted SQL access. | ⏳ PENDING IT |
| **GATE 5** | **SSO, RBAC & Integration Verified** | Microsoft Entra ID Single-Tenant SSO login and role-based permissions verified end-to-end. | - Corporate email login functional.<br>- Roles (Admin, TeamLead, AM) enforced on API.<br>- Audit logs record user actions. | ⏳ UPCOMING |
| **GATE 6** | **UAT & Security Validation Passed** | User Acceptance Testing with Malaysia sales team leaders (Eddie, Lily, Edwin) and security hardening. | - UAT sign-off from sales leads.<br>- Zero high/critical security scan issues.<br>- Excel competitor ingestion verified on live files. | ⏳ UPCOMING |
| **GATE 7** | **Production Deployment Approved** | Production deployment gate approved in GitHub Actions; zero-downtime cutover. | - Human project owner authorizes release.<br>- Smoke test (`/api/health`) passes in production.<br>- Rollback plan documented. | ⏳ UPCOMING |
