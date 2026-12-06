/**
 * Short references a user can quote to support for a reported failure.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

// Crockford base32: no I, L, O or U, so a reference reads unambiguously aloud.
const REFERENCE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const REFERENCE_GROUP_LENGTH = 4;
const REFERENCE_GROUPS = 2;

/**
 * Generate a random reference of the form `XXXX-XXXX`.
 */
export function createErrorReference(): string {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(REFERENCE_GROUP_LENGTH * REFERENCE_GROUPS));
    const characters = Array.from(bytes, byte => REFERENCE_ALPHABET[byte % REFERENCE_ALPHABET.length]).join('');

    return Array.from({ length: REFERENCE_GROUPS }, (_, group) =>
        characters.slice(group * REFERENCE_GROUP_LENGTH, (group + 1) * REFERENCE_GROUP_LENGTH),
    ).join('-');
}
