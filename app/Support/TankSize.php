<?php

namespace App\Support;

/**
 * Tank sizes, read off the tank type's name.
 *
 * "Argon Small" and "Argon Big" are two tank types (own price, own stock)
 * that Request a Rental shows as one "Argon" card with a Size dropdown. The
 * size word is taken from the name as it is written — "Medical Oxygen
 * Medium" stays "Medium" — and decides the fill amounts offered: a size can
 * be filled up to its own capacity, and a bigger size also offers the
 * smaller sizes' amounts. The list lives in config('tanks.sizes').
 */
class TankSize
{
    /** @return array<string, array{label: string, litres: int, words: list<string>}> smallest first */
    public static function all(): array
    {
        return collect((array) config('tanks.sizes', []))
            ->filter(fn ($s) => is_array($s) && isset($s['litres']))
            ->map(fn ($s, $key) => [
                'label' => (string) ($s['label'] ?? ucfirst((string) $key)),
                'litres' => (int) $s['litres'],
                'words' => array_map('strtolower', (array) ($s['words'] ?? [$key])),
            ])
            ->sortBy('litres')
            ->all();
    }

    /**
     * The size in a tank type's name, and the name without it.
     *
     * "Argon Small" → group "Argon", word "Small"; "Nitro Big (Nitrogen)" →
     * "Nitro (Nitrogen)", "Big". A name with no size word is its own group.
     *
     * @return array{group: string, key: ?string, word: ?string}
     */
    public static function ofType(string $name): array
    {
        $words = [];
        foreach (self::all() as $key => $size) {
            foreach ($size['words'] as $word) {
                $words[$word] = $key;
            }
        }

        $name = trim($name);
        if ($words === []) {
            return ['group' => $name, 'key' => null, 'word' => null];
        }

        $pattern = '/\b(' . implode('|', array_map(fn ($w) => preg_quote($w, '/'), array_keys($words))) . ')\b/i';
        if (! preg_match_all($pattern, $name, $m, PREG_OFFSET_CAPTURE)) {
            return ['group' => $name, 'key' => null, 'word' => null];
        }

        // The last size word counts: "Small Engine Oxygen Big" is a Big.
        [$word, $offset] = end($m[1]);
        $group = substr($name, 0, $offset) . substr($name, $offset + strlen($word));
        $group = preg_replace(['/\(\s+/', '/\s+\)/', '/\(\s*\)/', '/\s{2,}/'], ['(', ')', '', ' '], $group);

        return ['group' => trim($group), 'key' => $words[strtolower($word)], 'word' => $word];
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
        if ($key === null || ! isset($all[$key])) {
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

    /** "Medium – 10,000 L", as saved on a request and shown everywhere. */
    public static function describe(string $word, int $litres): string
    {
        return ucfirst($word) . ' – ' . self::litres($litres);
    }
}
