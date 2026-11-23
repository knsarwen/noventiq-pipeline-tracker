# CHANGELOG
## Noventiq Malaysia Pipeline Tracker App

All notable user-facing changes to this project will be documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Added
- **Power BI Replica 5-Tier Analytical Dashboard:**
  - **Tier 1 (Universal Sticky Filters):** Excel-style top criteria bar with 9 dropdowns (Sales Team, Account Manager, Campaign, Status, Commit Level, Solution Family, Solution Sales, Quarter, and Creatio Pending pill) accessible on both the Analytical Dashboard and the Data Table.
  - **Tier 2 (Dual Executive KPI Cards):** Two-row executive performance dashboard (Row 1: Revenue Performance [Quota, Forecast, Attainment %, Gap-to-Go]; Row 2: Margin Performance [Quota, Forecast, Attainment %, Gap-to-Go]). Dynamic target engine automatically adapts Quotas when filtering teams (Country: $8.00M GP / $72.63M Rev; Lily: $2.80M; Eddie: $3.10M; Edwin: $2.40M) with red deficit `($X.XXM)` and green surplus `+$X.XXM` badges, plus gear button for management to reconfigure targets anytime.
  - **Tier 3 (Micro-Level Activity & Velocity Storyteller):** Priority requirement for tracking lead transitions at the AM or team level across time intervals (Daily, Weekly, Monthly, Custom Range) with a stacked bar chart (`Committed`, `At Risk`, `Upside`, `Uncommitted`) and a natural language narrative explaining committed counts, upside, at-risk flags, and velocity trends.
  - **Tier 4 (Category Breakdown & Top Accounts):** 3 donut charts (% Margin by Product Type [Cloud, Software, Services], % Margin by Brand [Microsoft, AWS, Adobe, Others], % Margin by Services COEs [Cloud, Security, Biz Solutions, Other Services]) and Top Accounts Table sorted by Gross Profit.
  - **Tier 5 (Monthly Forecast vs Quota Combo Chart):** 12 Noventiq fiscal months (April '26 through March '27) comparing actual monthly forecast margin bars against the official quota seasonality curve line.
- **Dynamic Noventiq Fiscal Quarter Engine:** Added computed `Quarter` column to the Pipeline Opportunity Records data table, mapped strictly from `Est. Inv. Date` based on Noventiq's April fiscal year:
  - FY27 (April 2026 - March 2027): `Q1`, `Q2`, `Q3`, `Q4`.
  - FY28 (April 2027 - March 2028): `Q1'28`, `Q2'28`, `Q3'28`, `Q4'28`.
  - Excel column filter hook `openExcelFilter(event, 'pipeline', 'quarter')` and sorting support.
  - Direct integration into Analytical Dashboard quarterly GP forecasting chart.
  - Automatic recalculation in memory, database, and Azure SQL when users modify `Est. Inv. Date`.

### Planned
- Microsoft Entra ID Single Sign-On (SSO) login flow.
- Azure App Service hosting deployment via GitHub Actions.

---

## [0.5.15] - 2026-11-16

### Fixed
- **CI/CD Deployment & Cache Invalidation:** Resolved GitHub Actions workflow failure on staging runner by enforcing sequential test runner concurrency (`--test-concurrency=1`) and upgrading deployment runtime to Node 24 LTS. Added strict anti-caching HTTP response headers (`Cache-Control: no-store, no-cache, must-revalidate`) to eliminate stale browser caching on Azure App Service.

---

## [0.5.14] - 2026-11-16

### Added
- **AR Hub Enterprise Design System Alignment:** Upgraded portal visual design and presentation to match Noventiq's AR Hub standard:
  - **Contained Navy Pill Segmented Navigation:** Modern rounded pill navigation (`.main-nav-tabs`) with dark navy active background and soft slate hover states for seamless switching between Pipeline Tracker and Opportunity Tracker.
  - **Left Vertical Accent KPI Metric Cards:** Upgraded 4 metric cards per tracker with crisp colored left accent borders (Blue, Emerald, Amber, Cyan) and smooth micro-interaction hover lifts.
  - **Dark Navy Master Totals Bar:** Integrated the AR Hub signature dark navy summary banner (`#0f2744`) directly atop both Pipeline and Opportunity data grids, displaying real-time deal counts and stage breakdowns that update dynamically on filtering.
  - **Integrated Global Search Button:** Added a dark navy `[ Search ]` action button attached to the universal search input box.
  - **Enhanced Action Badges & Buttons:** Styled `Details`, `Confirm`, and `Confirmed ✓` with crisp modern pill styling, high-contrast readable typography, and micro-interactions.
  - **APAC Tenancy & Currency Indicators:** Added top-header indicators for `APAC TENANCY: Malaysia (MYR)`, currency view toggle (`USD ($) / MYR (RM)`), and operational notification bell.
  - **Strict Field & Logic Preservation:** Kept 100% of data columns, calculations, financial figures ($70M rev, $5.5M GP), and chart contents completely intact.

