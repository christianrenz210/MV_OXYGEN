<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * A GCash reference number identifies one payment, so it may only be recorded
 * once across the whole system. Without this, the same receipt screenshot could
 * be submitted on a rental request, again as a deposit, and again at the POS.
 *
 * References are stored in a few different places, so all of them are checked.
 */
class UnusedGcashReference implements ValidationRule
{
    /** @var array<int, array{0: string, 1: string}> table => column */
    private const SOURCES = [
        ['rental_requests', 'reference_number'],
        ['deposits', 'reference_number'],
        ['rentals', 'deposit_reference_number'],
        ['sales', 'gcash_reference'],
        ['purchase_order_payments', 'gcash_reference'],
        ['counter_refills', 'gcash_reference'],
    ];

    /**
     * @param  string|null  $ignoreTable   Row being updated, whose own reference is allowed.
     * @param  int|string|null  $ignoreId
     */
    public function __construct(
        private ?string $ignoreTable = null,
        private int|string|null $ignoreId = null,
    ) {}

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        $reference = trim((string) $value);

        if ($reference === '') {
            return;
        }

        foreach (self::SOURCES as [$table, $column]) {
            // Tables differ between installs; skip anything not present.
            if (! Schema::hasTable($table) || ! Schema::hasColumn($table, $column)) {
                continue;
            }

            $query = DB::table($table)->where($column, $reference);

            if ($this->ignoreTable === $table && $this->ignoreId !== null) {
                $query->where('id', '!=', $this->ignoreId);
            }

            if ($query->exists()) {
                $fail('This GCash reference number has already been recorded for another payment. Upload the receipt for this payment instead.');

                return;
            }
        }
    }
}
