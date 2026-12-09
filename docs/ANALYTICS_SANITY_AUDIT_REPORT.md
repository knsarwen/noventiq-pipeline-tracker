# Analytics, Counts & Data Table Sanity Audit Report
**Repository:** Noventiq Malaysia Pipeline Tracker (`noventiq-pipeline-tracker`)  
**Audit Date:** 2026-12-09  
**Audit Mode:** Strictly Read-Only Logic & Calculation Verification (No fixes applied in this step)

---

## Executive Summary of Findings

After removing the 1,078-deal fallback seed and hardcoded target defaults (`58ab34d`), we audited **every** KPI card, chart, filter, table, count, and formula across:
1. Universal Top Filter Bar & Cascading Logic (`src/client/index.html`)
2. Pipeline Opportunity Records & Master Totals Bar (`src/client/index.html`)
3. Analytical Dashboard — Sub-Page 1: `Executive Overview` (`src/client/index.html`)
4. Analytical Dashboard — Sub-Page 2: `Overall Number (Sales Cockpit)` (`src/client/js/executive-cockpit.js`)
5. Analytical Dashboard — Sub-Page 3: `Specific KPI & Things To Check` (`src/client/js/executive-cockpit.js`)
6. Chat Room & Activity Timeline (`src/client/js/dealroom-widget.js`)

**Summary:** Core calculations in **Sales Cockpit (`Overall Number` & `Specific KPI`)** and **Pipeline Opportunity Records** are consistent, **but 8 concrete logic bugs / inconsistencies were identified in `Executive Overview` and `index.html`** that should be fixed in the next step.

---

## Part 1 — Complete Documented Logic Inventory (Every Formula, Count & Filter)

### 1. Universal Top Filter Bar (`applyGlobalFilters` in `src/client/index.html`)
- **Date Anchor:** `Est. Inv. Date` (`item.estInvDate || item.shipDate || item.createdOn`) determines `Fiscal Year` and `Fiscal Quarter` (`Apr–Jun = Q1`, `Jul–Sep = Q2`, `Oct–Dec = Q3`, `Jan–Mar = Q4`).
- **Default Filter:** Selects current FY (`FY27`) if present in `pipelineData`; otherwise selects all available FYs.
- **11 Filter Controls:** Search (`oppId`, `customer`, `oppName`, `am`, `ss`), `Sales Team`, `Account Manager`, `Campaign`, `Status`, `Commit Level`, `Solution Family`, `Solution Sales`, `Fiscal Quarter` (3-level `FY -> Quarter -> Month` tree), `Customer Type` (`New Logo` / `Existing` / `To Be Assigned`), `Payment nature`, plus quick-toggle pills (`Pending Creatio`, `Commit Downgraded`).
- **Commit Level Matching (`applyGlobalFilters`):** Checks `item.stage`:
  - `risk` → `stLower.includes('risk')`
  - `committed` → `stLower === 'committed'`
  - `upside` → `stLower.includes('upside')`
  - `uncommitted` / `open` → `stLower.includes('uncommitted') || stLower === 'open'`
- **Output:** Produces `filteredPipeline` (plus column-header filters in `colFilters.pipeline`), then triggers `updatePipelineKPIs()`, `renderPipelineTable()`, `renderPipelineCharts()`, and `refreshExecutiveCockpitIfActive()`.

### 2. Pipeline Opportunity Records & Master Totals Bar (`renderPipelineTable`)
- **Deal Count:** `filteredPipeline.length` of `pipelineData.length`.
- **Gross Revenue:** `Σ parseFloat(d.revenue || 0)` across **all** deals in `filteredPipeline` (unweighted, includes all selected statuses).
- **Gross Profit:** `Σ parseFloat(d.profit || 0)` across **all** deals in `filteredPipeline` (unweighted).
- **Blended Margin %:** `Gross Revenue > 0 ? (Gross Profit / Gross Revenue) * 100 : 0`.
- **Inline Edit Recalculation:** Editing `Revenue` or `Profit` recomputes `marginPct = (profit / revenue) * 100`; editing `Est. Inv. Date` recomputes `quarter`; editing `Commitment Level` updates `d.commitmentLevel` and `d.stage`.

