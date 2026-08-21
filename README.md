# Building Manager Battle Binder App v1.5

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
- One-button full backup and restore
- Two-hour backup reminder popup
- Local PIN lock and export PIN verification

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

Local checklist marks, issue tracker data, POCs, buildings, and settings are stored only in your browser localStorage under `bmBinderApp.v1`. Use One-Button Backup from the Dashboard or Settings to download a complete JSON backup. Use Restore Backup on the new computer/browser to import that file. The backup reminder can prompt every 2 hours while the app is open; if closed, it checks again when reopened.


## v1.3 additions

- Added POCs & Buildings section for local master data.
- Store ISN chain, command chain, duty phones, emails, locations, and notes.
- Store managed building number, camp/base, assigned unit, location description, grid/map reference, floors, rooms, POCs, and notes.
- Export POC directory and building master list on demand as TXT or CSV.
- Search now includes POCs and buildings.

Privacy: use work contacts and building data only. Do not store resident PII, medical details, disciplinary allegations, CAC/DBIDS data, or sensitive security information.


## v1.4 additions

- Added a prominent One-Button Backup on the Dashboard and Settings.
- Backup includes issue tracker, checklist marks, POCs, buildings, and settings.
- Added Restore Backup button for moving data to another computer/browser.
- Backup file includes metadata such as app version, export date, storage key, and record counts.
- Existing older JSON exports are still accepted by restore/import.

Recommended habit: export a backup after major updates to POCs/buildings, weekly, and before switching computers or browsers.


## v1.4 Backup reminder

- Added a prominent One-Button Full Backup on the Dashboard and Settings.
- Added Restore Backup for moving data to another computer/browser.
- Added a configurable backup reminder, defaulted to every 2 hours.
- Reminder behavior: the browser cannot silently save files on a schedule, so the app prompts you. When you approve, it downloads a full JSON backup.
- If the app/browser is closed, no background prompt runs; the reminder checks the next time the app is opened.


## v1.5 additions

- Added a local 4-digit PIN lock screen.
- Added manual Lock button in the top bar.
- Added configurable auto-lock after inactivity, default 15 minutes.
- Added PIN management under Settings: enable PIN, change PIN, disable PIN, and set auto-lock minutes.
- Added PIN verification before exporting data: full backup JSON, issue TXT, weekly snapshot TXT, POC/building TXT, POC CSV, and building CSV.
- Added PIN verification before restoring a backup when PIN is enabled.

Security note: this is a browser privacy lock, not full encryption. It prevents casual access through the app UI and protects export actions, but localStorage and downloaded JSON backups should still be protected with your device security and stored securely.
