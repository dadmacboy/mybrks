# Building Manager Battle Binder App v1.3

This is a personal offline-first electronic binder for the HPMS USMC Building Manager role.

## Open it now

Double-click `index.html` or open `BM_Battle_Binder_standalone.html`.

That works for:
- Search
- Quick reaction cards
- Binder tabs
- Checklists with per-checklist clear buttons
- No-PII local issue tracker
- Copy/email/export for individual issue records
- Weekly snapshot copy/email/export
- Commander brief builder
- Reference links

## Email behavior

The app does not silently send email. It prepares a manual `mailto:` draft using your default mail app. You review, add recipients, and send.

Each tracker record has:
- Copy
- Email
- TXT export
- Close
- Delete

The tracker also has:
- Copy Weekly Snapshot
- Prepare Weekly Email
- Export Weekly TXT

Each checklist also has its own Clear this checklist button, so you can reset Daily Walkthrough without wiping Typhoon Prep or Weekly Self-Audit.

## Important rules

- Use QSRMax/USMCMax or the approved local process as the official maintenance request system.
- This app does not replace Marine Corps, ISN, government, contract, or local SOP requirements.
- Do not store PII.
- Do not store resident names, phone numbers, personal emails, medical information, disciplinary allegations, CAC/DBIDS details, or sensitive photos.

## Install as a PWA

For install/offline service-worker behavior, the folder must be served over HTTPS or a local server. Free options:
- GitHub Pages
- Netlify
- Localhost server on your computer

## Data

Local checklist and issue tracker data are stored only in your browser localStorage under `bmBinderApp.v1`. Use Export JSON from Settings to back up your personal data.


## v1.3 additions

- Added POCs & Buildings section for local master data.
- Store ISN chain, command chain, duty phones, emails, locations, and notes.
- Store managed building number, camp/base, assigned unit, location description, grid/map reference, floors, rooms, POCs, and notes.
- Export POC directory and building master list on demand as TXT or CSV.
- Search now includes POCs and buildings.

Privacy: use work contacts and building data only. Do not store resident PII, medical details, disciplinary allegations, CAC/DBIDS data, or sensitive security information.
