# BM Battle Binder App v1.7

Personal electronic binder for USMC Building Manager operations.

## New in v1.7

- Font-size controls in the top bar: A− / A+.
- Display settings for font size and compact/comfortable density.
- Collapsible Quick Cards that show only the title until expanded.
- Commander / ISN brief now pulls from the tracker automatically:
  - current/open work orders
  - completed/closed work orders
  - average days to resolve completed items
  - items aged 14+ days
  - items aged 30+ days
  - open items by building and category
- Tracker now has a resolved/closed date field.
- Closing an issue stamps a closed date when missing.
- Full E-Binder print/save-PDF view.
- Full E-Binder TXT export.
- Full binder print/export asks for PIN when PIN is enabled.

## Privacy posture

This is a local personal tool. It does not replace QSRMax/USMCMax, ISN reporting, government systems, or local SOPs.

Do not store resident PII, medical information, disciplinary allegations, CAC/DBIDS information, sensitive security details, or room occupant rosters.

## Data storage

Data is stored in the browser using localStorage under:

`bmBinderApp.v1`

Use One-Button Full Backup to download a JSON backup file. Restore that file on another browser/computer to transfer data.

## Official system principle

QSRMax/USMCMax remains the primary official maintenance reporting process. This app is for personal tracking, SME preparation, checklists, commander/ISN brief preparation, and continuity.


## v1.7 update

- Made font controls obvious in the top bar and Dashboard.
- Added Dashboard display controls for Font −, Font +, and compact/comfortable spacing.
- Made Quick Cards more obviously collapsible with Expand all quick cards / Collapse all quick cards buttons and a visible Click to expand pill on each card.