---

## [0.5.13] - 2026-11-05

### Fixed
- **Details & Remarks Inspector Unresponsiveness:** Fixed bug where clicking `Details (1)` on confirmed/won opportunities failed to open. Promoted `safeVal()` to global scope, eliminating a `ReferenceError` when formatting Creatio ID badges. Wrapped modal initialization in a safe `try/catch` error boundary and hardened timeline rendering against null or undefined remark text.

---

## [0.5.12] - 2026-11-05

### Added
- **Simplified 7-Column Opportunity Table:** Streamlined `#opportunity-data-table` to display only 7 key columns: `Team`, `AM`, `Customer Name`, `Status`, `Opportunity Name`, `Action`, and `Remarks & Details`.
- **Remarks & Details Inspector Modal:** Upgraded modal inspector displaying complete commercial and license telemetry (Revenue, FiscalQuarter, EndDate, Main Line Item, Seats, Segment, Copilot Eligible) alongside a chronological audit timeline and quick remark submission.
- **Activity & Progress Velocity Report:** Added a progress velocity widget in Opportunity Analytics with toggleable views for `Daily Progress (7 Days)` and `Weekly Progress (4 Weeks)` tracking conversions, call attempts, appointments, active follow-ups, and user remarks.
- **Official Upload Template:** Generated and made available `Opportunity_Upload_Template.xlsx` with data sheet and field instructions, downloadable via a "📥 Download Upload Template" button in the portal.
- **Status Change Audit Timestamps & Actor Tracking:** Automated logging of status transitions with actor name, email, role, and exact timestamp recorded in `remarksHistory` across both backend and client state.

### Changed
- **Sticky Frozen Table Headers:** Applied `position: sticky; top: 0; z-index: 25;` with subtle drop shadow to prevent table headers from scrolling off-screen.
- **Top Filter Bar Alignment:** Enabled the `Team` filter dropdown in Opportunity Tracker mode, re-ordering the top bar to mirror core table columns.

---

## [0.5.11] - 2026-11-03

### Changed
- **Macro Category Rephrasing:** Rephrased the 3rd macro category card in the Operational Overview dashboard from "Won" / "Won (Converted)" to **"Confirmed"**.
- **Quoted Status Relocation:** Moved **`Quoted`** from the Active Engagement (orange) macro bucket into the **`Confirmed`** (green) bucket alongside `Won`.
- **Status Badge Styling:** Updated the status badge for `Quoted` opportunities in `#opportunity-data-table` with green styling (`#ecfdf5`, `#065f46`, `#a7f3d0`) matching confirmed deals.
- **Team Performance Summary Table:** Rephrased the `Won ($)` column header in `#opp-team-summary-table` to **`Confirmed ($)`**, aggregating both `Won` and `Quoted` revenue.
- **Drilldown & Analytics Synchronization:** Synchronized `openOppDrilldown('status', 'Confirmed')` and gauge badges to capture both `Won` and `Quoted` opportunities seamlessly.

---

## [0.5.10] - 2026-11-03

### Fixed
- **Action Confirmed Badge Retention:** Fixed bug where changing an opportunity's status to "Quoted", "In Progress", or "Open" reverted the Action column to a "Confirm" button. Verified `isPromoted === true || Boolean(creatioId)` across table rendering, Excel column filter, and CSV exports so confirmed deals permanently display `Confirmed ✓ (APAC-xxxxx)`.
- **Pipeline Landing Stage Default:** Deals transferred from Opportunity Tracker into Pipeline Tracker now land with default stage `Uncommitted` across both client and server engines.
- **Team & AM Persistence & Database Population:** Populated all 8,182 opportunities in `pipeline_store.json` with verified AM-to-Team assignments (Eddie 1,030, Lily 1,304, Edwin 506, Others 5,342). Added `team` column to Azure SQL `OpportunityDeals` table. Enhanced Smart UPSERT to match re-uploaded CSVs by `ID` and persist `team` updates across browser refreshes.

---

## [0.5.9] - 2026-11-03

