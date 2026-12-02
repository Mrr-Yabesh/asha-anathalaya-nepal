# ASHA ANATHALAYA NEPAL — GitHub Pages Website

## Included
- `index.html` — website entry point
- `config.js` — Supabase Project URL and browser publishable key
- `assets/style.css` — responsive layout
- `assets/app.js` — login, dashboard, records and file handling
- `supabase/ASHA_ANATHALAYA_ADMIN_VIEWER_DATABASE.sql` — saved database schema reference

## Upload to GitHub (Android or computer)
1. Open your repository: https://github.com/mrryabesh/asha-anathalaya-nepal
2. Upload the contents of this folder into the repository root (not the folder itself).
3. Keep the paths exactly as shown: `index.html`, `config.js`, `assets/style.css`, `assets/app.js`.
4. Commit the changes.
5. In GitHub, open Settings → Pages and confirm deployment from the `main` branch and `/ (root)`.

## Supabase requirements before real use
- This frontend is configured with the Project URL and publishable key supplied in the chat.
- The login accepts `admin-001` as a username alias. Supabase Auth still stores it as an email user: `admin-001@asha-anathalaya.org`.
- When creating the first admin in Supabase → Authentication → Users → Add user, use that exact email alias, set a temporary password, and enable **Auto Confirm User** if available. The email alias is only a login identity; it is not a mailbox and cannot receive email.
- Choose a temporary password privately in the Supabase dashboard, then change it after first successful login to a strong private password. Never put passwords in GitHub or SQL.
- The `profiles`, `classes`, `children`, `family_groups`, `household_families`, `staff`, `child_documents`, `group_memberships`, and `student_transfers` tables must exist in THIS Supabase project.
- The admin/viewer SQL file is a reference copy of the schema. Do not run it again if the tables and policies already exist in project `mjzlvcvyvcpdzhlkrlqq`.
- Create the first user under Supabase → Authentication → Users. Then add that user's UUID to `public.profiles` with role `admin`, as shown at the end of the SQL file.
- There is no public sign-up form. Create viewer accounts yourself in Supabase Auth and add a matching profile with role `viewer`.
- The database RLS policies must be active. Do not disable RLS.

## Security
- `sb_publishable_...` is designed for browser use. It is not a secret.
- The sign-in page performs a connection check and shows clearer network/authentication errors. It also tries a second CDN source if the primary Supabase JavaScript library cannot load.
- NEVER add a Supabase secret/service_role key, database password, or account password to GitHub.
- Child files are stored in private buckets and opened using short-lived signed URLs.
- Test with dummy records first. Do not upload real child documents until you have confirmed that the correct Supabase project, RLS rules, and admin account are working.

## Current scope
The starter includes sign-in, role-aware navigation, child register create/edit, class/group/household/staff records, private document upload/download, and CSV exports for children and staff.
It is a first connected build, not yet a complete production system. It does not yet include full profile/banner editing, bulk Excel `.xlsx` export, batch ZIP downloads, full transfer workflow screens, or a complete audit/backup interface. Those should be added and tested in later iterations.
