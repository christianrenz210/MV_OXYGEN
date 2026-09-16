/**
 * Pure helpers for reading a GCash receipt's OCR text.
 *
 * These only inspect what the customer uploaded — they prove the screenshot is
 * a well-formed receipt addressed to this business, not that money arrived.
 */

/** Strip everything but letters/digits so OCR spacing quirks don't break matching. */
export function normalize(text: string): string {
    return text.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** A real GCash/InstaPay receipt names the wallet and carries a reference label. */
export function looksLikeGcashReceipt(text: string): boolean {
    const lower = text.toLowerCase();
    const flat = normalize(text);
    const markers = ['gcash', 'instapay', 'ref no', 'reference no', 'refno', 'referenceno'];
    return markers.some((m) => lower.includes(m) || flat.includes(normalize(m)));
}

/** True when the receipt names this business as the recipient. */
export function mentionsMerchant(text: string, keywords: string[]): boolean {
    if (keywords.length === 0) return true;
    const flat = normalize(text);
    return keywords.some((k) => k.trim() !== '' && flat.includes(normalize(k)));
}

/**
 * GCash reference numbers are 13 digits, usually printed as "1234 567 890123"
 * beside a "Ref No." label. Prefer a labelled match, then fall back to the
 * longest standalone digit run of a plausible length.
 */
export function extractGcashReference(text: string): string | null {
    const labelled = text.match(/ref(?:erence)?\s*(?:no\.?|number|#)?\s*[:\-]?\s*([\d][\d\s-]{8,20}\d)/i);
    if (labelled) {
        const digits = labelled[1].replace(/\D/g, '');
        if (digits.length >= 10 && digits.length <= 16) {
            return digits;
        }
    }

    const candidates = (text.match(/\d[\d\s-]{8,20}\d/g) ?? [])
        .map((m) => m.replace(/\D/g, ''))
        .filter((d) => d.length >= 12 && d.length <= 16);

    return candidates.length > 0 ? candidates.sort((a, b) => b.length - a.length)[0] : null;
}

/** Peso amount on the receipt, e.g. "Amount PHP 1,100.00" -> 1100. */
export function extractAmount(text: string): number | null {
    const patterns = [
        /(?:amount|total|sent|paid)[^\d₱P]{0,20}(?:php|₱|p)?\s*([\d,]+\.\d{2})/i,
        /(?:php|₱)\s*([\d,]+\.\d{2})/i,
        /([\d,]+\.\d{2})/,
    ];

    for (const re of patterns) {
        const match = text.match(re);
        if (match) {
            const value = parseFloat(match[1].replace(/,/g, ''));
            if (!isNaN(value) && value > 0) return value;
        }
    }
    return null;
}

const MONTHS = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';
const MONTH_INDEX: Record<string, number> = {
    jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
    jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

/**
 * Receipt date as a local Date at midnight. Built field-by-field rather than
 * via Date parsing so a Manila receipt doesn't shift a day in UTC.
 */
export function extractDate(text: string): Date | null {
    const named = text.match(new RegExp(`(${MONTHS})[a-z]*\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})`, 'i'));
    if (named) {
        const month = MONTH_INDEX[named[1].toLowerCase()];
        const day = parseInt(named[2], 10);
        const year = parseInt(named[3], 10);
        const date = new Date(year, month, day);
        if (!isNaN(date.getTime())) return date;
    }

    const iso = text.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (iso) {
        const date = new Date(parseInt(iso[1], 10), parseInt(iso[2], 10) - 1, parseInt(iso[3], 10));
        if (!isNaN(date.getTime())) return date;
    }

    const slashed = text.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (slashed) {
        const date = new Date(parseInt(slashed[3], 10), parseInt(slashed[1], 10) - 1, parseInt(slashed[2], 10));
        if (!isNaN(date.getTime())) return date;
    }

    return null;
}

/**
 * Whole days between the receipt date and today, comparing local midnights so
 * clock time never tips the result by a day. Negative means a future date.
 */
export function ageInDays(receiptDate: Date, now: Date = new Date()): number {
    const receiptMidnight = new Date(receiptDate.getFullYear(), receiptDate.getMonth(), receiptDate.getDate());
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((todayMidnight.getTime() - receiptMidnight.getTime()) / 86_400_000);
}

/** Amounts match when they agree to the centavo. */
export function amountsMatch(receiptAmount: number, expected: number): boolean {
    return Math.abs(receiptAmount - expected) < 0.01;
}