### Added
- **Cross-Campaign New Customers KPI:** Renamed Pipeline Tracker KPI card to `New Customers` with subtitle `Unique New Corporate Logos`. Calculation dynamically evaluates unique customer count across all campaigns (`item.isNewCustomer === true || item.customerType === 'New'`).
- **Interactive New Customer Designation in Confirmation Modal:** Added `confirm-is-new-customer` checkbox in `#confirm-opportunity-modal` to confirm newly acquired accounts during opportunity-to-pipeline conversion.
- **Customer Type Column in Pipeline Tracker:** Added `Customer Type` column to `#pipeline-data-table` with inline select dropdown (`New` | `Existing`), live KPI recomputation, Excel column filtering, and CSV export.
- **Action Column Filter in Opportunity Tracker:** Added Excel column filter to the `Action` column in `#opportunity-data-table` allowing users to filter by `Confirmed` vs `Not Confirmed`.
- **Uncommitted Column in Team Performance Summary:** Added `Uncommitted ($)` column and aggregation logic to the Team Performance Summary matrix in Pipeline Analytics, capturing deals with stages `Uncommitted`, `Open`, or `Uncommit`.

---

## [0.5.8] - 2026-11-03

### Added
- **Team Column in Opportunity Tracker:** Added dedicated `Team` column to the Opportunity Tracker data table with inline dropdown editing (`Eddie`, `Lily`, `Edwin`, `Others`) and Excel column filter.
- **Export Filtered CSV with ID & Team:** Updated `exportCSV('opportunity')` to include both `ID` and `Team` columns, allowing users to export deals by campaign, modify teams, and re-import seamlessly.
- **Flexible Ingestion Header Mapping:** Ingestion engine now flexibly maps variations for `Team` (`TEAM`, `Assigned Team`, `Team Leader`), `Billing Type` (`Billing`, `Terms`), `Deal $ Tranche` (`Deal $`, `Deal Amount Tranche`, `Tranche`), `Seats` (`Seat Count`, `Total Seats`, `License Seats`), and `Copilot Eligible` (`Copilot Enabled`, `Copilot?`).
- **Targeted Campaign Purge Engine:** Implemented `purgeOpportunityCampaignFromSql()`, `db.purgeOpportunityCampaign()`, and `POST /api/admin/purge-opportunity-campaign` to safely purge specific campaigns (such as `William List`).
- **Automated Unit Tests:** Added 5 new automated test suites in `tests/unit/campaignAndTeamEnhancements.test.js`, bringing total passing tests to 52/52.

### Changed
- **Screenshot 1 Card Refinements:**
  - `Promoted to Pipeline`: Displays unique customer count and deals count (`X Cust, Y Deals`).
  - `Assigned Opportunities` & `Unassigned Pool`: Swapped visual hierarchy so Revenue is the large primary metric, and deal count is the smaller subtitle.
  - `Copilot Eligible Opportunities`: Displays unique customer count and total Copilot seats, removing "Deals".
- **Screenshot 2 Dashboard Labels:**
  - Left Gauge renamed to `Quoted - Opptys in CRM`.
  - Right Gauge renamed to `Contacted - In Progress to Convert`.
  - Blue Card renamed to `Total Leads Revenue`.
- **Screenshot 3 KPI Card:**
  - Pipeline Tracker KPI card renamed to `New Customers (Attack List)`, computing unique corporate clients converted from Attack List campaigns.
- **Purged 'William List' Campaign:** Safely purged all 5,239 legacy deals under campaign `William List` from both local datastore and Azure SQL Database, strictly preserving `General Renewals` (5,239 deals) and `H2 CSP New Logo` (2,943 deals).

## [0.5.7] - 2026-11-02

### Changed
- **Targeted Pipeline 'General' Campaign Purge:** Cleaned all 919 Pipeline Tracker deals attached to campaign `'General'`, while strictly preserving all 5,239 Opportunity Tracker deals, 6 corporate users, and non-General pipeline deals.
- **Dedicated General Purge Controls:** Added `purgePipelineGeneralCampaignFromSql()`, `db.purgePipelineGeneralCampaign()`, `POST /api/admin/purge-pipeline-general`, and an in-table cleanup button in Pipeline Tracker.

---

## [0.5.6] - 2026-11-02

