<?php

namespace App\Services;

use App\Models\RentalRequest;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Turns a delivery address into a map pin for the rider's Route Overview.
 *
 * Customers type an address but never drop a pin, so most requests have no
 * coordinates. This asks OpenStreetMap (Nominatim) once, when a task is
 * assigned, and saves the result on the request. An address it cannot place
 * is simply listed without a pin — assigning never fails because of it.
 */
class Geocoder
{
    public function pin(RentalRequest $request): void
    {
        if ($request->delivery_lat && $request->delivery_lng) {
            return;
        }

        $address = trim((string) ($request->delivery_address ?: $request->address ?: $request->customer?->address));
        if ($address === '' || ! config('services.geocoder.enabled')) {
            return;
        }

        $point = $this->lookup($address);
        if ($point) {
            $request->forceFill(['delivery_lat' => $point[0], 'delivery_lng' => $point[1]])->saveQuietly();
        }
    }

    /** @return array{0: float, 1: float}|null */
    public function lookup(string $address): ?array
    {
        return Cache::remember('geocode:' . md5(mb_strtolower($address)), now()->addDays(30), function () use ($address) {
            // The full address first; then only the last three parts
            // (barangay, town, province), which OpenStreetMap knows far better
            // than house numbers and street names.
            $parts = array_values(array_filter(array_map('trim', explode(',', $address))));
            $tries = array_unique(array_filter([
                $address,
                count($parts) > 3 ? implode(', ', array_slice($parts, -3)) : null,
            ]));

            foreach ($tries as $q) {
                try {
                    $hit = Http::timeout(4)
                        ->withHeaders(['User-Agent' => config('services.geocoder.user_agent')])
                        ->get(config('services.geocoder.url'), ['q' => $q, 'format' => 'json', 'limit' => 1, 'countrycodes' => 'ph'])
                        ->json('0');
                } catch (Throwable) {
                    return null;
                }

                if (isset($hit['lat'], $hit['lon'])) {
                    return [round((float) $hit['lat'], 7), round((float) $hit['lon'], 7)];
                }
            }

            return null;
        });
    }
}
