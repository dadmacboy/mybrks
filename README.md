# BM Battle Binder App v2.1

Workflow overhaul focused on field usability.

## Main changes
- Inventory is now a main navigation workflow, not buried inside a generic tab.
- Inventory has sub-workflows: Room Inventory, Building Inventory, Check-In/Check-Out, and Occupancy/Pay Review Triggers.
- Work orders remain a no-PII shadow-control log tied to the official QSRMax/USMCMax process.
- Commander/ISN brief calculates from current and completed work orders.
- Resident/Guest Binder has trash, recycling, bulk trash, police call, and photo/body-camera caution language.
- POCs, buildings, onboarding, references, PIN lock, and full backup/export remain available.

## Data
This version uses local browser storage key `bmBinderApp.v2` and attempts to migrate records from the earlier `bmBinderApp.v1` key in the same browser.

## Privacy
Do not store resident names, SSNs, pay data, medical details, discipline allegations, CAC/DBIDS details, or sensitive security information.


Version check: v2.1 shows a visible v2.1 badge and Inventory as a main left navigation workflow.
