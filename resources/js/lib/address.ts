/**
 * The address checks of app/Rules/AddressPart.php, so a form can say what is
 * wrong before it is sent. The server applies the same rule either way.
 */
export type AddressPartKind = 'house' | 'street' | 'line';

const CHARSET = /^[\p{L}\p{M}\p{N}\s.,#\-/'():]+$/u;
const ABBREVIATIONS = ['blk', 'blvd', 'brgy', 'bldg', 'hwy', 'nhw', 'prk', 'rd', 'st', 'sts', 'pls'];

function looksMashed(value: string): boolean {
    const words = value.toLowerCase().match(/\p{L}+/gu) ?? [];
    return words.some((word) => {
        const plain = word.normalize('NFD').replace(/\p{M}/gu, '');
        if (/[bcdfghjklmnpqrstvwxz]{5,}/.test(plain)) return true;
        if (plain.length >= 4 && !/[aeiouy]/.test(plain) && !ABBREVIATIONS.includes(plain)) return true;
        return /(.)\1\1/.test(plain) || /(..+?)\1\1/.test(plain);
    });
}

/** Why the value is not a usable address part, or '' when it is (blank is left to "required"). */
export function addressPartError(raw: string, kind: AddressPartKind = 'line'): string {
    const value = raw.trim();
    if (!value) return '';
    const label = kind === 'house' ? 'house no. / block / lot' : kind === 'street' ? 'street' : 'address';

    if (!CHARSET.test(value)) return `The ${label} may only contain letters, numbers, spaces and . , # - /`;
    if (looksMashed(value)) return `The ${label} does not look like a real address. Check the spelling.`;
    if (kind === 'house' && !/\p{N}/u.test(value)) {
        return 'Enter the house no., block or lot number (e.g. 12 or Blk 1 Lot 23), or leave it blank if there is none.';
    }
    if (kind === 'street' && (value.match(/\p{L}/gu) ?? []).length < 2) return 'Enter the name of the street.';
    return '';
}
