<?php

namespace App\Support;

/**
 * What is inside a tank type and what it is for, from config tanks.descriptions.
 */
class TankDescription
{
    /** @return array{contents: string, description: string}|null */
    public static function for(string $tankType): ?array
    {
        $name = strtolower($tankType);

        foreach ((array) config('tanks.descriptions', []) as $keyword => $entry) {
            if (str_contains($name, strtolower($keyword))) {
                return $entry;
            }
        }

        return null;
    }
}
