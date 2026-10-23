# Customer Refills

The existing **My Rentals > Refills** link opens `/user/refills`. Both GET and POST use the existing authenticated customer route group.

Apply `2026_10_23_000001_restore_customer_refill_requests.php` when deploying. It adds nullable `tank_types.content_price`, `tank_types.deposit_price`, and `rental_requests.source_rental_id`, and restores the MySQL `refill` request type. Existing records and rental routes remain intact. This migration has been applied to the local development database.

The migration imports the current configured content/deposit list once; unlisted types use their existing database rental rate and the current minimum deposit. After migration, this module reads and recalculates prices exclusively from `tank_types.content_price` and `tank_types.deposit_price`. Maintain these columns when changing prices or adding tank types. Missing prices disable the affected request option instead of silently charging zero. Other rental screens keep their existing pricing behavior.

- Only a customer's active, unreturned rental with a delivered original request and a rented physical cylinder qualifies. Multi-cylinder assignments and legacy single-cylinder records are supported.
- Explicit `users.customer_id` links take precedence. Legacy accounts must match a unique, unclaimed customer by both name and phone. An ambiguous/unlinked account cannot borrow another customer's identity.
- Rental costs one content price plus one deposit, with a required rental period. Refill costs one content price, with no dates or deposit. Neither adds a delivery fee in this module.
- Deliver for a refill uses the original rental address, falling back to the customer's saved profile address for an original store pickup. No address field appears. If neither destination exists, the customer can update their profile or select Pickup.
- Pickup means collection at the store, and displays a read-only pickup location. The selected cylinder must be brought in.
- Requests use the existing payment and GCash review flow. The server verifies the total, stores payment and any receipt, and rejects concurrent open requests for the same cylinder/rental.
- Approval retains the original tank and does not reserve another cylinder or create a second active rental. Fulfillment records the refill and completes the service request, leaving the original rental active. A Rental option with a later return date extends the original rental's return date.
- Submitted requests appear in My Rentals and the Refills recent-request list. To change a pending linked request, cancel it and submit again; the generic rental editor cannot change its cylinder or prices.

Verification: `php artisan test --filter=CustomerRefillRequestTest` exercises ownership, pricing, all four option/fulfillment combinations, stale rentals, duplicate requests, and completion on the exact cylinder. Tests use SQLite in memory; the local migration also validates the MySQL enum change.
