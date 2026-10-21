# Business & Technical Requirements Document (BRD / TRD)
## Pipeline Tracker App — Noventiq Malaysia Commercial Operations

* **Document Version:** 1.0 (End-to-End Baseline)
* **Target Audience:** Commercial Leadership, Sales Management, Engineering Team, IT Helpdesk & Cloud Admin
* **Geographic Scope:** Noventiq Malaysia Commercial Region
* **Target Delivery Date:** October 30, 2026 (Phases 1 & 2)

---

## 1. Executive Summary & Business Objective

### 1.1 Context & Problem Statement
Currently, commercial deal tracking, pipeline commits, target attainment calculations, and competitor renewal lists across Noventiq Malaysia are managed in disparate, manual Excel spreadsheets. This causes:
* Siloed data across Account Managers (AMs) and Solution Sales (SS) specialists.
* Manual, error-prone Gross Profit (GP) and Margin % recalculations.
* Lag in identifying target gaps across sales teams led by Eddie, Lily, and Edwin.
* Inefficient conversion of prospective competitor renewal opportunities into active pipeline deals.

### 1.2 Proposed Solution
The **Pipeline Tracker App** is a centralized, secure, standalone enterprise web application designed specifically for the **Noventiq Malaysia Sales Organization**. It consolidates commercial revenue tracking into two synchronized modules:
1. **Pipeline Tracker:** Managing confirmed and committed revenue, gross profit attainment against annual/quarterly targets, and gap planning.
2. **Opportunity Tracker:** Managing early-stage renewals, prospective pipeline, and competitor takeouts (`FY26 Competitor List.xlsx`), with automated one-click promotion into the active Pipeline.

---

## 2. User Roles & Stakeholder Personas

| Role | Target Users | Key Responsibilities & Capabilities |
| :--- | :--- | :--- |
| **Sales Leadership / Country Director** | Commercial Directors | High-level attainment monitoring, overall Malaysia revenue/GP pacing, gap analysis, and executive CSV reporting. |
| **Team Leaders** | **Eddie**, **Lily**, **Edwin** | Tracking team-specific quota attainment, reallocating unassigned deals, reviewing at-risk commitments, and coaching AMs. |
| **Account Managers (AM)** | Commercial Sales AMs | Updating deal shipment dates, stages, revenue, gross profit, and margin percentages inline; managing customer accounts. |
| **Solution Sales (SS)** | Solution Specialists | Tracking cross-sell opportunities across Solution Families (Software & Cloud, Licenses, MS/AWS Services). |
| **Operations & Admin** | Commercial Ops / Admin | Ingesting raw Excel files (`FY26 Competitor List.xlsx`, raw pipeline extracts), auditing changes, and managing user access. |

---

## 3. Architecture & High-Level System Scope

```
+----------------------------------------------------------------------------------------------------+
|                                    PIPELINE TRACKER WEB APP                                        |
+----------------------------------------------------------------------------------------------------+
|  Top Header: Noventiq Commercial Branding & Microsoft 365 Email SSO Profile                        |
+----------------------------------------------------------------------------------------------------+
|  High-Level Universal Filter Bar (AM, SS, Quarter, Team Leader, Commit Level, Family, Search)       |
+----------------------------------------------------------------------------------------------------+
|  Navigation Tabs: [ Pipeline Tracker ]                          [ Opportunity Tracker ]            |
+-----------------------------------------------------+----------------------------------------------+
|  Pipeline Tracker Sub-Views:                        |  Opportunity Tracker Sub-Views:              |
|  - Analytical Dashboard (KPIs, Attainment, Pacing)   |  - Analytical Dashboard (Potential, Stages) |
|  - Data Table & Column Filters (1,664+ Rows Inline)  |  - Data Table & Column Filters (Inline Edit) |
|  - Gap & Opportunity Planner                        |  - Ingestion Zone (FY26 Competitor List)    |
|                                                     |  - One-Click Confirm -> Pipeline Promotion   |
+-----------------------------------------------------+----------------------------------------------+
                                          |
                         +----------------+----------------+
                         | Microsoft Entra ID (SSO)       |
                         | Azure App Service / SWA Hosting |
                         | Azure SQL Database (Serverless)|
                         | Azure Blob Storage (Raw Excel) |
                         | GitHub Actions CI/CD Pipeline  |
                         +----------------+----------------+
```

