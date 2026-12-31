/**
 * Shared privacy helpers for masking shooter email addresses and phone numbers
 * across both backend responses and frontend displays.
 */

export const FITAV_PLACEHOLDER_DOMAIN_SUFFIX = '@noemail.fitav.local';

export const isFitavPlaceholderEmail = (email?: string | null): boolean => {
  const clean = String(email || '').trim().toLowerCase();
  return clean.endsWith(FITAV_PLACEHOLDER_DOMAIN_SUFFIX);
};

export const isMaskedValue = (value?: string | null): boolean => {
  const clean = String(value || '').trim();
  return clean.includes('***');
};

/**
 * Masks an email address while keeping a tiny recognizable hint, e.g.:
 *   mario.rossi@gmail.com -> ma***@gm***.com
 *   a@b.it                -> a***@b***.it
 * Placeholder emails (`@noemail.fitav.local`) are preserved as-is so UI can
 * still show the "Email da attivare" state without exposing a real address.
 */
export const maskEmail = (email?: string | null): string => {
  const clean = String(email || '').trim();
  if (!clean) return '';
  if (isFitavPlaceholderEmail(clean)) return clean;
  if (isMaskedValue(clean)) return clean;

  const atIdx = clean.indexOf('@');
  if (atIdx <= 0 || atIdx === clean.length - 1) {
    return clean.slice(0, 1) + '***';
  }

  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);

  const localVisibleLen = local.length <= 2 ? 1 : 2;
  const maskedLocal = local.slice(0, localVisibleLen) + '***';

  const lastDotIdx = domain.lastIndexOf('.');
  if (lastDotIdx <= 0 || lastDotIdx === domain.length - 1) {
    const domVis = domain.length <= 2 ? 1 : 2;
    return `${maskedLocal}@${domain.slice(0, domVis)}***`;
  }

  const domainName = domain.slice(0, lastDotIdx);
  const tld = domain.slice(lastDotIdx);
  const domVisibleLen = domainName.length <= 2 ? 1 : 2;
  return `${maskedLocal}@${domainName.slice(0, domVisibleLen)}***${tld}`;
};

/**
 * Masks a phone number while keeping prefix and last 2 digits, e.g.:
 *   3331234567     -> 333****67
 *   +39 3331234567 -> +39***67
 *   1234           -> ****
 */
export const maskPhone = (phone?: string | null): string => {
  const clean = String(phone || '').trim();
  if (!clean) return '';
  if (isMaskedValue(clean)) return clean;

  const compact = clean.replace(/[\s\-().]/g, '');
  if (compact.length < 6) {
    return '****';
  }

  const prefixLen = compact.startsWith('+') ? 4 : 3;
  const prefix = compact.slice(0, Math.min(prefixLen, compact.length - 3));
  const suffix = compact.slice(-2);
  return `${prefix}****${suffix}`;
};
