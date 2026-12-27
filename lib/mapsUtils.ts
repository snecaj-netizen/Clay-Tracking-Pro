export interface SocietyNavRecord {
  name?: string | null;
  address?: string | null;
  zip?: string | null;
  zip_code?: string | null;
  city?: string | null;
  region?: string | null;
  google_maps_link?: string | null;
  lat?: number | string | null;
  lng?: number | string | null;
}

export const toSafeExternalUrl = (raw?: string | null): string | null => {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)) return `https://${trimmed}`;
  return null;
};

/**
 * Builds a Google Maps navigation URL with a 3-tier fallback:
 * 1. Explicit google_maps_link (validated http/https URL)
 * 2. Exact lat/lng coordinates (directions URL)
 * 3. Google Maps search query (name, address, zip/zip_code, city, region, Italia)
 */
export const buildSocietyNavigationUrl = (society: SocietyNavRecord): string | null => {
  const explicit = toSafeExternalUrl(society.google_maps_link);
  if (explicit) return explicit;

  const lat = parseFloat(String(society.lat ?? ''));
  const lng = parseFloat(String(society.lng ?? ''));
  if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  }

  const parts = [
    society.name,
    society.address,
    society.zip || society.zip_code,
    society.city,
    society.region,
  ]
    .map((p) => String(p || '').trim())
    .filter(Boolean);

  if (parts.length === 0) return null;

  const query = [...parts, 'Italia'].join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
};