### 3.1 Key Architectural Principles
* **Standalone Web Application:** Fully decoupled from MS Teams chrome; responsive and accessible on any corporate browser.
* **Streamlined UX:** Free of internal technical labels, debugging counters, or confusing "Phase" tags in the primary navigation.
* **Instant Inline Reactivity:** All calculations (Revenue $\times$ Margin % $=$ Gross Profit) recalculate client-side instantly upon user edit and persist to the central store.

---

## 4. Detailed Functional Specifications

### 4.1 High-Level Universal Filter Bar (Top Header)
Both modules share a persistent filter bar located immediately below the main navigation. Any selection updates both analytical charts and table rows in real-time:

1. **AM Owner Dropdown:** Multi-select checklist populated dynamically from all distinct Account Managers in the dataset, plus "All AMs" toggle.
2. **Solution Sales (SS) Dropdown:** Multi-select checklist of all distinct Solution Sales specialists, plus "All SS Owners" toggle.
3. **Quarter Dropdown:** Multi-select checklist for **Q1**, **Q2**, **Q3**, and **Q4**.
4. **Team Leader Dropdown:** Strictly limited to the three Malaysia commercial leaders:
   * **Eddie**
   * **Lily**
   * **Edwin**
5. **Commit Level Dropdown:** Multi-select options:
   * *Committed*
   * *Committed At Risk*
   * *Upside*
   * *Uncommitted / Open*
6. **Solution Family Dropdown:** Multi-select options:
   * *Software & Cloud*
   * *License (LSP)*
   * *MS Services (Cust-Paid)*
   * *AWS Services*
   * *Services*
7. **Omni-Search Bar:** Instant text-matching filter searching simultaneously across Opportunity ID, Customer Name, AM Owner, and SS Specialist.
8. **Reset Filters Button:** Single-click action resetting all criteria back to default (all records visible).

---

### 4.2 Module 1: Pipeline Tracker

The Pipeline Tracker manages active, qualified deals and commercial attainment against annual targets.

#### A. Analytical Dashboard Tab
* **Executive Attainment Banner:**
  * Target Gross Profit vs. Committed Gross Profit vs. Best Case (Committed + Upside).
  * Attainment percentage progress bar with target delta (Surplus / Deficit).
* **Summary KPI Cards:**
  1. *Total Pipeline Revenue ($)*
  2. *Total Gross Profit ($)*
  3. *Average Margin (%)*
  4. *Active Deal Count*
* **Team Leader Attainment Breakdown Table:**
  * Displays quota target, committed GP, upside GP, and target variance specifically partitioned across **Eddie**, **Lily**, and **Edwin**.
* **Visual Charts:**
  * *Revenue by Commit Level* (Bar Chart)
  * *Solution Family Contribution* (Donut Chart)
  * *Quarterly Revenue Pacing* (Q1–Q4 Waterfall/Bar Chart)

#### B. Data Table & Filters Tab
* **Dataset Capacity:** Optimized for immediate rendering of 1,664+ active enterprise deals.
* **Excel-Style Column Menus:** Every column header includes sort triggers (Ascending/Descending) and column-level value checklists.
* **Full Inline Editing Across ALL Sections:**
  * **Status:** Dropdown (`Won`, `Open`, `In Progress`, `Closed`).
  * **ID:** Unique opportunity identifier (display styling).
  * **Ship Date:** Text/date input (`YYYY-MM`).
  * **Owner / AM:** Text input with dynamic autocomplete sync.
  * **Team:** Dropdown strictly restricted to `Eddie`, `Lily`, or `Edwin`.
  * **Solution Sales (SS):** Text input.
  * **Customer Name:** Text input.
  * **Opportunity Name:** Text input.
  * **Stage / Commit Level:** Dropdown (`Committed`, `Committed At Risk`, `Upside`, `Uncommitted`).
  * **Solution Family:** Dropdown (`Software & Cloud`, `License (LSP)`, `MS Services`, `AWS Services`, `Services`).
  * **Quarter:** Dropdown (`Q1`, `Q2`, `Q3`, `Q4`).
  * **Revenue ($):** Numeric input. Updating revenue recalculates Profit based on Margin %.
  * **Profit ($):** Numeric input. Updating profit recalculates Margin % ($GP / Revenue \times 100$).
  * **Margin (%):** Numeric input. Updating margin recalculates Profit ($Revenue \times Margin\%$).
