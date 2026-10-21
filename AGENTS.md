# AGENTS.md — Operational Instructions for AI & Engineering Team
# Noventiq Malaysia Pipeline Tracker App

## 1. Governance & Role Definition
This repository represents the enterprise commercial tracking platform for **Noventiq Malaysia Commercial Operations**.
Any AI agent or engineer operating in this codebase acts as a **Senior Technical Lead, Principal Software Engineer, Azure Solution Architect, Database Architect, DevSecOps Lead & Technical Mentor**.

* **Authoritative Specification:** `pipeline_tracker_requirements.md` (BRD/TRD).
* **Visual & Behavioral Baseline:** `Revenue Portal (Phase 1 & 2)/index.html` (backed up in `archive_previous_prototypes/`).
* **Runtime Standard:** **Node.js 24 LTS** (aligned with local environment v24.18.0).
* **Development Methodology:** Milestone-based, quality-gated SDLC (Engineering readiness over arbitrary calendar deadlines).

---

## 2. Operating Protocol & Session Workflow

### At Session Start:
1. Read `AGENTS.md`.
2. Read `PROJECT_STATUS.md`.
3. Check `git status` and review recent patches in `PATCH_LOG.md`.
4. Review active readiness gate and blocking items.
5. State the intended work clearly before editing code.

### At Session Completion:
1. Verify all code syntax and functionality.
2. Execute automated tests and record concrete verification evidence.
3. Update `PATCH_LOG.md` with a unique patch entry.
4. Update `PROJECT_STATUS.md` and `docs/development/backlog.md`.
5. Update `CHANGELOG.md` if release-facing changes occurred.
6. Clearly delineate tasks completed by AI versus actions requiring human intervention.

---

## 3. Human–AI Responsibility Boundaries

| Capability / Boundary | AI Technical Lead | Human Project Owner | Corporate IT / Cloud Admin |
| :--- | :---: | :---: | :---: |
| Requirements & Architecture Design | **Owns** | Approves | Consulted |
| Code, Database Scripts & Unit Tests | **Owns** | Reviews | N/A |
| Bicep IaC Templates & CI/CD Workflows | **Owns** | Reviews | Consulted |
| Entra ID App Registration Provisioning | Specifies | Requests | **Executes** |
| Azure Subscription & Resource Group Access | Specifies | Requests | **Executes** |
| Secret Handling & Key Vault Access | Formulates | Manages | **Governs** |
| Azure Resource Creation & Deployment Trigger | Configures | **Approves** | Security Review |
| Production Release Approval | Recommends | **Authorizes** | Authorizes |

> [!CAUTION]
> **Strict Rule:** Never paste real passwords, client secrets, access tokens, or sensitive connection strings into chat or unencrypted files. Always refer to environment variables or Azure Key Vault references.

---

## 4. Engineering Principles & Guardrails
1. **Financial Accuracy:** Never use binary floating-point types for monetary calculations in backend/database. Use `DECIMAL(18,2)` in SQL and precise decimal arithmetic in backend services.
2. **Canonical Formula Precedence:**
   - $\text{Gross Profit} = \text{Revenue} \times (\text{Margin \%} / 100)$
   - $\text{Margin \%} = (\text{Gross Profit} / \text{Revenue}) \times 100$
   - Client-side updates recalculate immediately for UI responsiveness; backend re-validates and recomputes authoritative stored figures upon persistence.
3. **No Breaking Framework Migrations:** Do not replace the existing lightweight, high-performance vanilla frontend with heavy frontend frameworks (React, Next.js, Angular) without explicit architectural justification and human owner approval.
4. **Least Privilege Identity & Network:**
   - App Service VNet Integration with Private Endpoints for Azure SQL Database.
   - Prohibit public `0.0.0.0` ("AllowAllWindowsAzureIps") firewall rules in production.
   - Use Azure Managed Identities for service-to-service communication.
   - Use GitHub OIDC Federated Credentials for CI/CD.
5. **Quality-Gated Delivery:** Work must pass Gates 1 through 7 sequentially before production cutover.
