# Bendre Computer Typing Institute — Website

Static front end (HTML/CSS/JS) + Supabase (PostgreSQL, Auth, Storage). Deploys free to Cloudflare Pages.
No build step. Everything the administrator edits lives in the database, so changes go live without redeploying.

## What's inside

| Path | Purpose |
|---|---|
| `index.html`, `about.html`, `courses.html`, `gallery.html`, `admissions.html`, `contact.html`, `404.html` | Public website |
| `admin/` | Staff dashboard (`/admin/`) — now also Students, Fees, Attendance, Study Material, Assignments, Certificates |
| `student/` | **Student portal** (`/student/`) |
| `schema-students.sql` | **Student module** tables, security rules, storage (run after `schema.sql`) |
| `supabase/functions/student-auth/` | **Edge Function** that creates / resets student passwords |
| `assets/js/certificate.js` | Certificate generator (A4 landscape PDF/PNG) |
| `schema.sql` | Tables, relationships, security rules, storage bucket, seed data |
| `assets/js/config.js` | **The only file you must edit** (Supabase URL + anon key) |
| `robots.txt`, `sitemap.xml`, `_headers` | SEO and security headers |

Database: `courses` ← `batches` ← `gallery_photos` (a batch belongs to a course; a photo belongs to a batch), plus `admission_enquiries`, `admin_users`, `website_settings`.

## 1. Create the Supabase project (≈10 min)

1. Sign up at supabase.com → **New project** (choose a region close to India, e.g. Mumbai/Singapore).
2. **SQL Editor → New query** → paste all of `schema.sql` → **Run**. This creates the tables, security rules, the `gallery` storage bucket and the institute's address/phone/email.
3. **Authentication → Users → Add user** → create the administrator login (email + strong password; tick *Auto Confirm*).
4. Back in the SQL Editor run this once to make that user an admin (change the email if different):

   ```sql
   insert into public.admin_users (user_id, full_name, role)
   select id, 'Institute Admin', 'admin' from auth.users where email = 'bendregajanan81@gmail.com'
   on conflict (user_id) do update set role = 'admin';
   ```
5. **Project Settings → API** → copy the **Project URL** and the **anon public** key into `assets/js/config.js`.
   Never use the `service_role` key anywhere in this site.
6. **Authentication → Providers → Email** → turn **off** "Allow new users to sign up" so nobody else can create accounts.

Roles: `admin` can do everything (including Contact Information, Website Content, SEO). `staff` can manage courses, batches, gallery and enquiries. To add staff, create the user in Authentication, then insert a row into `admin_users` with `role = 'staff'`.

## 2. Deploy to Cloudflare Pages

1. Put this folder in a GitHub repository (or use **Direct Upload** in Cloudflare Pages and drag the folder in).
2. Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to Git** → pick the repo.
3. Build command: *(leave empty)* · Build output directory: `/` · Deploy.
4. Replace `YOUR-SITE.pages.dev` in `robots.txt` and `sitemap.xml` with the real domain (and add `<link rel="canonical">`/Open Graph image later if wanted).
5. Optional: add a custom domain under the Pages project → **Custom domains**.

## 3. First-time content checklist (in `/admin/`)

1. **Courses** — the four example courses are seeded as **Draft**, so nothing invented appears publicly. Edit each to match what you really teach (duration, eligibility, fee, image), delete any you don't offer, then **Publish**.
2. **Batches** → create real batches (month, course, cover photo) → **Photos** to upload pictures → **Publish**.
3. **Contact Information** — check address/phone/WhatsApp; add opening hours. The WhatsApp number was set to `919689418627` (the phone number you gave) — change it if the WhatsApp number differs.
4. **Website Content** — add About text (vision, mission, teaching approach, learning environment) and, if you have one, a real classroom photo for the homepage banner.
5. **SEO Settings** — adjust the homepage title/description.

## How the main features work

