# HUMAN SETUP GUIDE — STEP-BY-STEP WALKTHROUGH
## Noventiq Malaysia Pipeline Tracker App

This guide is written specifically for the **Human Project Owner (Kumrasen)**. It breaks down every manual action into simple, numbered steps.

> [!IMPORTANT]
> **Security Rule:** Never copy/paste passwords, client secrets, or private keys into chat messages. The instructions below show you how to store them safely in GitHub Secrets or Azure Key Vault.

---

## PART 1: ACTIONS SUBMITTED TO CORPORATE IT (CURRENTLY PENDING)

### Task IT-001: Microsoft Entra ID App Registration & Azure Resource Group Access
* **Who executes this:** Noventiq Corporate IT / Cloud Administrator
* **Current Status:** 🟡 **Ticket Sent by Kumrasen**
* **What it accomplishes:**
  1. Creates the identity registration needed for **Microsoft 365 Email Single Sign-On (SSO)**.
  2. Provisions an isolated Azure Resource Group (`rg-noventiq-pipelinetracker-prod`) where you have `Contributor` rights to create the database and web app.
* **Information to collect when IT responds:**
  - [ ] `AZURE_TENANT_ID` (Directory ID)
  - [ ] `AZURE_SUBSCRIPTION_ID` (Subscription ID)
  - [ ] `AZURE_CLIENT_ID` (Application ID)
  - [ ] `AZURE_CLIENT_SECRET` (Secret value — keep private!)
  - [ ] Confirmation that you have `Contributor` on `rg-noventiq-pipelinetracker-prod`

---

## PART 2: ACTIONS YOU CAN PERFORM IMMEDIATELY (NO IT BLOCKER)

### Task GH-001: Create Private GitHub Repository
* **Who executes this:** Project Owner (Kumrasen)
* **What it accomplishes:** Sets up the secure remote repository for code backup, team collaboration, and automated deployments.
* **Exact Website:** [https://github.com](https://github.com) (log in with your corporate GitHub account).
* **Step-by-step Navigation:**
  1. Click the **+** (plus) icon in the top-right corner of GitHub, then click **New repository**.
  2. Under **Repository name**, type: `noventiq-pipeline-tracker`
  3. Under **Description**, type: `Commercial Revenue & Pipeline Tracking Portal - Noventiq Malaysia`
  4. Select **Private** (Crucial: never make internal commercial code public).
  5. Under **Initialize this repository with:**
     - **Do NOT check** "Add a README file" (we already have our local baseline).
     - **Do NOT check** "Add .gitignore".
     - **Do NOT select** a license.
  6. Click the green button: **Create repository**.
  7. Copy the repository URL (e.g., `https://github.com/your-org/noventiq-pipeline-tracker.git`).
* **What to tell the AI Technical Lead:**
  - Let me know the repository URL. I will guide you to push the existing baseline cleanly.

---

## PART 3: ACTIONS TO PERFORM ONCE IT DELIVERS CREDENTIALS

### Task GH-002: Add Secrets to GitHub Repository
* **Who executes this:** Project Owner
* **What it accomplishes:** Allows GitHub Actions CI/CD to deploy to Azure securely without putting passwords in code.
* **Exact Navigation:**
  1. Open your GitHub repository in your browser.
  2. Click **Settings** (tab at the top right).
  3. In the left sidebar, click **Secrets and variables** $\rightarrow$ click **Actions**.
  4. Click the green button: **New repository secret**.
  5. Add each of the 4 secrets received from IT:
     - Name: `AZURE_CLIENT_ID` | Secret: *(paste value from IT)* $\rightarrow$ Click **Add secret**.
     - Name: `AZURE_TENANT_ID` | Secret: *(paste value from IT)* $\rightarrow$ Click **Add secret**.
     - Name: `AZURE_SUBSCRIPTION_ID` | Secret: *(paste value from IT)* $\rightarrow$ Click **Add secret**.
     - Name: `AZURE_CLIENT_SECRET` | Secret: *(paste value from IT)* $\rightarrow$ Click **Add secret**.
* **Verification:** You will see all 4 secret names listed with lock icons. The values remain hidden.

---

## PART 4: PRODUCTION READINESS ACTIONS (LATER PHASE)

### Task UAT-001: User Acceptance Testing with Sales Team Leaders
* **Who executes this:** Project Owner with Team Leaders (**Eddie**, **Lily**, **Edwin**).
* **What it accomplishes:** Validates that quota numbers, commit stages, inline editing, and competitor Excel uploads meet real-world sales operations requirements.
