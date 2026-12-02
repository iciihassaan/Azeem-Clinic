# Ultrasound Reporting & Management System

## Run (no npm install needed)
Requires Node.js 22.13 or newer. On Windows double-click **Start-App.bat** (opens the browser and starts the server; keep its window open).
Or run `node server.js` and open http://localhost:3000. Always use the http://localhost:3000 address; opening index.html directly shows "Cannot reach the server".

## Default login
Username `admin`, password `ms 1234`. A warning bar stays on every screen until the password is changed
(Settings > My account > Change password, minimum 6 characters). Set a different first-run password with `ADMIN_PASSWORD=yourpassword node server.js`.

## Accounts (Settings)
- My account: display name, and the name / qualifications / designation printed in the signature block of reports you finalize (empty = clinic defaults).
- Admin: add users, reset passwords (user must change it at next sign-in), change roles, disable/enable accounts. At least one active admin is always kept.
- Forgot the admin password: close the app, double-click **Reset-Password.bat**.

## Windows files
Start-App.bat, Backup-Now.bat, Restore-Backup.bat (lists backups, then restores the one you type), Reset-Password.bat.

## Settings (environment variables)
- PORT (default 3000), DATA_DIR (default ./data), HTTPS=1 (adds the Secure cookie flag; use behind HTTPS)

## Roles
- admin: everything, plus users, clinic details, backups, activity log
- doctor: patients, reports, impressions
- receptionist: patients only (cannot see or write reports)

## Data and backups
- Everything is in `data/clinic.db` (SQLite: users, sessions, patients, reports, kv, audit, backups).
- Automatic backup every 24 hours into `data/backups/` (last 30 kept), plus "Back up now" in Settings. Failures are logged in red.
- Restore: stop the server, copy a file from `data/backups/` over `data/clinic.db` (delete `clinic.db-wal` and `clinic.db-shm` if present), start the server.
- Copy `data/backups/` to another drive or cloud folder regularly. A backup on the same disk does not protect against disk failure.

## Safety rules enforced by the server
- Finalized reports cannot be edited; the only allowed change is final > superseded when a new revision is created.
- Passwords are hashed (scrypt); sessions are HttpOnly cookies, 8 hour idle expiry; login is rate limited.
- All logins, saves, finalizations, backups and user changes are in the activity log.

## Not included yet
Pelvis/KUB/obstetric/thyroid templates, template editor, scan image attachments, patient delete, server-side speech service
(voice uses the browser's built-in recognition), data-at-rest encryption (use disk encryption such as BitLocker).

## Design
Interface follows the Nursing Vitals / Lab Report Station design system: white surfaces, navy and steel-blue palette,
left navigation rail, top bar with patient search, pill status badges, startup splash and sign-in card.
Printed report (public/index.html, `.sheet` styles) is separate from the app styling and prints on A4 only.

## Reporting module (Abdomen template)
- Every organ has its own numeric fields (decimals allowed, blank allowed, no negatives, units shown automatically) and choice fields.
- Per organ status: Normal / Abnormal / Not visualized / Not assessed. "Normal" only fills choice fields (e.g. Echotexture: Normal); measurements are never pre-filled. "Not assessed" sections are left out of the report.
- The report text is generated from the entered values and chosen findings; empty fields never appear. Each section's text can be edited by hand ("edited manually" badge, "Reset to auto").
- Reference ranges are blank by default. Enter the ranges your radiologist approves in Report templates; values outside them show a warning (no diagnosis is generated).
- Report templates (admin): edit sentences, units, ranges, options; add/remove fields and sections; duplicate a template; create a new template. Changes apply to new reports only. Finalized reports store their own wording.
- Saving checks for an existing report for the same patient, date and exam type. Finalized reports are changed only through a numbered amendment.
- Voice dictation: speech to text in the browser, then values and negative findings are proposed for review. Nothing is applied without confirmation, and conflicts with existing entries ask first.
- Lesions: every place a lesion can be recorded (liver, spleen, pancreas, gall bladder, kidneys, bladder) opens a full description: type (cystic / solid / mixed / complex), echogenicity / texture, margins, shape, size (one or two dimensions), location (organ-specific suggestions, free text allowed), posterior acoustic features, vascularity, internal features and free text. Several lesions per organ can be described (Lesion 1, Lesion 2...). All option lists can be edited in Report templates. Stored templates from earlier versions are upgraded automatically.