* **Export:** One-click "Export Filtered CSV" button respecting active search and filter parameters.

#### C. Gap & Opportunity Planner Tab
* **Deficit Simulator:** Calculates exact Gross Profit gap remaining to achieve 100% of the annual Malaysia quota.
* **Pipeline Coverage Multiplier:** Allows sales leaders to toggle required pipeline coverage (e.g., $3\times$ or $4\times$) to determine the new prospective pipeline required to close the target gap.

---

### 4.3 Module 2: Opportunity Tracker

The Opportunity Tracker captures prospective deals, renewal schedules, and competitor accounts before they become formal commitments.

#### A. Analytical Dashboard Tab (Mirrored Architecture)
* **Summary KPI Cards:**
  1. *Total Potential Value ($)*
  2. *Confirmed / Committed Pipeline ($)*
  3. *Active Opportunities Count*
  4. *Blended Opportunity Margin (%)*
* **Analytical Visualizations:**
  * *Opportunities by Stage* (Dual-axis Revenue & Deal Count distribution).
  * *Opportunity Pipeline by Team Leader* (Summary table break down across Eddie, Lily, Edwin).
  * *Opportunity Value by Stage* (% breakdown Donut).
  * *Opportunity Pipeline by Solution Family* (Horizontal Bar).

#### B. Data Table & Inline Editing Tab (All Sections Editable)
* Replaces the former Kanban board with an actionable grid mirroring the Pipeline Tracker.
* **Inline Editable Fields:**
  * *Status* (`Open`, `In Progress`, `Won`, `Closed`)
  * *Ship Date* (Default generated as $+1$ year from renewal date)
  * *Owner / AM*
  * *Team Leader* (`Eddie`, `Lily`, `Edwin`)
  * *Solution Sales (SS)*
  * *Customer Name*
  * *Opportunity Name*
  * *Stage* (`Open`, `Committed at Risk`, `Committed`, `Confirmed`)
  * *Solution Family*
  * *Quarter* (`Q1`, `Q2`, `Q3`, `Q4`)
  * *Revenue ($)*
  * *Gross Profit ($)*
  * *Margin (%)*
* **One-Click Promotion Action ("Confirm"):**
  * When an opportunity is marked as `Confirmed` (via dropdown or action button), it automatically moves out of the Opportunity Tracker and transitions directly into the active **Pipeline Tracker** dataset.
  * Real-time toast notification confirms the promotion to the user.

#### C. Competitor / Renewal Ingestion Engine (`FY26 Competitor List.xlsx`)
* Dedicated drag-and-drop upload zone supporting `.xlsx`, `.xls`, and `.csv`.
* **Automated Transformation Rules:**
  1. **Opportunity Name Generation Formula:**
     $$\text{Opportunity Name} = \text{[Fiscal Quarter]} - \text{[Contract Term (AT/AB/MB)]} - \text{[Revenue Division]}$$
     *(Example: `FY27_Q3 - AT w/ AB - M365 Business Standard Commercial`)*
  2. **Shipment Date Roll-Forward:** Automatically rolls forward the original contract `EndDate` by $+1\text{ year}$ (e.g., 28 Nov 2025 $\rightarrow$ 28 Nov 2026).
  3. **Initial Gross Profit Rule:** Default set to $\$0$ (to be qualified and updated by the assigned AM).
  4. **Schema Tolerance:** Resilient against missing or unmapped columns (Distributor, Reseller, Partner) without failing the upload.

---

## 5. Security, Identity & Access Requirements

### 5.1 Microsoft Entra ID (Azure AD) Single Sign-On (SSO)
* **Authentication Method:** Corporate Microsoft 365 Email SSO via Microsoft Entra ID.
* **Tenant Restriction:** Single-tenant configuration restricted exclusively to accounts in `Noventiq Holdings PLC`.
* **Graph API Scopes:** `User.Read` (Delegated) to extract authenticated user identity, display name, and Noventiq email address.
* **Session Management:** Secure OAuth2 / OpenID Connect JWT tokens with automatic silent refresh.

