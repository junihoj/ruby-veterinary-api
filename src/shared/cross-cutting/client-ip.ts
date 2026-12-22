import { isIP } from 'node:net';

function normalizeCandidate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (isIP(trimmed) !== 0) return trimmed;

  // `[2001:db8::1]:443` style IPv6 with a port.
  if (trimmed.startsWith('[')) {
    const closing = trimmed.indexOf(']');
    if (closing <= 1) return null;
    const inner = trimmed.slice(1, closing);
    return isIP(inner) === 6 ? inner : null;
  }

  // `203.0.113.7:443` style IPv4 with a port. Bare IPv6 has multiple colons
  // and was already handled above.
  const colon = trimmed.indexOf(':');
  if (colon > 0 && colon === trimmed.lastIndexOf(':')) {
    const host = trimmed.slice(0, colon);
    return isIP(host) === 4 ? host : null;
  }

  return null;
}

/**
 * Resolve the client IP for services that bypass Express's `req.ip` (for
 * example Socket.IO handshakes). When behind a trusted proxy, only the
 * right-most `X-Forwarded-For` entry is accepted — the value appended by the
 * trusted hop in front of the API. Left-most entries are client-supplied and
 * must never drive throttling or audit attribution.
 */
export function resolveClientIp(input: {
  trustProxy: boolean;
  forwardedFor?: string | string[];
  remoteAddress?: string | null;
}): string {
  if (input.trustProxy) {
    const raw = Array.isArray(input.forwardedFor)
      ? input.forwardedFor.join(',')
      : input.forwardedFor;
    if (raw) {
      const entries = raw.split(',');
      const candidate = normalizeCandidate(entries[entries.length - 1] ?? '');
      if (candidate) return candidate;
    }
  }
  const fallback = input.remoteAddress?.trim();
  return fallback ? fallback : 'unknown';
}
