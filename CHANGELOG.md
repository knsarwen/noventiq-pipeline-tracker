# CHANGELOG
## Noventiq Malaysia Pipeline Tracker App

All notable user-facing changes to this project will be documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Planned
- Microsoft Entra ID Single Sign-On (SSO) login flow.
- Azure SQL Database persistence with stored procedure / ORM transactions.
- Backend API for real-time deal saving, audit logging, and competitor list ingestion.
- Azure App Service hosting deployment via GitHub Actions.

---

## [0.3.0] - 2026-10-21

### Added
- Database-driven Role-Based Access Control (RBAC) supporting 6 roles: `SuperAdmin`, `CoAdmin`, `Management` (GM), `TeamLeader`, `AccountManager`, and `Viewer`.
- Multi-role Persona Switcher in the top header for instant role switching and permission verification.
- Super Admin exclusive User Management console for database user administration.
- Dedicated `Remarks` column in both Pipeline Deals and Opportunity tables.
- Automated Competitor List Ingestion engine with $+1$ year shipment date roll-forward.

### Changed
- Enforced strict Row-Level Security (RLS) data scoping across both Dashboard and Master Data:
  - **Team Leaders (Eddie, Lily, Edwin)**: Can ONLY see, edit, and add remarks for their own team's deals. Deals belonging to other teams are completely locked (`🔒`).
  - **Account Managers (AM)**: Can ONLY see, edit, and add remarks for deals assigned directly to them. All other deals are locked (`🔒`).
  - **Super Admin**, **Co-Admin**, and **GM/Management**: Full edit and remarks capabilities across all deals.
  - **Executive Viewer**: Strictly read-only across all sections (all fields and remarks locked `🔒`).

---

## [0.2.0-prototype] - 2026-10-20

### Added
- Mirrored **Opportunity Tracker** featuring dedicated Analytical Dashboard (KPI cards, stage breakdown chart, team summary table) and fully editable data table.
- Universal High-Level Filter Bar matching regional sales requirements: AM Owner, Solution Sales (SS), Quarters (Q1–Q4), Team Leaders (**Eddie**, **Lily**, **Edwin**), Commit Levels, and Solution Families.
- Excel Ingestion zone for `FY26 Competitor List.xlsx` with $+1$ year shipment date roll-forward and GP=$0 initialization.
- One-click **Confirm** promotion moving qualified opportunities directly into active Pipeline Tracker.
- Architecture Decision Records (ADRs) and comprehensive Human Setup Guides.

### Changed
- Converted application architecture to standalone browser portal; removed MS Teams outer chrome and navigation frame.
- Cleaned top navigation tabs by removing internal "Phase" wording and debugging counters.
- Enhanced table responsiveness for 1,664+ records with Excel-style column filters and sorting.

### Removed
- Discarded Opportunity Kanban view in favor of the structured data table requested by sales leadership.
- Removed developer emojis (`✏️`) and technical calculation notes.
