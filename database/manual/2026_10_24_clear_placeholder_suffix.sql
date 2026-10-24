-- Clears a placeholder suffix typed into the old free-text Suffix box on
-- Google's "Complete your account": "n/a" was stored as the suffix and
-- appended to the name, so Rentals showed "Elman San Pedro Busog n/a".
-- The suffix is now chosen from a list (App\Rules\PersonName::SUFFIXES).
--
-- users.name and customers.name are kept identical: customers are matched to
-- their account by that exact string. Only rows still holding "n/a" change.
-- Safe to run twice.

BEGIN;

UPDATE users
   SET suffix = NULL, name = 'Elman San Pedro Busog'
 WHERE id = 89 AND suffix = 'n/a';

UPDATE customers
   SET name = 'Elman San Pedro Busog'
 WHERE id = 37 AND name = 'Elman San Pedro Busog n/a';

UPDATE rental_requests
   SET recipient_name = 'Elman San Pedro Busog'
 WHERE customer_id = 37 AND recipient_name = 'Elman San Pedro Busog n/a';

COMMIT;

-- Check it landed (expect no rows):
-- SELECT id, name FROM users WHERE name ILIKE '%n/a%'
-- UNION ALL SELECT id, name FROM customers WHERE name ILIKE '%n/a%';
