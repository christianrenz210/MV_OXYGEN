import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}

/**
 * Keeps only what a person's name may hold — letters (ñ and accents),
 * spaces, periods, hyphens and apostrophes — so digits never reach the
 * field. The server checks the same (App\Rules\PersonName).
 */
/** The suffixes a name may take; the server checks the same list (PersonName::SUFFIXES). */
export const NAME_SUFFIXES = ['Jr.', 'Sr.', 'II', 'III', 'IV', 'V'];

export function nameOnly(value: string): string {
    return value.replace(/[^\p{L}\p{M}\s.'-]/gu, '');
}
