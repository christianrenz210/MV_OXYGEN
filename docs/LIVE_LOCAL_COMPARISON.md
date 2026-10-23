# Live and local comparison — 2026-10-22

Compared `https://mv-oxygen-trading.pages.dev/` with
`C:\Users\chris\Downloads\MV_OXYGEN`.

## Findings

- **The existing localhost:8000 server points to a different, older project:**
  `C:\Users\chris\MV_OXYGEN`, commit
  `1d1e997dd4a1f8c39f274420a9cf495a00c5a814` (October 19). Its asset manifest was
  also built October 19. Its rider dashboard and welcome page differ, and its
  admin staff page is missing. That copy has uncommitted work and was not changed.
- The current Downloads project was initially checked separately on port 8001.
  After the user requested that the usual localhost serve the updated copy, the
  old server was stopped and the Downloads project was started at
  **`http://127.0.0.1:8000`**. The temporary port 8001 server was stopped.
- Local HEAD and GitHub `main` both point to
  `c7b6e5bce67b58b04c14a4287bf847c92fd8d9ab` (rider map sequence and fullscreen update).
- Both asset manifests contain 187 entries. All 187 public live assets were
  downloaded for comparison.
- **All 62 frontend page modules have equivalent code** after normalizing asset
  hashes, generated comments, and locally scoped minified variable names. This
  includes admin, authentication, cashier, customer, inventory, purchase orders,
  rentals, reports, rider, settings, staff, supplier, user, and public pages.
- Local HTTP checks cover `/`, `/login`, `/register`, `/privacy`, `/terms`,
  `/faq`, and `/contact` on the isolated port 8001, verifying the current build
  filename as well as the HTTP status and expected Inertia page.
- The local database has **8 pending migrations**, and schema inspection confirms
  missing tables, columns, and an index used by recent features.

The frontend updates are present in the Downloads copy, now served on port 8000.
For future starts, open the terminal in `C:\Users\chris\Downloads\MV_OXYGEN`.
Matching frontend code does not mean
that database records, uploaded images, integrations, or authenticated workflows
are identical. Live authenticated pages were not exercised with role accounts;
the live PHP deployment and database were not directly inspected.

## Database differences

The configured local database is `mv_oxygen_trading` on MariaDB 10.4.32. This is
different from the installed Laragon MySQL 8.4 distribution.

| Pending migration | Local schema finding |
| --- | --- |
| `2026_10_20_000001_add_start_selfie_to_cashier_shifts` | `cashier_shifts.start_selfie` missing |
| `2026_10_20_000002_add_payment_receipt_to_rental_requests` | `rental_requests.payment_receipt` missing |
| `2026_10_20_000003_make_user_phone_unique` | `users_phone_unique` index missing |
| `2026_10_20_000004_create_email_bounces_table` | `email_bounces` missing |
| `2026_10_20_000005_create_staff_tables` | `staff_profiles` and `staff_requirements` missing |
| `2026_10_20_000006_add_payment_review_to_rental_requests` | Payment verification/rejection/reviewer columns missing |
| `2026_10_20_000007_add_document_type_to_staff_requirements` | Staff requirements table and document-type column missing |
| `2026_10_21_000001_widen_users_google_avatar` | `google_avatar` is still `varchar(500)` |

No database import or migrations were performed, following the user's earlier
instruction to handle the database themselves.

After importing the intended database into Laragon and configuring `.env`, use
Laragon's PHP 8.3 terminal to inspect and apply the outstanding migrations:

```bat
php artisan config:clear
php artisan migrate:status
php artisan migrate
```

Back up the target database first: the phone uniqueness migration clears duplicate
phone values from later accounts while retaining the oldest account's value.
Migrations update the schema; they do not copy live records or uploaded images.

## Build differences

- The live application bundle uses `Laravel` as its browser-title suffix; local
  `.env` supplies `MV_OXYGEN`. This is an environment difference, not a missing page.
- The Windows build generated an invalid color value for the public header's
  `dark:bg-[#0a0a0a]/95` utility. Live CSS uses `#0a0a0af2`.
  The header now uses the explicit `dark:bg-[#0a0a0af2]` utility to preserve that
  same color across platforms.
- Different asset filenames alone do not establish different features. Shared
  bundle references and build-environment differences propagate new hashes.

After the header fix, `npm.cmd run build` passed. The generated application CSS
matches the live CSS exactly after accounting for the renamed header selector;
the invalid color is gone. Another 118 shared JavaScript chunks match after hash
normalization, with the header chunk differing by the intentional color-class
change.

Detailed local audit files are in the ignored `storage/app/live-site-audit/`
directory, including the downloaded live manifest/assets, `page-comparison.json`,
`local-routes.json`, and `migration-status.txt`.
