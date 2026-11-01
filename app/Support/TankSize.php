<?php

namespace App\Support;

/**
 * Tank sizes (Small / Standard / Big) and how much each can be filled with.
 *
 * A size can be filled up to its own capacity, and a bigger size also offers
 * the smaller sizes' amounts: Small → 10,000 L; Standard → 10,000 L or
 * 20,000 L; Big → all three. The list lives in config('tanks.sizes').
 */
class TankSize
{
    /** @return array<string, array{label: string, litres: int}> keyed small/standard/big, smallest first */
    public static function all(): array
    {
        $sizes = collect((array) config('tanks.sizes', []))
            ->filter(fn ($s) => is_array($s) && isset($s['litres']))
            ->map(fn ($s, $key) => ['label' => (string) ($s['label'] ?? ucfirst((string) $key)), 'litres' => (int) $s['litres']])
            ->sortBy('litres');

        return $sizes->all();
    }

    /** @return list<string> */
    public static function keys(): array
    {
        return array_keys(self::all());
    }

    public static function exists(?string $key): bool
    {
        return $key !== null && array_key_exists($key, self::all());
    }

    public static function label(?string $key): ?string
    {
        return self::all()[$key]['label'] ?? null;
    }

    /**
     * The fill amounts a size can take: its own capacity and every smaller
     * size's, smallest first.
     *
     * @return list<int>
     */
    public static function fills(?string $key): array
    {
        $all = self::all();
        if (! isset($all[$key])) {
            return [];
        }
        $cap = $all[$key]['litres'];

        return collect($all)->pluck('litres')->filter(fn ($l) => $l <= $cap)->unique()->sort()->values()->all();
    }

    /** "10,000 L" */
    public static function litres(int $litres): string
    {
        return number_format($litres) . ' L';
    }

    /** "Standard – 10,000 L", as saved on a request and shown everywhere. */
    public static function describe(string $key, int $litres): string
    {
        return (self::label($key) ?? ucfirst($key)) . ' – ' . self::litres($litres);
    }

    /** "Small (10,000 L)", "Standard (20,000 L)", … for the home page's list. */
    public static function labels(): array
    {
        return collect(self::all())->map(fn ($s) => $s['label'] . ' (' . self::litres($s['litres']) . ')')->values()->all();
    }

    /**
     * For the pages: [{ key, label, litres, fills }].
     *
     * @return list<array{key: string, label: string, litres: int, fills: list<int>}>
     */
    public static function options(): array
    {
        return collect(self::all())->map(fn ($s, $key) => [
            'key' => $key,
            'label' => $s['label'],
            'litres' => $s['litres'],
            'fills' => self::fills($key),
        ])->values()->all();
    }
}