- **Photo upload**: JPG/PNG/WebP, max 15 MB each, many at once. Each photo is resized in the browser (max 1800 px) and a 520 px thumbnail is generated; progress is shown per batch of files. Captions save on blur, photos can be dragged (or use ← →) to reorder, replaced, or deleted. *Preview gallery* shows the batch before you publish.
- **Enquiries**: visitors submit through a validated database function (no direct table access). It checks the Indian mobile number server-side, creates a reference like `BCTI-261101-0001`, and ignores an identical resubmission within 10 minutes. The admin can search, filter by course/status/date, set status, add notes, open WhatsApp, and export CSV (opens in Excel).
- **Security**: Row Level Security — visitors can only read published content; only listed staff can write; enquiries are never readable by the public.

## Notes and limits

- A published batch whose course is unpublished still shows, but without a course name.
- Forgotten admin password: reset it in Supabase → Authentication → Users.
- The homepage keyboard/speed gauge is a labelled decorative animation, not a statistic. No testimonials, numbers or achievements are fabricated.
- This code was syntax-checked but could not be tested against a live Supabase project here. After setup, test: submit an enquiry, create a course, upload photos, publish a batch, and view it on the public gallery.


---

# Student module (fees, student login, attendance, study material, assignments, certificates)

## One-time setup (≈15 min)

1. **Database** — Supabase → SQL Editor → paste all of `schema-students.sql` → Run. (Run `schema.sql` first if you have not already.) Safe to re-run.
2. **Edge Function (needed to create / reset student passwords)** — passwords can only be set with Supabase's secret *service-role* key, which must never be placed in website code, so this one small function runs on Supabase's servers:
   - Supabase Dashboard → **Edge Functions → Deploy a new function → Via editor**, name it exactly `student-auth`, paste the contents of `supabase/functions/student-auth/index.ts`, **Deploy**.
   - Leave **“Verify JWT”** ON. No secrets to add — Supabase provides the keys to the function automatically.
   - (CLI alternative: `supabase functions deploy student-auth`.)
3. **Authentication → Providers → Email**: keep *“Allow new users to sign up”* **OFF** (students are created only by the admin). Email confirmation can stay as is — the function creates confirmed users.
4. Upload the updated site to GitHub / Cloudflare Pages as usual. Student login: `https://your-site/student/`.

## How it works

**Registration number.** When the Admissions form is submitted (it now asks for **date of birth** and a required **email**), a student record is created and a unique number is generated: `serial – last 4 digits of mobile – birth-year YY`, e.g. first student with mobile ending 7708 born 1998 → **`001-7708-98`**. It is shown to the student on the success screen. The same person submitting twice (same mobile + date of birth) gets the same number; an email already in use is rejected. Serial numbers continue past 999 (`1000-…`). Walk-in students: *Admin → Students → + Add student*.