### 3. Analytical Dashboard — Sub-Page 1: `Executive Overview`
- **Tier 2 — Dual Executive KPI Cards (`updatePipelineKPIs`):**
  - `totalRev = Σ revenue`, `totalGP = Σ profit` across `kpiDeals` (`filteredPipeline` or clicked AM).
  - `marginPct = (totalGP / totalRev) * 100`.
  - `newClients = count of distinct customers` where `isNewCustomer === 'New Logo' || 'New' || true` or `customerType === 'New Logo' || 'New'`.
  - `actualGP`: summed from `systemTargets.actualMarginMonthly*` / `actualMarginQuarterly*` for the selected period & scope.
  - `combinedGP = actualGP + totalGP`.
  - `attainRevPct = (totalRev / targetRev) * 100`, `attainGPPct = (combinedGP / targetGP) * 100`.
- **Tier 3 — Activity & Velocity Storyteller (`renderVelocityStoryteller`):**
  - Anchored strictly on **`Created Date` (`createdOn`)**.
  - Modes: `Daily` (14 days), `Weekly` (8 rolling weeks, FY week starting Apr 1), `Monthly` (`Apr 2026–Mar 2027`), `Custom` date range.
  - Metric toggle: `Deal Count` vs `Gross Profit ($)`.
- **Tier 3/4 — Pipeline Waterfall Bridge (`renderWaterfallChart`):**
  - Filters `filteredPipeline` by selected quarter (`Q1..Q4` or `all`).
  - Splits `totGP` into `New Customer GP` vs `Existing Customer GP`.
- **Tier 4 — 3 Category Donuts + Top Accounts Table (`renderPipelineCharts`):**
  - Donut 1 (`Product Type`): `Cloud`, `Software`, `Services` (toggleable `GP` vs `Revenue`).
  - Donut 2 (`Product Brand`): `Microsoft`, `AWS`, `Adobe`, `Others`.
  - Donut 3 (`Services COE`): `Cloud`, `Security`, `Biz Solutions`, `Other Services`.
  - Top Accounts Table: Top 12 customers in `filteredPipeline` sorted by `GP`, `Rev`, or `Customer`.
- **Tier 5 — Forecast vs Quota Combo Chart (`renderPipelineCharts`):**
  - Granularity: `Monthly` (`Apr–Mar`) or `Quarterly` (`Q1–Q4`).
  - Plots `Forecast GP` bars, `Actual GP` bars (`actualMarginMonthly*`), and `Quota GP` curve (`monthlyGpTargets` / `teamQuotaProfiles` / `amQuotaProfiles`).
- **Tier 6 — Team/AM Summary Breakdown & Weighted Commitment Table:**
  - Team/AM Summary: groups `filteredPipeline` by `Eddie`, `Lily`, `Edwin`, `Others` (or AMs inside chosen team) across `Committed`, `At Risk`, `Upside`, `Uncommitted`, `Total`.
  - Weighted Commitment Table: `Committed (100%)`, `At Risk (80%)`, `Upside (40%)`, `Uncommitted (10%)`.
- **Quarterly Forecast Matrix (`renderQuarterlyForecastMatrix`):**
  - Breaks down `H1` / `H2` / `All` quarters by Team × Tier (`100% / 80% / 40% / 10%`) vs Team Quarterly Targets.

### 4. Analytical Dashboard — Sub-Page 2: `Overall Number (Sales Cockpit)` (`executive-cockpit.js`)
- **Data Source:** Reads `filteredPipeline` (synced with top Universal Filter Bar + RBAC).
- **Target & Actuals Scope (`getActiveTopFilterScope`):**
  - `AccountManager`: locked to own AM.
  - `TeamLeader`: locked to own Team (or single AM if selected).
  - `SuperAdmin`/`CoAdmin`/`Management`/`Viewer`: 1 AM selected → AM profile; 1 Team selected → Team profile; All/Multiple → Country Total.