### Added
- **Remarks & Status Normalization System:** Safely parses JSON-stringified `remarksHistory` and aligns `remarks` across Azure SQL Database, local storage, and client UI.
- **Startup SQL Synchronization:** Guarantees that upon App Service startup or deployment, any deal updates in Azure SQL are immediately synchronized before serving web requests.
- **On-Demand Azure SQL Pull & Recovery:** Added "Sync from DB" and "Recover Remarks" action buttons in the admin navigation bar to pull fresh data from Azure SQL and replay historical AuditLogs on demand.
- **Won Status Persistence Fix:** Fixed inline status change for "Won" to immediately persist changes to the backend datastore before prompting the Creatio confirmation modal.

---

## [0.5.5] - 2026-11-02

### Added
- **13 Corporate Opportunity Statuses:** Implemented all 13 authoritative corporate sales stages across the Opportunity Tracker: `Active-existing`, `Appointment`, `Call attempt`, `Email sent`, `Follow Up`, `In Progress`, `Lost`, `No remarks yet`, `Open`, `Quoted`, `Rejected`, `Unreachable`, and `Won`.
- **Opportunities by Status Bar Chart Expansion:** Updated chart to display all 13 statuses with distinct colors and responsive angled labels, updating immediately when a deal status is changed in the table.
- **Global Filter Dropdown Synchronization:** The `Oppty Status` multi-select menu now allows selecting or deselecting any combination of the 13 statuses with Excel-style master controls.
- **Operational Macrofunnel Aggregation:** Built `getOppMacroCategory` mapping all 13 statuses into Open, In Progress, Won, and Lost for consistent summary cards, gauges, and team summaries.
- **Status Badges & Drilldown:** Added color-coded badges and drilldown support for all 13 statuses in both the Priority Accounts table and the drilldown modal.

---

## [0.5.4] - 2026-10-30

### Added
- **Screenshot 5 Operational Dashboard Integration:** Replaced legacy opportunity charts with an enterprise operational dashboard featuring Converted vs. Remaining target Doughnut Gauges, Quarter Opportunity Comparison Bar Chart, 3 Color Highlight Status Cards (Blue=Open, Orange=In Progress, Green=Won/Converted), Priority Campaign Accounts Breakdown Table, and Opportunities by Status Chart.
- **Interactive Multi-Level Drilldowns:** Added interactive drilldown capabilities to all 4 Opportunity KPI Cards (`Total Opportunities`, `Total Opportunity Revenue`, `Total Tracked Seats`, `Copilot Eligible Opportunities`) and each row in `Opportunity Pipeline by Team Leader`. Includes live search, count badge, revenue/GP totals, CSV export, and main table navigation.
- **Dynamic Status Chart Synchronization:** Updated the Opportunities by Status chart to accurately reflect Opportunity Tracker statuses (`Open`, `In Progress`, `Won (Confirmed)`, `Lost`), updating in real time when status is modified inline.

### Fixed
- **Filter Default Hydration:** Corrected filter dropdown logic so all global multi-select filters default to "All Selected" on initial page load and data hydration, resolving the issue where AM showed "10 selected" and Quarter showed "None".
- **Creatio Pipeline Transfer Exception:** Fixed `TypeError: opp.remarksHistory.push is not a function` in `src/server/config/db.js` by introducing `safeRemarksArray` helper, and wrapped `/api/opportunities/confirm` with structured JSON error responses.

---

## [0.5.3] - 2026-10-30

### Added
- **Excel-Style Multi-Select Filter Dropdowns:** Integrated a sticky header with an interactive `(Select All)` checkbox and dedicated `Select All` / `Deselect All` text action buttons across all filter dropdowns in both **Pipeline Tracker** and **Opportunity Tracker** (AM Owner, Solution Sales, Quarter, Team Leader, Commit Level, Solution Family, Campaign, Segment, and Oppty Status).
- **True Tri-State Synchronization:** Checkboxes mirror Microsoft Excel desktop/web behavior: fully checked when all items are selected, unchecked when none are selected, and indeterminate dash (`[-]`) when a subset of options is active.
- **Enhanced Column Filter Popover:** Added `Select All` and `Deselect All` one-click controls and dynamic master checkbox synchronization to table column header filters (`#excel-popover`).
- **Targeted Opportunity Purge:** Dedicated "Reset Opportunity Records" engine allowing Super Admin & Co-Admin to reset Opportunity Tracker to 0 records before uploading new spreadsheets, completely safeguarding the 919 Pipeline deals and corporate Users.

---

## [0.5.0] - 2026-10-23

