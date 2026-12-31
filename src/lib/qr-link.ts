// Short-lived, single-use link tokens for the QR pairing page (/api/sara/qr).
//
// The QR page is opened in a browser, and a browser cannot send the
// x-sara-api-key header. Instead of putting the API key in the URL, the bot
// prints a one-time link in its logs when a QR code is generated. The token
// never outlives SARA_QR_LINK_TTL_SECONDS (default 5 minutes), is spent on the
// first successful use, and is replaced when a newer QR code arrives.
import crypto from 'crypto';

export const QR_LINK_PATH = '/api/sara/qr';

const DEFAULT_TTL_MS = 5 * 60 * 1000;

let active: { token: string; expiresAt: number } | null = null;

export function qrLinkTtlMs(): number {
    const seconds = Number(process.env.SARA_QR_LINK_TTL_SECONDS);
    return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : DEFAULT_TTL_MS;
}

/** Issue a new link token. Any earlier token stops working. */
export function issueQrLinkToken(now: number = Date.now()): string {
    const token = crypto.randomBytes(24).toString('base64url');
    active = { token, expiresAt: now + qrLinkTtlMs() };
    return token;
}

/** True once for a valid, unexpired token. A match spends the token. */
export function consumeQrLinkToken(token: unknown, now: number = Date.now()): boolean {
    if (!active || typeof token !== 'string' || token.length === 0) return false;
    const expected = Buffer.from(active.token);
    const given = Buffer.from(token);
    if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return false;
    const expiresAt = active.expiresAt;
    active = null;
    return now < expiresAt;
}

export function resetQrLinkTokens(): void {
    active = null;
}

/** The token in a GET /api/sara/qr?token=... URL, or null for any other URL. */
export function qrLinkTokenFromUrl(url: string): string | null {
    const query = url.indexOf('?');
    if (query === -1) return null;
    if (url.slice(0, query) !== QR_LINK_PATH) return null;
    return new URLSearchParams(url.slice(query + 1)).get('token');
}

export function buildQrLink(baseUrl: string, token: string): string {
    return `${baseUrl.replace(/\/+$/, '')}${QR_LINK_PATH}?token=${encodeURIComponent(token)}`;
}

export function qrLinkBaseUrl(): string {
    const configured = process.env.SARA_PUBLIC_URL?.trim();
    if (configured) return configured;
    return `http://localhost:${process.env.SARA_API_PORT || '3006'}`;
}

/** Issue a token and return the full link to print in the logs. */
export function issueQrLink(now: number = Date.now()): string {
    return buildQrLink(qrLinkBaseUrl(), issueQrLinkToken(now));
}
