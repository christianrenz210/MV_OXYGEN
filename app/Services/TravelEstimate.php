<?php

namespace App\Services;

use App\Models\RentalRequest;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * How far a delivery is from the store and how long the drive takes, shown
 * beside its delivery date ("≈ 25 min · 12.3 km"), with the arrival time once
 * the rider is on the way.
 *
 * The road distance and drive time come from OSRM, OpenStreetMap's free
 * router, the way a maps app works out a route; its time is stretched by 1.3
 * for local roads (config services.router.time_factor). Each route is asked for once
 * and kept for 30 days. When the router cannot be reached, a straight-line
 * guess is used instead: the distance × 1.35 for the roads, at 30 km/h. The
 * store is config services.store; the destination is the request's map pin,
 * which Geocoder sets when a rider is assigned.
 *
 * A page waits on at most ROUTER_CALLS_PER_PAGE new routes, so a list of
 * deliveries never holds the page past the host's time limit; the others show
 * the guess until a later visit fills them in.
 */
class TravelEstimate
{
    /** Roads are longer than the straight line between two points. */
    private const ROAD_FACTOR = 1.35;

    /** A cautious average speed for the straight-line guess, in km/h. */
    private const FALLBACK_SPEED = 30;

    private const ROUTER_CALLS_PER_PAGE = 2;

    public function __construct(private Geocoder $geocoder) {}

    /** @return array{0: float, 1: float}|null */
    public function origin(): ?array
    {
        $lat = config('services.store.lat');
        $lng = config('services.store.lng');
        if (is_numeric($lat) && is_numeric($lng)) {
            return [(float) $lat, (float) $lng];
        }

        $address = (string) config('services.store.address');

        return $address !== '' && config('services.geocoder.enabled') ? $this->geocoder->lookup($address) : null;
    }

    /**
     * The estimate for a delivery request, or null when either end has no
     * place on the map.
     *
     * @return array{km: float, minutes: int, label: string, arrival: ?string, source: string}|null
     */
    public function for(RentalRequest $request, ?CarbonInterface $startedAt = null): ?array
    {
        if ($request->fulfillment_method === 'pickup') {
            return null;
        }

        if (! ($request->delivery_lat && $request->delivery_lng) || ! ($from = $this->origin())) {
            return null;
        }

        $route = $this->route($from, [(float) $request->delivery_lat, (float) $request->delivery_lng]);
        $minutes = max(5, (int) (ceil($route['seconds'] / 60 / 5) * 5));
        $km = round($route['meters'] / 1000, 1);

        return [
            'km' => $km,
            'minutes' => $minutes,
            'label' => '≈ ' . self::duration($minutes) . ' · ' . number_format($km, 1) . ' km',
            // On the way: when the rider should get there.
            'arrival' => $startedAt
                ? $startedAt->copy()->addMinutes($minutes)->setTimezone('Asia/Manila')->format('g:i A')
                : null,
            'source' => $route['source'],
        ];
    }

    public static function duration(int $minutes): string
    {
        if ($minutes < 60) {
            return "{$minutes} min";
        }

        $h = intdiv($minutes, 60);
        $m = $minutes % 60;

        return $m ? "{$h} hr {$m} min" : "{$h} hr";
    }

    /**
     * @param  array{0: float, 1: float}  $from
     * @param  array{0: float, 1: float}  $to
     * @return array{meters: float, seconds: float, source: string}
     */
    private function route(array $from, array $to): array
    {
        $key = 'route:' . implode(',', array_map(fn ($n) => round($n, 4), [...$from, ...$to]));
        $cached = Cache::get($key);
        if (is_array($cached)) {
            return $cached;
        }

        // This page has waited on the router enough: guess now, ask on a later visit.
        $calls = (int) request()->attributes->get('router_calls', 0);
        if ($calls >= self::ROUTER_CALLS_PER_PAGE) {
            return $this->straightLine($from, $to);
        }
        request()->attributes->set('router_calls', $calls + 1);

        $route = $this->osrm($from, $to);
        if ($route) {
            Cache::put($key, $route, now()->addDays(30));

            return $route;
        }

        // Not reachable now: guess, and ask the router again in an hour.
        $guess = $this->straightLine($from, $to);
        Cache::put($key, $guess, now()->addHour());

        return $guess;
    }

    private function osrm(array $from, array $to): ?array
    {
        if (! config('services.router.enabled')) {
            return null;
        }

        try {
            $route = Http::timeout(4)
                ->withHeaders(['User-Agent' => config('services.geocoder.user_agent')])
                ->get(rtrim((string) config('services.router.url'), '/') . "/{$from[1]},{$from[0]};{$to[1]},{$to[0]}", ['overview' => 'false'])
                ->json('routes.0');
        } catch (Throwable) {
            return null;
        }

        // The router times an open road at the speed limit; local roads, tricycles
        // and stops take longer, so its time is stretched (config services.router.time_factor).
        return isset($route['distance'], $route['duration'])
            ? ['meters' => (float) $route['distance'], 'seconds' => (float) $route['duration'] * max((float) config('services.router.time_factor', 1.3), 1.0), 'source' => 'route']
            : null;
    }

    private function straightLine(array $from, array $to): array
    {
        [$lat1, $lng1] = array_map('deg2rad', $from);
        [$lat2, $lng2] = array_map('deg2rad', $to);
        $a = sin(($lat2 - $lat1) / 2) ** 2 + cos($lat1) * cos($lat2) * sin(($lng2 - $lng1) / 2) ** 2;
        $meters = 6371000 * 2 * atan2(sqrt($a), sqrt(1 - $a)) * self::ROAD_FACTOR;

        return ['meters' => $meters, 'seconds' => $meters / (self::FALLBACK_SPEED * 1000 / 3600), 'source' => 'estimate'];
    }
}
