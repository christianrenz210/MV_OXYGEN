<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Staff (cashiers and delivery riders): the details an employer keeps and
 * the pre-employment requirements on file.
 *
 * staff_profiles holds one row per staff account. staff_requirements holds
 * one uploaded document per requirement (config/staff.php names them); the
 * file is a StoredImage, served only through an admin route because these
 * are IDs and clearances — personal data under the Data Privacy Act.
 *
 * Production (Vercel skips migrations) — run by hand in Supabase:
 *   create table if not exists staff_profiles (
 *     id bigserial primary key,
 *     user_id bigint not null unique references users(id) on delete cascade,
 *     address varchar(255) null, birthdate date null, date_hired date null,
 *     emergency_contact_name varchar(150) null, emergency_contact_number varchar(20) null,
 *     sss_no varchar(30) null, philhealth_no varchar(30) null, pagibig_no varchar(30) null, tin_no varchar(30) null,
 *     license_no varchar(40) null, license_expiry date null, vehicle_type varchar(60) null, plate_no varchar(20) null,
 *     notes text null, created_at timestamp(0) null, updated_at timestamp(0) null
 *   );
 *   create table if not exists staff_requirements (
 *     id bigserial primary key,
 *     user_id bigint not null references users(id) on delete cascade,
 *     requirement varchar(50) not null,
 *     file_path varchar(255) not null, file_name varchar(255) null, mime varchar(100) null,
 *     expires_at date null, verified_at timestamp(0) null, verified_by bigint null, notes varchar(500) null,
 *     created_at timestamp(0) null, updated_at timestamp(0) null,
 *     unique (user_id, requirement)
 *   );
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('staff_profiles', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('address')->nullable();
            $table->date('birthdate')->nullable();
            $table->date('date_hired')->nullable();
            $table->string('emergency_contact_name', 150)->nullable();
            $table->string('emergency_contact_number', 20)->nullable();
            $table->string('sss_no', 30)->nullable();
            $table->string('philhealth_no', 30)->nullable();
            $table->string('pagibig_no', 30)->nullable();
            $table->string('tin_no', 30)->nullable();
            // Riders only: the licence and the vehicle they deliver with.
            $table->string('license_no', 40)->nullable();
            $table->date('license_expiry')->nullable();
            $table->string('vehicle_type', 60)->nullable();
            $table->string('plate_no', 20)->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
        });

        Schema::create('staff_requirements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('requirement', 50);
            $table->string('file_path');
            $table->string('file_name')->nullable();
            $table->string('mime', 100)->nullable();
            $table->date('expires_at')->nullable();
            $table->timestamp('verified_at')->nullable();
            $table->unsignedBigInteger('verified_by')->nullable();
            $table->string('notes', 500)->nullable();
            $table->timestamps();

            $table->unique(['user_id', 'requirement']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('staff_requirements');
        Schema::dropIfExists('staff_profiles');
    }
};
