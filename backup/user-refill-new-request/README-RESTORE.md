# User-side "New Request" Refill Backup

Backup ng user-facing files na may **Refill** option sa "New Rental Request" /
"New Request" flows, bago pa maalis ang admin Refill page.

## Backup date
2026-09-05 (current working tree; git backup tag: `backup/refill-before-removal`,
commit `29cc1e6`)

## Contents
- `resources/js/pages/user/dashboard.tsx`  — user dashboard na may "New Rental Request" modal
  na may `<option value="refill">Refill</option>` (line ~579)
- `resources/js/pages/user/rentals/create.tsx` — user create request page na may
  Refill option + `availableTankTypes` refill logic (line ~200)
- `resources/js/pages/user/rentals/edit.tsx` — user edit request page na may
  Refill option + `availableTankTypes` refill logic (line ~223)
- `resources/js/pages/user/history.tsx` — may `last_refilled` type field
- `app/Http/Controllers/UserRentalController.php` — backend na tumatanggap ng
  `request_type` bilang `rental` o `refill` (validation + activity logs)

## Saan may refill (para sa future restoration / pag-alis)
- `user/dashboard.tsx`: `request_type` select — `<option value="refill">Refill</option>`
- `user/rentals/create.tsx` at `edit.tsx`: ganoon din + `request_type === 'refill'`
  na conditional para sa available tank types
- `UserRentalController.php`: `'request_type' => 'required|in:rental,refill'`
  (linya 176 at 733), at activity log text na may "refill"

## Paano i-restore
Kopyahin lang pabalik ang mga file:

    copy backup\user-refill-new-request\resources\js\pages\user\dashboard.tsx resources\js\pages\user\dashboard.tsx
    copy backup\user-refill-new-request\resources\js\pages\user\rentals\create.tsx resources\js\pages\user\rentals\create.tsx
    copy backup\user-refill-new-request\resources\js\pages\user\rentals\edit.tsx resources\js\pages\user\rentals\edit.tsx
    copy backup\user-refill-new-request\resources\js\pages\user\history.tsx resources\js\pages\user\history.tsx
    copy backup\user-refill-new-request\UserRentalController.php app\Http\Controllers\UserRentalController.php

Tapos i-rebuild:

    npm run build

## Tandaan
- Ang admin Refill page backup ay nasa `backup/refill-page/`.
- Kung tatanggalin ang Refill sa user side, kailangan i-sync ang `UserRentalController.php`
  validation (alisin ang `refill` sa `in:rental,refill`) para hindi mag-fail ang submit.