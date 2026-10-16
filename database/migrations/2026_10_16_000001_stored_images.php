<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Uploaded pictures kept in the database.
 *
 * Proof-of-delivery photos, profile pictures and tank type images were
 * written to the public disk, which is read-only on Vercel, so on the live
 * site none of them was ever saved. They now live here and are served from
 * /storage/media/{key} (App\Models\StoredImage); the existing columns hold
 * that short path, so none of them changes.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('stored_images')) {
            Schema::create('stored_images', function (Blueprint $table) {
                $table->id();
                $table->string('key', 64)->unique();
                $table->string('mime', 100);
                $table->unsignedInteger('bytes');
                $table->longText('data');
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('stored_images');
    }
};