### Added
- **Azure SQL Live Database Integration:** Connected backend to live Azure SQL Database instance (`sqldb-noventiq-pipeline-staging` on `sql-noventiq-pipeline-staging.database.windows.net`).
- **Relational Schema Synchronization:** Auto-verifies and initializes `Users`, `PipelineDeals`, `OpportunityDeals`, and `AuditLogs` tables.
- **SQL MERGE Persistence:** Implemented UPSERT/MERGE synchronization for deals, opportunities, and users to prevent duplicate key collisions.
- **Standalone SQL Diagnostic Tool:** Added `scripts/test_azure_sql.js` for connectivity verification and table inspection.
- **Environment Template:** Added `.env.example` documenting required configuration parameters.

### Changed
- **Dual Persistence Architecture:** The server now synchronizes mutations directly to Azure SQL Database whenever `AZURE_SQL_CONNECTIONSTRING` is defined, while gracefully operating in-memory for local/offline environments.

### Fixed
- **Unit Test Network Isolation:** Bypassed remote SQL connection in `NODE_ENV === 'test'` to eliminate network latency and socket timeouts during automated testing, bringing test suite duration down to 1.1s.

---

## [0.4.2] - 2026-10-23

### Changed
- **Zero-State Datastore Purge:** Thoroughly purged all 1,673 legacy pipeline deals and opportunity mock records from `database/pipeline_store.json`, `data_bundle.js`, and `index.html`. Both Pipeline Tracker and Opportunity Tracker now start in a completely clean 0-record state ready for fresh user ingestion.
- **Removed Deal Auto-Reseeding:** Removed the fallback mechanism that repopulated mock pilot deals upon discovering an empty datastore. Clean state is now strictly preserved.
- **Removed Bundle Script Dependency:** Removed `<script src="data_bundle.js">` from `index.html`.

### Fixed
- **Test Scoping Isolation:** Isolated test assertions in `e2eRbacEndpoints.test.js` and `rbacAndIngestion.test.js` using runtime in-memory fixtures so `npm test` never writes records to the persistent store.

---

## [0.4.1] - 2026-10-23

### Added
- **Wide Opportunity Name Column:** Prominent wider column (`min-width: 280px; width: 320px; font-weight: 600`) so full deal names are clearly readable without text truncation.
- **Dynamic Opportunity Name Formula:** Auto-generates Opportunity Name from `[FiscalQuarter] - [Billing Type Abbreviations] - [RevSumDivision]` with standard abbreviations (`Annual Term` $\rightarrow$ `AT`, `Annual Billing` $\rightarrow$ `AB`, `Monthly Billing` $\rightarrow$ `MB`).
- **Shipment Date Roll-Forward (+1 Year):** Calculates shipment date as exactly +1 year from the original date (e.g., `28 Nov '25` $\rightarrow$ `28 Nov '26`).
- **Gross Profit Column:** Added Gross Profit ($) column initialized to **0** (`$0.00`) as specified in the requirement.

### Fixed
- **Eliminated 5 Phantom Seed Records:** Cleared lingering test fixtures (`Petronas Digital Lab`, `Sime Darby Berhad`, `Telekom Malaysia`, `E2E CoAdmin Renewal`, `E2E SuperAdmin Customer`) from `pipeline_store.json` and client bundles. Added strict test environment isolation to `saveData()` so running unit tests will never re-pollute the store with phantom records.

---

## [0.4.0] - 2026-10-23

### Changed
- Aligned Opportunity Tracker columns strictly with the 16 exact columns from source spreadsheet `FY26 Competitor List.xlsx`:
  1) `FiscalQuarter`, 2) `Subsidiary`, 3) `EndDate`, 4) `Is MPL`, 5) `Distributor`, 6) `Reseller`, 7) `Customer`, 8) `TenantName`, 9) `AM`, 10) `RevSumDivision`, 11) `Segment`, 12) `Billing Type`, 13) `Deal $ Tranche`, 14) `Revenue ($)`, 15) `Seats`, 16) `Copilot Eligible`, plus action column `Promote` (Confirm).
- Completely removed synthetic/fabricated columns (`Ship Date`, `Solution Sales`, `Team`, `Opportunity Name`, `Solution Family`, `Gross Profit`, `Margin %`) from Opportunity Tracker.
- Updated Opportunity Tracker KPI cards to report Total Opportunities, Total Revenue, Total Tracked Seats, and Copilot Eligible Opportunities.
- Updated CSV Export for Opportunity Tracker to match the exact 16-column format.
- Added Excel date serial converter (`formatExcelDate`) so serial dates (e.g. 45768) convert faithfully to `YYYY-MM-DD`.
- Updated promotion engine to map 16 opportunity fields cleanly into Pipeline Tracker deals.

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
