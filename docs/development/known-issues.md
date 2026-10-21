# KNOWN ISSUES & TECHNICAL DEBT REGISTER
## Noventiq Malaysia Pipeline Tracker App

| Issue ID | Component | Severity | Description | Status / Workaround |
| :--- | :--- | :---: | :--- | :--- |
| **KI-001** | Data Table (Client) | Low | In offline mode, edits update the in-memory array but do not persist across hard browser reloads. | Will be resolved in Milestone M3 upon Azure SQL backend API connection. |
| **KI-002** | Azure SQL Serverless | Medium | First query after 60+ minutes of inactivity experiences a 15–30 second cold-start pause. | Implemented retry logic with exponential backoff; recommended setting auto-pause delay to 120 mins during working hours. |
| **KI-003** | Competitor File Headers | Low | Some legacy competitor files use varying header names (e.g. `End Date` vs `Expiry Date`). | Added flexible schema alias mapping in the ingestion transformer. |