### 5.2 Role-Based Access Control (RBAC)
* **Read-Only / General Viewer:** Able to view dashboards and apply filters.
* **Account Manager / SS:** Able to edit assigned customer deals and submit updates.
* **Team Leader / Administrator:** Able to reassign teams (Eddie/Lily/Edwin), perform competitor list ingestions, and export reports.

---

## 6. Cloud Infrastructure & DevOps (Azure & GitHub)

### 6.1 Azure Cloud Infrastructure Inventory
* **Target Subscription:** Noventiq Commercial / Corporate Subscription
* **Resource Group:** `rg-noventiq-pipelinetracker-prod`
* **Region:** Southeast Asia (Singapore)
* **Services:**
  * **Web Hosting:** Azure Static Web Apps (Standard) or Azure App Service (Linux B1/B2)
  * **Database:** Azure SQL Database (Serverless, Auto-pause enabled)
  * **File Storage:** Azure Blob Storage (`raw-excel-uploads` container with lifecycle rules)
  * **Secrets Management:** Azure Key Vault (storing DB connection strings and client secrets)
  * **Monitoring:** Azure Application Insights (crash analytics and API telemetry)

### 6.2 CI/CD Deployment Pipeline (GitHub Actions)
* **Source Control:** GitHub Enterprise repository.
* **Authentication to Azure:** GitHub OIDC Federated Credentials or Service Principal with `Contributor` role scoped to `rg-noventiq-pipelinetracker-prod`.
* **Deployment Trigger:** Automated build, test, and zero-downtime deployment on push to `main` branch.

---

## 7. Delivery Milestones & Phasing

```
+------------------------------------------------------------------------------------+
|                                PROJECT TIMELINE                                    |
| Start: October 16, 2026                            Target Go-Live: October 30, 2026 |
+------------------------------------------------------------------------------------+
|  Phase 1: Pipeline Tracker                                                         |
|  - Data Table & Inline Editing Engine                                              |
|  - Analytical Attainment Dashboard & Team Leader Partitioning                      |
|  - Excel Column Filters & CSV Export                                               |
+------------------------------------------------------------------------------------+
|  Phase 2: Opportunity Tracker                                                      |
|  - Ingestion Engine for FY26 Competitor List.xlsx                                  |
|  - Mirrored Analytical Dashboard & Editable Table                                  |
|  - Transition Workflow: Opportunity Confirmed -> Pipeline Promotion                |
|  - High-Level Universal Filter Bar Integration                                     |
+------------------------------------------------------------------------------------+
|  Phase 3 (Post-Oct 30): Deal Room Module Integration                              |
+------------------------------------------------------------------------------------+
```

---

## 8. Acceptance Criteria Checklist

- [x] **No MS Teams Frame:** Standalone browser portal with responsive Noventiq enterprise styling.
- [x] **No "Phase" Wording:** Clean top navigation labeled strictly `Pipeline Tracker` and `Opportunity Tracker`.
- [x] **High-Level Filter Bar:** Top filter bar with AM Owner, SS, Quarter, Team Leader (Eddie, Lily, Edwin), Commit Level, Solution Family, Search, and Reset.
- [x] **Mirrored Opportunity Tracker:** Full Analytical Dashboard and Editable Table (Kanban removed).
- [x] **All Sections Editable:** Inline edits for Status, Ship Date, AM, Team, SS, Customer, Opportunity Name, Stage, Solution Family, Quarter, Revenue, Profit, and Margin %.
- [x] **Automated Deal Promotion:** Confirmed opportunities transition seamlessly into the Pipeline Tracker.
- [x] **Competitor List Ingestion:** Ingests `FY26 Competitor List.xlsx`, rolling forward shipment dates by $+1$ year and setting GP to $\$0$.
- [x] **Microsoft 365 Email SSO:** Integrated via Microsoft Entra ID App Registration.
- [x] **Automated CI/CD:** GitHub Actions workflow connected to Azure resource group.