**Admin → Admission Enquiries → Finalize Admission.** Every enquiry has three buttons: **Finalize Admission** (creates / activates the student in *Students* with all details from the enquiry, generates the registration number if needed, enrols the student in the course they enquired about with that course's fee, and marks the enquiry *Admission Confirmed*), **WhatsApp**, and **Delete Enquiry**. Above the table, tick **Select all** (or tick rows individually) and press **Bulk Finalize Admission** to register everyone selected in one go; a summary lists who was registered and who needs attention. Enquiries submitted *before* the date-of-birth field existed (and website contact messages) have no date of birth, so they are skipped in bulk — use their own *Finalize Admission* button, which asks for the date of birth (and email) first. Finalizing twice is harmless. **Delete Enquiry** removes the enquiry completely; if that person was never admitted (no course, no login, no payments) their auto-created student record is deleted too, while an already-admitted student keeps their record. After finalizing, use *Students → Create login* to give them portal access.

**Admin → Students.** Search, open a student, edit details, **Create login / Reset password** (login ID = the student's email; leave the password blank to auto-generate, then copy it or send it on WhatsApp — it is shown once). Enrol the student in courses with the agreed fee.

**Admin → Fees.** Per-enrolment fee, payments (Cash / UPI / Bank / Cheque / Card), automatic receipt numbers (`RCPT-26-00001`), printable receipt, outstanding balance, CSV export. Students never see fee data.

**Admin → Attendance.** Choose course + date, mark Present / Absent / Leave (or *All present*), Save. Re-saving the same date updates it. Students see it read-only.

**Admin → Study Material.** Upload PDFs (also Word/Excel/PowerPoint/ZIP, up to 25 MB) per course; edit, replace the file, hide or delete at any time. A student only sees and downloads material for the courses they are enrolled in (enforced by the database, not just the screen) — e.g. a Tally student never sees Advanced Excel files.

**Admin → Assignments.** Create a task with due date for a course; open **Submissions** to see who submitted (late ones are flagged), open their files, give marks + feedback, mark Reviewed. Students see Pending / Overdue / Submitted / Reviewed on their dashboard.

**Admin → Certificates.** When a student finishes: *Complete & certify* → pick completion date and optional grade → the certificate number (`BCTI/2026/0001`) is allocated and a landscape A4 PDF downloads immediately. It contains the logo, student name, registration number, course, duration, dates, grade, **the student's uploaded photo**, certificate number and the institute address from *Contact Information*. Download again any time (PDF or PNG). The student can also download it from their dashboard.

**Student portal** (`/student/`): left menu — Dashboard (active / completed courses, certificates, pending tasks), Attendance, Study Material, Assignments, Settings (about me, KYC details, **photo upload** — used on the certificate — and change password), Log out.

## Good to know

- Student name, date of birth, mobile and registration number are locked for students (they appear on certificates); the admin can correct the name/email. Mobile and DOB cannot change because the registration number is derived from them.
- A student photo is needed before the certificate looks complete — the admin screens warn when it is missing.
- The Admissions form creates a student record immediately (as you requested), so a spam submission would create a record too: delete it from *Students*. No login exists until you create one.
- Fees are visible to every staff user. To restrict fees to the `admin` role only, change `public.is_staff()` to `public.is_admin()` in the `fp_staff` policy.
- Deleting a student removes their records but not their login account; remove it in Supabase → Authentication → Users if needed.
- Fonts for the certificate (Fraunces, Figtree, Dancing Script) load from Google Fonts; if the visitor is offline the certificate falls back to system fonts.

## Update v5 — spam guard, certificate guard, My Fees, faster attendance
1. Run **schema-update-v5.sql** once in the Supabase SQL Editor (safe to re-run).
2. Upload the changed files: `assets/js/forms.js`, `admin/admin-students.js`, `student/student.js`.
- Public forms: hidden spam trap + server limits (5 enquiries per mobile per day, 60 per 10 minutes overall).
- Certificates: warns about a pending fee balance (tick "Issue anyway" to override); blocks future / pre-start completion dates.
- Student portal: new read-only **My Fees** page (fees, paid, balance, receipts).
- Attendance: a new date starts with everyone Present — change only the absentees; All present / All absent buttons, live counts, warning for unmarked students.

## Update v6 — dashboard redesign (cosmetic only)
Upload: `assets/css/dash-ui.css` (new), `assets/js/dash-ui.js` (new), `admin/index.html`, `student/index.html`, `admin/admin.js`, `student/student.js`. No SQL needed.

## Update v7 — Notification centre (bell)
1. Run **schema-update-v7.sql** once in the Supabase SQL Editor (safe to re-run).
2. Upload: `assets/css/notify-ui.css`, `assets/js/notify-ui.js`, `assets/js/dash-ui.js`, `admin/index.html`, `student/index.html`, `admin/admin.js`, `admin/admin-students.js`, `student/student.js`.
- Admin bell: photo / contact / address / profile / password changes and assignment submissions by students. Admin menu → **Notifications** sends reminders to one, many, all or a course.
- Student bell: new assignment, study material uploaded/updated, payment received, certificate ready, and messages from the institute.

## v8 – Security hardening
Run order after uploading the files:
1. **Supabase SQL Editor** → run `schema-update-v8-security.sql` (generic admission error, inactive students blocked, 60-upload cap per student, staff 2FA enforcement).
2. **Edge Functions** → redeploy `student-auth` (staff 2FA check, "must change password" flag) and deploy `form-gate` (CAPTCHA check). Set secret `TURNSTILE_SECRET_KEY`.
3. **CAPTCHA** → create a free Cloudflare Turnstile widget, paste its site key into `TURNSTILE_SITE_KEY` in `assets/js/config.js`, test the contact and admission forms, and only then run `schema-captcha-enable.sql` (it closes the direct form RPCs). Leaving the key empty keeps forms working as before.
4. **Staff 2FA** → Supabase → Authentication → Multi-Factor: enable TOTP. Then each staff member opens Admin Profile → "Two-factor sign-in" → Set up. Once enrolled, the code is required at sign-in.
5. **Students** created by the institute are asked to choose their own password at first login.
6. supabase-js is now self-hosted (`assets/js/vendor/supabase.js`, v2.118.0).
7. Every page carries a Content-Security-Policy meta tag. If you edit an inline `<script>` in a page, its hash in that page's CSP must be regenerated (or move the code to a .js file).

## v9 – Monthly Attendance Register (Muster)
* **Admin → Attendance** now opens the **Monthly muster**: pick course + month, see every date of the month for every active student, click a cell to cycle Present → Absent → Leave → Not marked, then **Save Attendance** once. The old day-by-day screen is kept under the **Daily entry** tab.
* Data stays in the existing `attendance` table (unique per student + course + date). Saving only upserts the cells you changed; a cell set back to "Not marked" deletes just that day's record. Other months/dates are never touched. Future dates are locked; Sundays and holidays are shaded and never filled automatically.
* Bulk buttons are scoped: "Apply to → One date" (default) or "Unmarked cells, whole month" (skips Sundays, holidays, future dates, and anything already marked).
* Attendance % = Present ÷ (Present + Absent + Leave), the same formula as the student portal. Unmarked days are not counted.
* Exports: Excel (.xls), Print / PDF (A4 landscape, repeated header, page numbers; choose "Save as PDF" in the print dialog). Copy List copies the register as tab-separated text.
* **Optional SQL:** `schema-update-v9-muster.sql` adds two new tables (`attendance_remarks`, `attendance_holidays`) for the Remarks column and Set-holidays. Nothing existing is changed. Without it the muster works and those two features stay disabled.
* Student portal is unchanged: students already see their attendance month-wise with Present/Absent/Leave and percentage (read-only).

## v10 – About Institute page (admin-managed)
* `about.html` has new sections: hero with 1991 vs 2026 visual, our story, interactive 35-year timeline, courses grid with the GCC-TBC flagship card, numbers banner (animated counters), leadership and instructors, recognitions strip and a bottom admission banner. The earlier Vision / Mission / Teaching / Environment texts (Admin → Website Content) still appear on the page.
* **Admin → About Page** (administrators only) edits all of it: texts, timeline, courses, numbers, people with photos, recognitions, banner. Content is stored as one JSON entry (`about_page`) in the existing `website_settings` table — **no SQL needed**. Photos go to the existing `gallery` storage bucket (`about/` folder).
* Suggested starting text comes from `assets/js/about-defaults.js` until you save your own. Sections with no content (staff, certified-student count, pass rate) are hidden on the public page rather than showing placeholders. Add them in the admin only with figures you can verify.
* New files: `assets/css/about-page.css`, `assets/js/about-defaults.js`, `assets/js/about-page.js`, `admin/admin-about.js`. The CSP in `about.html` was regenerated for the new script layout.

## v12 – Admin-only fee receipts with automatic PAID stamp
1. Supabase → SQL Editor → run `schema-update-v10-receipts.sql` (after `schema-update-v8-security.sql`; safe to re-run).
2. Upload the changed files: `admin/admin-receipts.js`, `admin/admin-students.js`, `admin/index.html`, `assets/fonts/*`, `assets/img/paid-stamp.png`.
3. Admin → Students → open a student → Record payment → the receipt opens (View / Print / PDF). Receipt No. shows 001, 002… (running serial); GR No. = student registration number.
4. PAID stamp appears only when the server-computed pending balance is 0 and the payment is not reversed. It cannot be set manually.
5. Mistakes: use **Reverse** (reason required). The original is kept; a linked negative "REV-" entry is added and an audit row is written.
6. Receipts, reversal and the audit log are admin-only (database functions + RLS). Staff keep the old basic receipt; students see My Fees read-only.
7. Optional: to restart numbering at 001 after test payments, remove the test payments and run `alter sequence public.receipt_seq restart with 1;`

## v13 – Multi-branch upgrade (Wadgaonsheri + Manjari Khurd)

### What it adds
- `branches` table (WGN = Wadgaonsheri, MKH = Manjari Khurd), branch selector in the admin menu, **Branch Dashboard**, **Reports & Export** (CSV), **Branches & Staff** (owner only: branches, staff access, legacy mapping, unassigned enquiries, audit log).
- `branch_id` on students, enrolments, payments, attendance, batches and enquiries. Branch rules are enforced **in the database** (RLS + guard triggers), not only in the browser.
- Branch-wise receipt numbers, e.g. `WGN/2026-27/00001` (printed as No. 001). Old numbers such as `RCPT-26-00001` are untouched and stay valid. Numbering restarts every financial year (April) per branch.
- Receipts print the receipt's own branch address. Manjari Khurd keeps the original wording; other branches print the address saved in Branches & Staff (add the phone number there).
- Website: both branch addresses on the Contact page and footer, optional "Preferred Branch" on the enquiry and admission forms (only a hint; staff assign the real branch).

### Install order (Supabase → SQL Editor)
1. Take a backup first (Supabase → Database → Backups, or export the tables). The free plan has no automatic backups.
2. Make sure these have already been run: schema, schema-students, v5, v7, v8-security, v9-muster, v10-receipts.
3. Run `schema-update-v11-branches.sql` (safe to run again).
4. Upload the changed files to GitHub (admin/admin-branches.js, admin/admin-students.js, admin/admin-receipts.js, admin/index.html, contact.html, admissions.html, assets/js/branches-public.js).
5. Sign in as the owner → **Branches & Staff**.

### Legacy records (important)
Everything created before v11 is **Unmapped**. Nothing is guessed. Until you map them, only all-branch users (the owner and existing staff) can see them, and **new fees cannot be posted against an unmapped enrolment**.
1. Branches & Staff → *Legacy records* → choose the branch → leave the student list empty to map all, or pick students → Map. Students, their enrolments, payments and attendance move together. Receipt numbers do not change.
2. Website enquiries with no branch appear under *Unassigned enquiries*; assign them there. Enquiries a visitor sent with a preferred branch can also be claimed by that branch's staff.

### Staff access
Existing staff and admins keep **all-branch** access (nothing changes for them). To restrict someone: Branches & Staff → Edit access.
| Role | Can do |
|---|---|
| Owner (admin, all branches) | everything, all branches, staff access, mapping, audit log |
| Branch admin | everything in own branch incl. receipts, reversals, reports, audit log of own branch |
| Accountant | fees, receipts, reversals, financial reports |
| Reception | admissions, students, attendance, take payments, print receipts; no reversals, no financial reports |
| Teacher | students and attendance of own branch; no fee data |
Creating a login is unchanged: add the user in Supabase Authentication and a row in `admin_users`, then set access here.

### Using it
- Pick a branch in the menu. **All branches** is view-only: admissions and payments need one branch selected.
- A student registered in one branch can be enrolled in another: Branch Dashboard → *Find a student across branches* → Enrol. The student keeps one profile and registration number; each enrolment and payment belongs to the branch that took it.
- Payments cannot be deleted (except by the owner, which is logged). Use **Reverse**; an identical payment saved within 60 seconds is blocked as a duplicate.

### Rollback
See the notes at the end of `schema-update-v11-branches.sql`. The new columns and tables are harmless if left in place.

### Known limits
- Overview cards on the first admin screen are still institute-wide.
- Overdue amounts are not shown because the system stores no fee due dates.
- Test status: the SQL was tested on a scratch PostgreSQL copy and the screens in a headless browser with a mock database. Run the checklist below on your real project before relying on it.

### Live checklist (please run once on your Supabase)
1. Create two test staff: one Reception in MKH, one Branch admin in WGN. 2. As each, confirm you only see your branch's students, payments, enquiries and attendance. 3. Take a payment in each branch and check the receipt number prefix (MKH/…, WGN/…). 4. Try posting in *All branches* (must be refused). 5. Reverse a payment as Branch admin; as Reception the Reverse button must be missing. 6. Student portal: sign in and confirm My Fees and attendance still work.

## v14 – Security hardening (no change to existing screens)
What changed
1. **Two-step reminder** (`admin/admin-security.js`): administrators, branch admins and accountants without two-step verification see a dismissible note with a "Set up now" button (opens Admin Profile). It never blocks sign-in.
2. **CORS lock for the two edge functions** (`supabase/functions/form-gate` and `student-auth`): optional. Redeploy both functions, then in Supabase → Edge Functions → Secrets add `ALLOWED_ORIGINS` = `https://sdtax01.github.io` (add your own domain too, comma-separated, if you have one). If the secret is not added, behaviour is exactly as before.
3. **Gallery bucket limits** (`schema-update-v12-hardening.sql`): run once in the SQL Editor. Gallery uploads are then limited to JPG/PNG/WebP up to 8 MB by the database itself. Safe to re-run; undo line is in the file.

Please check in the Supabase dashboard (cannot be done from code)
- Authentication → Rate limits: keep sign-in limits enabled (defaults are fine).
- Authentication → Password: minimum length 8 or more; enable leaked-password protection if your plan offers it.
- Authentication → MFA: TOTP enabled.
- Database → Backups: the free plan has none, so export your data regularly (Table editor → Export, or `pg_dump`).
- Every owner/admin: Admin → Profile → turn on two-step verification.

Good to know
- `_headers` is only used by Cloudflare Pages / Netlify. On GitHub Pages those headers (e.g. framing protection) are not applied; the page-level security policy inside each HTML file still works. Moving to Cloudflare Pages would add them.
- The bundled Supabase library (`assets/js/vendor/supabase.js`) is 2.118.0 while 2.120.0 exists. It was deliberately **not** swapped, because a library replacement touches every page. If you want it updated, ask for it as a separate, fully re-tested change.

## v15 – MCQ Examination & Result Management
New, self-contained module. Existing screens and logic are unchanged; the student portal only gained a tiny optional hook (`window.BCTI_STUDENT_EXT`).

**Install (in this order)**
1. Supabase → SQL Editor → run `schema-update-v13-mcq.sql` (after v11). Safe to re-run. It creates 6 tables, indexes, constraints, RLS policies, functions and permissions; it touches no existing table.
2. Upload the changed files: `schema-update-v13-mcq.sql`, `assets/css/mcq.css`, `admin/admin-mcq.js`, `admin/index.html`, `student/student-mcq.js`, `student/student.js`, `student/index.html`, README.
3. Hard-refresh (Ctrl+F5) the admin and student pages.

**Admin → “MCQ Tests”**: New test (title, description, subject, course, branch, duration, available from/until, passing marks and/or %, one or several attempts). Total marks are added up automatically. Add / edit / delete / reorder questions (A–D, one correct answer, marks, optional negative marks, optional explanation). Upload many questions from a CSV (use the “CSV template” button; in Excel choose *Save as → CSV*). Preview, Publish, Unpublish, Close.
**Admin → “MCQ Results”**: pick a test → submissions with automatic marks; “View / mark” shows every answer and lets you override marks per question (totals, %, Pass/Fail recalculate on the server) and add remarks; Declare all / selected, Withdraw, Export CSV, Change log.
**Student → “MCQ Test” and “Results”**: take published tests (timer, question palette, change answers until Submit, confirmation, auto-submit when time ends, locked after submit). Marks and correct answers appear only after the institute declares the result.

**Security**: students have no direct access to the question tables; the answer key sits in a separate staff-only table and is sent to a student only after declaration. Timing is checked on the server, one open attempt per student per test, attempts limited by the test setting. Only administrators, branch admins and teachers of the test’s branch can manage tests (database enforced). No service-role key is used anywhere in the browser.

**Behaviour notes**: editing a question’s key/marks after students attempted re-marks everyone (manual overrides are kept) and flags declared results “Revised”. A test with attempts cannot be deleted — close it instead. Unanswered = 0 marks; negative marks apply only to wrong answers.
