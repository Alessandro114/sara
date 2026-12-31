// QR pairing link tests (issue #36). Run: npx tsx src/__tests__/qr-link.test.ts
import assert from 'node:assert/strict';

process.env.SARA_API_KEY = 'test-api-key-for-qr-link';
process.env.SARA_API_PORT = '0';
process.env.SARA_QR_LINK_TTL_SECONDS = '120';

const qrLink = await import('../lib/qr-link.js');
assert.equal(qrLink.qrLinkTtlMs(), 120_000);

// A token works once.
const t1 = qrLink.issueQrLinkToken(1_000);
assert.equal(qrLink.consumeQrLinkToken(t1, 1_000), true);
assert.equal(qrLink.consumeQrLinkToken(t1, 1_000), false, 'second use is refused');

// A token expires, and an expired token is spent on the match.
const t2 = qrLink.issueQrLinkToken(1_000);
assert.equal(qrLink.consumeQrLinkToken(t2, 1_000 + 120_000), false, 'expired token refused');
const t2b = qrLink.issueQrLinkToken(1_000);
assert.equal(qrLink.consumeQrLinkToken(t2b, 1_000 + 119_999), true, 'last valid millisecond');

// A newer token replaces the older one.
const t3 = qrLink.issueQrLinkToken(5_000);
const t4 = qrLink.issueQrLinkToken(5_000);
assert.notEqual(t3, t4);
assert.equal(qrLink.consumeQrLinkToken(t3, 5_000), false, 'older token stops working');
assert.equal(qrLink.consumeQrLinkToken(t4, 5_000), true);

// URL parsing: only GET /api/sara/qr?token=...
assert.equal(qrLink.qrLinkTokenFromUrl('/api/sara/qr?token=abc'), 'abc');
assert.equal(qrLink.qrLinkTokenFromUrl('/api/sara/qr'), null);
assert.equal(qrLink.qrLinkTokenFromUrl('/api/sara/qr?foo=bar'), null);
assert.equal(qrLink.qrLinkTokenFromUrl('/api/sara/stats?token=abc'), null);
assert.equal(qrLink.qrLinkTokenFromUrl('/api/sara/qr/x?token=abc'), null);

// Link building.
assert.equal(qrLink.buildQrLink('http://host:3006/', 'a+b'), 'http://host:3006/api/sara/qr?token=a%2Bb');
process.env.SARA_PUBLIC_URL = 'https://sara.example.com';
assert.equal(qrLink.qrLinkBaseUrl(), 'https://sara.example.com');
const link = qrLink.issueQrLink(10_000);
assert.ok(link.startsWith('https://sara.example.com/api/sara/qr?token='));
assert.equal(
    qrLink.qrLinkTokenFromUrl(link.slice('https://sara.example.com'.length)),
    new URL(link).searchParams.get('token'),
);
delete process.env.SARA_PUBLIC_URL;

// On the running API: the link authorizes one GET of the page, then stops.
qrLink.resetQrLinkTokens();
const { api } = await import('../sara-api.js');
const KEY = process.env.SARA_API_KEY;
delete (globalThis as any).__SARA_LAST_QR;

assert.equal((await api.inject({ method: 'GET', url: '/api/sara/qr' })).statusCode, 401, 'no credentials');

const token = qrLink.issueQrLinkToken();
let res = await api.inject({ method: 'GET', url: '/api/sara/qr?token=' + token });
assert.equal(res.statusCode, 200, 'qr link opens the page');
assert.match(String(res.headers['content-type']), /text\/html/);
assert.ok(res.body.includes('S.A.R.A.'));
res = await api.inject({ method: 'GET', url: '/api/sara/qr?token=' + token });
assert.equal(res.statusCode, 401, 'link works only once');

// With a QR code present the link shows a one-time snapshot; the API key path keeps auto-refresh.
(globalThis as any).__SARA_LAST_QR = '2@test-qr-payload';
const t5 = qrLink.issueQrLinkToken();
res = await api.inject({ method: 'GET', url: '/api/sara/qr?token=' + t5 });
assert.equal(res.statusCode, 200);
assert.ok(res.body.includes('data:image/png;base64,'), 'QR image rendered');
assert.ok(res.body.includes('One-time link'));
assert.ok(!res.body.includes('Auto-refresh'), 'one-time link page does not auto-refresh');
assert.equal((await api.inject({ method: 'GET', url: '/api/sara/qr?token=' + t5 })).statusCode, 401, 'spent after the snapshot');

const keyRes = await api.inject({ method: 'GET', url: '/api/sara/qr', headers: { 'x-sara-api-key': KEY! } });
assert.equal(keyRes.statusCode, 200, 'API key still works');
assert.ok(keyRes.body.includes('Auto-refresh'));

assert.equal((await api.inject({ method: 'GET', url: '/api/sara/qr?token=bogus' })).statusCode, 401, 'unknown token');
const expired = qrLink.issueQrLinkToken(Date.now() - 120_000 - 1);
assert.equal((await api.inject({ method: 'GET', url: '/api/sara/qr?token=' + expired })).statusCode, 401, 'expired token');

const t6 = qrLink.issueQrLinkToken();
assert.equal((await api.inject({ method: 'GET', url: '/api/sara/stats?token=' + t6 })).statusCode, 401, 'token only opens the QR page');
assert.equal(qrLink.consumeQrLinkToken(t6), true, 'a request to another route does not spend the token');

await api.close();
console.log('qr-link tests passed');