- **Latest Actual Cutoff Rule:** Scans `2026-04..2027-03` backwards for the latest month with `actual > 0` (`latestActualIdx`).
  - **Table 1 (YTD):** Sums `GP Target (k)` and `Actual (k)` for `0..latestActualIdx`; `YTD % = (Actual / Target) * 100`.
  - **Table 2 (`Year : FY27` Waterfall):** `Actual` uses `0..latestActualIdx`; `+ Committed (100%)`, `+ Committed @ Risk (80%)`, `+ Upside (40%)`, `+ Uncommitted (10%)` include **only** open deals (`status` not `won`/`lost`/`cancelled`) with `Est. Inv. Date` strictly **after** `latestActualIdx` (`mIdx > latestActualIdx`).
  - **8 Top N Customer Matrices:** Same cutoff rule; unweighted deal-level Rev/GP grouped by Customer × Month (`Top 10 / 15 / 20`).

### 5. Analytical Dashboard — Sub-Page 3: `Specific KPI & Things To Check` (`executive-cockpit.js`)
- **Excludes `Lost` / `Cancelled` (`isClosedDeadStatus`).**
- **3 Focus Program Tables:** `New Customer Pipeline`, `AWS Pipeline`, `Managed Services Pipeline` with `Added (Created Date)`, `Quarter-Month (Created)` (`FY27-Q1 (2026-05)`), color-coded `Commitment Level`, `Revenue ($k)`, `GP ($k)`, per-table search/filter/sort, and `Chat` button.
- **2 Hygiene Tables (`Things To Check`):**
  - `Non-Services Deals with GP% > 80%`: `revenue > 0 && (profit / revenue) * 100 > 80 && !/(services|consulting|managed)/i`.
  - `Past-Months Non-Committed Deals`: open deals with `Upside` or `Uncommitted` and `Est. Inv. Date` strictly `< currentYYYYMM`.

---

## Part 2 — Sanity Check Findings (Potential Bugs & Inconsistencies Found)

