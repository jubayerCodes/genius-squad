/**
 * Restrict external links strictly to HTTP(S) protocols to block javascript:/data: URIs.
 */
export function sanitizeExternalHref(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Restrict rendered image sources to safe local /uploads, /assets, or QR endpoints, or HTTP(S) URLs.
 */
export function sanitizeImageSrc(
  url?: string | null,
  fallback = '/assets/course-study.jpg'
): string {
  if (!url) return fallback;
  const trimmed = url.trim();
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined') {
    return fallback;
  }

  if (
    (trimmed.startsWith('/uploads/') ||
      trimmed.startsWith('/assets/') ||
      trimmed.startsWith('/api/v1/payment-settings/qr/')) &&
    !trimmed.includes('..') &&
    !trimmed.includes('\\')
  ) {
    return trimmed;
  }

  return sanitizeExternalHref(trimmed) ?? fallback;
}

/**
 * Resolve backend relative asset/API paths against NEXT_PUBLIC_API_URL when configured.
 */
export function resolveApiAssetUrl(url?: string | null): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  const baseUrl = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');
  if (baseUrl && (url.startsWith('/api/') || url.startsWith('/uploads/'))) {
    return `${baseUrl}${url}`;
  }
  return url;
}
