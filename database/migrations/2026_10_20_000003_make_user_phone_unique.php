<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * One account per phone number, enforced by the database like email is.
 *
 * Validation alone left room for any code path that forgot the rule. Before
 * the index can exist, numbers already shared are kept on the oldest account
 * and cleared from the later ones (accounts are not deleted). NULL is not a
 * number, so any number of accounts may have none.
 *
 * Production (Vercel skips migrations) — run by hand in Supabase:
 *   update users u set phone = null
 *    where phone is not null
 *      and exists (select 1 from users o where o.phone = u.phone and o.id < u.id);
 *   create unique index if not exists users_phone_unique on users (phone);
 */
return new class extends Migration
{
    public function up(): void
    {
        $shared = DB::table('users')->whereNotNull('phone')
            ->select('phone')->groupBy('phone')->havingRaw('count(*) > 1')->pluck('phone');

        foreach ($shared as $phone) {
            $keep = DB::table('users')->where('phone', $phone)->min('id');
            DB::table('users')->where('phone', $phone)->where('id', '!=', $keep)->update(['phone' => null]);
        }

        Schema::table('users', function (Blueprint $table) {
            $table->unique('phone', 'users_phone_unique');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropUnique('users_phone_unique');
        });
    }
};
