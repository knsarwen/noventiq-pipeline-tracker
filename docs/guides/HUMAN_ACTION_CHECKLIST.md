# HUMAN ACTION CHECKLIST
## Noventiq Malaysia Pipeline Tracker App

| Checkpoint ID | Action Item | Owner | Dependency | Status |
| :--- | :--- | :---: | :--- | :---: |
| **CHK-01** | Submit IT Helpdesk ticket for Entra ID App & Azure Resource Group | Project Owner | Ticket template | ✅ **DONE (Email Sent)** |
| **CHK-02** | Create private GitHub repository (`noventiq-pipeline-tracker`) | Project Owner | GitHub account | ⏳ **ACTION READY (Kumrasen)** |
| **CHK-03** | Receive Entra ID Client ID & Tenant ID from Helpdesk | Corporate IT | CHK-01 | ⏳ PENDING IT |
| **CHK-04** | Confirm Contributor role on `rg-noventiq-pipelinetracker-prod` | Corporate IT | CHK-01 | ⏳ PENDING IT |
| **CHK-05** | Populate GitHub Repository Secrets (`AZURE_CLIENT_ID`, etc.) | Project Owner | CHK-02, CHK-03 | ⏳ PENDING IT |
| **CHK-06** | Authorize Azure Bicep infrastructure deployment | Project Owner | CHK-04 | ⏳ PENDING IT |
| **CHK-07** | Conduct UAT with Team Leaders (Eddie, Lily, Edwin) | Project Owner | Milestone M6 | ⏳ PENDING M6 |
| **CHK-08** | Formal sign-off for Production Go-Live | Project Owner | Gate 6 passed | ⏳ PENDING GATE 7 |
