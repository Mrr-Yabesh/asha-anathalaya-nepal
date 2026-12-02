# ASHA ANATHALAYA NEPAL — GitHub website rebuild

This is a static GitHub Pages frontend connected to the existing Supabase project:

- Project URL: `https://cscrvojwwmhieqextgze.supabase.co`
- Frontend uses the Supabase **publishable** key only.
- No Gmail verification flow and no public sign-up page.
- Username login is implemented by mapping usernames to internal Auth aliases (`username@asha-login.invalid`). The alias is not a real mailbox.
- Passwords are handled by Supabase Auth; they are never stored in an application table.
- Account creation and account status changes run through a protected Supabase Edge Function.

## Important deployment order

Do not upload real children's records until the test checklist below passes. Take a Supabase backup before applying a migration.

### 1. Preserve the current database

Do **not** run the original `ASHA_ANATHALAYA_ADMIN_VIEWER_DATABASE.sql` again. That file was an initial setup for a new/empty project. This package includes only the incremental migration:

`supabase/username_login_migration.sql`

Open Supabase Dashboard → SQL Editor → New query, paste the migration, and run it once. It adds profile fields and a private username mapping table; it does not drop or replace the existing records/tables.

### 2. Deploy the Edge Function

Create a Supabase Edge Function named `admin-users` and paste the contents of:

`supabase/functions/admin-users/index.ts`

Deploy it. In Edge Function secrets, ensure these are set by Supabase or configured securely:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (service-role secret; never place it in GitHub or frontend files)
- `BOOTSTRAP_ADMIN_UID` = the verified UUID of the existing Admin account. Previously supplied UID: `ae02c2af-f2ef-48aa-8422-587746593e11`. Verify it in Authentication → Users before setting this secret.

The service-role key is used only inside the server-side Edge Function. Never send it to ChatGPT or put it in `app.js`, GitHub, HTML, or screenshots.

### 3. One-time Admin username conversion

Before using the main login page, temporarily upload/open `bootstrap.html` from the website. It asks for the existing Admin's current Auth email and password, then signs in using the existing account and calls the protected bootstrap action. The Edge Function verifies both the active Admin profile and the exact allowlisted UID before changing that Auth user's email to the internal alias and adding the username mapping. The Auth user UUID and existing profile are preserved.

After successful conversion:

1. Sign out.
2. Remove `bootstrap.html` and `bootstrap.js` from the GitHub repository (they are one-time setup tools).
3. Open the main website and sign in using the chosen username and existing password.
4. Change the bootstrap secret / remove `BOOTSTRAP_ADMIN_UID` from Edge Function secrets after the successful conversion.

If bootstrap fails, do not repeatedly retry or create another Admin account. Stop and inspect the exact error first.

### 4. GitHub Pages upload

Upload the contents of this folder to the **root** of the repository `mrr-yabesh/asha-anathalaya-nepal` (not the enclosing folder itself). The root should contain:

- `index.html`
- `styles.css`
- `app.js`
- `README.md`
- `supabase/username_login_migration.sql`
- `supabase/functions/admin-users/index.ts`
- `bootstrap.html` and `bootstrap.js` temporarily, only for the one-time conversion

Enable GitHub Pages from the repository's main branch / root. Wait for deployment, then open:
`https://mrr-yabesh.github.io/asha-anathalaya-nepal/`

### 5. Create viewer accounts

Sign in as Admin → User accounts → Create account. Use a username, full name, role `viewer`, and a temporary password of at least 10 characters. Give credentials to that person privately. There is no email sent. Viewer accounts can read records and download permitted private files; database RLS prevents viewer writes.

The Edge Function also supports account reactivation/deactivation and password reset actions (`set-active`, `reset-password`). The current simple website screen provides account creation; the account management actions can be invoked from a future admin controls screen. Do not disable your own Admin account.

## Current implementation scope and limitations

Included in this build:
- Username/password sign-in using Supabase Auth.
- Existing Admin account conversion without creating a replacement account.
- Role-aware navigation and admin-only editing controls.
- Dashboard counts and recent child records.
- Child register create/update, status preservation, class assignment, CSV export.
- Class, institutional family group and staff register create/update.
- Private child-document upload and signed download, linked by child UUID.
- Admin profile display-name update and password change.
- Server-side viewer/admin account creation; private username mapping.

Not yet complete / not yet verified against your live database:
- Full transfer-history workflow and return/reactivation wizard.
- Batch ZIP downloads and Excel `.xlsx` exports (CSV is included for initial testing).
- Complete group membership history UI and household-family management screens.
- Editable dashboard poster/banner image manager.
- Full admin account list, disable/reactivate/reset controls in the interface.
- Audit log, backup/restore UI, and end-to-end production security testing.

Do not treat this package as production-ready for sensitive child data until those items are completed and the test checklist passes. The current UI is a working foundation, not a claim that every original requirement is finished.

## Test checklist (use dummy records only)

1. Existing Admin username login succeeds after bootstrap.
2. Admin can create one test Viewer account.
3. Viewer can sign in, view records and download a test document.
4. Viewer cannot create, update or delete database records or upload files.
5. Admin can create and edit a dummy child and class.
6. A private test document uploads and downloads through a signed URL.
7. Inactive accounts cannot read application data (sign out/in to test).
8. Check browser console and Supabase Logs for errors.

## Security notes

- Keep Supabase Row Level Security enabled on every app table.
- Keep both Storage buckets private.
- Never commit service-role keys, passwords, or real child documents.
- Do not enable public sign-ups.
- Use dummy data until access controls have been tested with separate Admin and Viewer accounts.
