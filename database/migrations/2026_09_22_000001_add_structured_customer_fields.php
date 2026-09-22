<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Give customers the structured fields the panelists asked for.
 *
 * Four things were single free-text columns that the notes want broken apart:
 * the name (First / Middle / Last / Suffix), the address, whether the record
 * came from an online sign-up or a walk-in, and the reason behind the current
 * status.
 *
 * `name` and `address` stay. Too much of the system joins on `customers.name`
 * (User::where('name', $customer->name), the `user()` relation, the Admin
 * exclusion in every directory query) for it to be dropped safely, so the
 * model keeps it composed from the parts instead.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('customers', function (Blueprint $table) {
            $table->string('first_name')->nullable()->after('name');
            $table->string('middle_name')->nullable()->after('first_name');
            $table->string('last_name')->nullable()->after('middle_name');
            $table->string('suffix', 20)->nullable()->after('last_name');

            // 'online' = signed up themselves, 'walk_in' = counter record with
            // no login. Defaulting to online keeps every existing row correct,
            // since until now an account was the only way in.
            $table->string('account_source', 20)->default('online')->after('suffix');

            $table->string('house_no')->nullable()->after('address');
            $table->string('street')->nullable()->after('house_no');
            $table->string('barangay')->nullable()->after('street');
            $table->string('municipality')->nullable()->after('barangay');
            $table->string('province')->nullable()->after('municipality');

            // The activity log holds the full history; this is just the reason
            // behind the status the row is sitting on now.
            $table->string('status_reason', 255)->nullable()->after('status');
        });

        // Best-effort split of the existing single name. First token is the
        // first name, last token the last name, anything between the middle.
        // Whatever this gets wrong is editable, and `name` itself is untouched.
        foreach (DB::table('customers')->select('id', 'name')->get() as $row) {
            $parts = preg_split('/\s+/', trim((string) $row->name), -1, PREG_SPLIT_NO_EMPTY) ?: [];

            if (count($parts) === 0) {
                continue;
            }

            $first = array_shift($parts);
            $last = count($parts) ? array_pop($parts) : null;
            $middle = count($parts) ? implode(' ', $parts) : null;

            DB::table('customers')->where('id', $row->id)->update([
                'first_name' => $first,
                'middle_name' => $middle,
                'last_name' => $last,
            ]);
        }
    }

    public function down(): void
    {
        Schema::table('customers', function (Blueprint $table) {
            $table->dropColumn([
                'first_name', 'middle_name', 'last_name', 'suffix',
                'account_source',
                'house_no', 'street', 'barangay', 'municipality', 'province',
                'status_reason',
            ]);
        });
    }
};
