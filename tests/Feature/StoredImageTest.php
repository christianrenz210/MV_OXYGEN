<?php

use App\Models\StoredImage;
use App\Models\TankType;
use App\Models\User;
use Illuminate\Http\UploadedFile;

/**
 * Uploaded pictures are kept in the database, because Vercel's disk is
 * read-only and nothing written to the public disk was ever saved there.
 */

/** A file with an image type (fake()->image() needs GD, which this PHP lacks). */
function picture(string $name = 'photo.jpg', string $mime = 'image/jpeg'): UploadedFile
{
    return UploadedFile::fake()->create($name, 20, $mime);
}

it('keeps a profile picture in the database and serves it', function () {
    $user = User::factory()->create(['role' => 'user', 'name' => 'Ana Reyes']);

    $this->actingAs($user)->post('/user/settings/profile', [
        'name' => 'Ana Reyes',
        'profile_image' => picture(),
    ])->assertRedirect();

    $path = $user->fresh()->profile_image;
    expect(StoredImage::isStored($path))->toBeTrue();

    $this->get('/storage/' . $path)
        ->assertOk()
        ->assertHeader('Cache-Control', 'immutable, max-age=31536000, public');
});

it('removes the old picture when a new one replaces it', function () {
    $user = User::factory()->create(['role' => 'user', 'name' => 'Ana Reyes']);

    $this->actingAs($user)->post('/user/settings/profile', ['name' => 'Ana Reyes', 'profile_image' => picture()]);
    $first = $user->fresh()->profile_image;
    $this->actingAs($user)->post('/user/settings/profile', ['name' => 'Ana Reyes', 'profile_image' => picture('new.jpg')]);

    expect(StoredImage::forPath($first))->toBeNull()
        ->and(StoredImage::forPath($user->fresh()->profile_image))->not->toBeNull();
});

it('keeps the admin profile picture in the database', function () {
    $admin = User::factory()->create(['role' => 'admin']);

    $this->actingAs($admin)->post('/admin/settings/profile-image', ['profile_image' => picture('admin.png', 'image/png')])
        ->assertSessionHas('success');

    expect(StoredImage::isStored($admin->fresh()->profile_image))->toBeTrue();
});

it('keeps a tank type picture in the database and links to it', function () {
    $admin = User::factory()->create(['role' => 'admin']);

    $this->actingAs($admin)->post('/inventory/types', [
        'name' => 'Medical Oxygen', 'rental_rate' => 1100, 'image' => picture('tank.png', 'image/png'),
    ])->assertSessionHas('success');

    $type = TankType::where('name', 'Medical Oxygen')->sole();
    expect(StoredImage::isStored($type->image))->toBeTrue()
        ->and($type->image_url)->toBe('/storage/' . $type->image);
    $this->get($type->image_url)->assertOk();
});

it('answers 404 for a picture that is not there', function () {
    $this->get('/storage/media/' . str_repeat('a', 40))->assertNotFound();
    $this->get('/storage/media/../../.env')->assertNotFound();
});
