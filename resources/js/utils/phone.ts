const MAX_LOCAL_DIGITS = 11; // Includes leading 0 (e.g., 09XXXXXXXXX)
const MAX_SUBSCRIBER_DIGITS = 10; // Digits after removing country code or leading 0

const digitsOnly = (value: string | undefined | null): string => (value ?? '').replace(/\D/g, '');

const toSubscriberDigits = (value: string | undefined | null): string => {
    let digits = digitsOnly(value);

    if (digits.startsWith('63')) {
        digits = digits.slice(2);
    }

    // Strip ALL leading zeros (not just one) — a Philippine mobile subscriber
    // number can never start with 0, so '0' must never be allowed to persist
    // as the first digit after the +63 country code.
    digits = digits.replace(/^0+/, '');

    if (digits.length > MAX_SUBSCRIBER_DIGITS) {
        digits = digits.slice(0, MAX_SUBSCRIBER_DIGITS);
    }

    return digits;
};

export const sanitizePhoneDigits = (value: string | undefined | null): string =>
    digitsOnly(value).slice(0, MAX_LOCAL_DIGITS);

export const stripCountryCode = (phone: string | undefined | null): string =>
    toSubscriberDigits(phone);

export const formatPhoneNumber = (phone: string | undefined | null): string => {
    const subscriber = toSubscriberDigits(phone);
    return subscriber ? `+63${subscriber}` : '';
};

/**
 * True when `phone` is a complete, valid Philippine mobile number in +63
 * format: +63 followed by 10 digits, the first of which is 9 (e.g.
 * +639171234567). Used to gate form submission.
 */
export const isValidPhilippinePhone = (phone: string | undefined | null): boolean => {
    const subscriber = toSubscriberDigits(phone);
    return /^9\d{9}$/.test(subscriber);
};
