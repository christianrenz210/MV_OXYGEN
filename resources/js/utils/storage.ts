/**
 * Build a public URL for a file in Laravel's storage disk.
 *
 * Stored paths are inconsistent: most rows hold "profile-images/x.jpg" but some
 * hold "/storage/profile-images/x.jpg" already, depending on which upload
 * handler wrote them. Prefixing blindly turns the second kind into
 * "/storage/storage/..." which 500s, so the prefix is stripped first and
 * re-applied once.
 */
export function storageUrl(path?: string | null): string | undefined {
    if (!path) {
        return undefined;
    }

    const trimmed = String(path).trim();
    if (trimmed === '') {
        return undefined;
    }

    // Already a full URL (e.g. an external avatar) — leave it alone.
    if (/^https?:\/\//i.test(trimmed)) {
        return trimmed;
    }

    const normalised = trimmed
        .replace(/^\/+/, '')
        .replace(/^(storage\/)+/i, '');

    return `/storage/${normalised}`;
}

export default storageUrl;