| # | Severity | Component / Location | Exact Issue Found | Impact |
| :--- | :---: | :--- | :--- | :--- |
| **1** | 🔴 **High** | **Waterfall Bridge Chart**<br>`renderWaterfallChart()`<br>([index.html:8147-8152](file:///c:/Users/kumarsl/OneDrive%20-%20Noventiq%20Holdings%20PLC/Desktop/Piepline%20tracking/src/client/index.html#L8147-L8152)) | Uses **synthetic hardcoded multipliers** (`openingGP = totGP * 0.72`, `incGP = totGP * 0.38`, `defGP = totGP * 0.08`, `dropGP = totGP * 0.05`) instead of real pipeline movement data. | Displays fabricated Opening/Incremental/Deferred/Dropped numbers rather than real data. |
| **2** | 🔴 **High** | **Quarterly Forecast Matrix**<br>`renderQuarterlyForecastMatrix()`<br>([index.html:5422-5433](file:///c:/Users/kumarsl/OneDrive%20-%20Noventiq%20Holdings%20PLC/Desktop/Piepline%20tracking/src/client/index.html#L5422-L5433)) | Still contains **hardcoded `defaultQTargets` & `defaultFy26Q4`** (`919324`, `7306177`, etc.) inside the function body, violating the zero-hardcoded-data policy. | Shows stale/hardcoded targets & FY26 Q4 figures when `systemTargets` is empty. |
| **3** | 🔴 **High** | **Margin KPI Double-Counting Risk**<br>`updatePipelineKPIs()`<br>([index.html:7019-7180](file:///c:/Users/kumarsl/OneDrive%20-%20Noventiq%20Holdings%20PLC/Desktop/Piepline%20tracking/src/client/index.html#L7019-L7180)) | `totalGP` sums **all** deals in `filteredPipeline` (including `Won`, `Lost`, `Cancelled`, and past-month deals), and then `combinedGP = actualGP + totalGP` adds `actualGP` on top. | When Actuals are uploaded and `All Statuses` / `FY27` is selected, past-month & `Won` deals get counted in both `actualGP` and `totalGP`, and `Lost` deals inflate `Pipeline`. |
| **4** | 🟠 **Medium** | **AM Revenue Quota Magic Multiplier**<br>`updatePipelineKPIs()`<br>([index.html:7051](file:///c:/Users/kumarsl/OneDrive%20-%20Noventiq%20Holdings%20PLC/Desktop/Piepline%20tracking/src/client/index.html#L7051)) | Computes an AM's Revenue Target as `Math.round(amTargetGP * 9.078)` (hardcoded `9.078` ratio) instead of `0` or an actual configured AM Revenue Target. | Produces an artificial Revenue Target for individual AMs. |
| **5** | 🟠 **Medium** | **Inline Edit vs `d.stage` Drift in Charts**<br>`renderPipelineCharts()` & `renderQuarterlyForecastMatrix()`<br>([index.html:5445, 8813, 8880, 9047](file:///c:/Users/kumarsl/OneDrive%20-%20Noventiq%20Holdings%20PLC/Desktop/Piepline%20tracking/src/client/index.html#L5445)) | Checks **only** `i.stage` (not `i.commitmentLevel || i.stage`) when bucketing `Committed`, `At Risk`, `Upside`, `Uncommitted`, and does **not** exclude `Won`/`Lost`/`Cancelled`. | If a deal has `commitmentLevel` updated or `status = Lost/Cancelled`, `Executive Overview` tables can disagree with `Sales Cockpit`. |
| **6** | 🟠 **Medium** | **Multi-Team Selection in `Sales Cockpit`**<br>`getActiveTopFilterScope()`<br>([executive-cockpit.js:116-140](file:///c:/Users/kumarsl/OneDrive%20-%20Noventiq%20Holdings%20PLC/Desktop/Piepline%20tracking/src/client/js/executive-cockpit.js#L116-L140)) | If **2 teams** are checked (e.g., `Eddie` + `Lily`) or **multiple AMs** are checked, `resolveTargetsAndActuals()` falls back to **Country Total** instead of summing those 2 teams'/AMs' targets & actuals (`updatePipelineKPIs` does sum multi-team targets/actuals). | Target/Actuals won't match the 2-team filter if a user selects 2 out of 3 teams. |
| **7** | 🟡 **Low** | **Hardcoded Amirul Sublabel Hint**<br>`renderPipelineCharts()`<br>([index.html:8529-8530](file:///c:/Users/kumarsl/OneDrive%20-%20Noventiq%20Holdings%20PLC/Desktop/Piepline%20tracking/src/client/index.html#L8529-L8530)) | Contains hardcoded `const isAmirul = activeAM.toLowerCase().includes('amirul'); const quotaHint = isAmirul ? ' (Dec Quota: $151,069)' : '';`. | Hardcoded user-specific string in chart subtitle. |
| **8** | 🟡 **Low** | **Donut 1 `Cloud` vs `AWS` Check Order & `Closed`/`Lost` Inclusion**<br>`renderPipelineCharts()`<br>([index.html:8258-8450](file:///c:/Users/kumarsl/OneDrive%20-%20Noventiq%20Holdings%20PLC/Desktop/Piepline%20tracking/src/client/index.html#L8258-L8450)) | Donut charts iterate all `filteredPipeline` including `Lost`/`Cancelled` deals unless filtered out in Status dropdown; `Combo Chart` (`Actual` vs `Forecast`) also needs consistent `Won`/`Lost` exclusion parity with `Overall Number`. | Minor variance if `Lost`/`Cancelled` deals exist in `All Statuses`. |

---

## Part 3 — Recommended Next Step (Awaiting Your Approval)

Once you review this report, please confirm which of the **8 findings** you want fixed (or **"fix all 8"**), and we will implement them cleanly and verify every calculation with unit tests.
