// QR page with the default WAHA engine. Run: npx tsx src/__tests__/waha-qr.test.ts
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

let paired = false;
const waha = createServer((req, res) => {
    const ok = !paired && req.url === '/api/default/auth/qr?format=raw' && req.headers['x-api-key'] === 'waha-test-key';
    res.writeHead(ok ? 200 : 422, { 'content-type': 'application/json' });
    res.end(JSON.stringify(ok ? { value: '2@waha-qr-payload' } : { error: 'not in SCAN_QR_CODE' }));
});
await new Promise<void>((r) => waha.listen(0, '127.0.0.1', r));
process.env.SARA_API_KEY = 'test-api-key-for-waha-qr';
process.env.SARA_API_PORT = '0';
process.env.WAHA_API_URL = `http://127.0.0.1:${(waha.address() as any).port}`;
process.env.WAHA_API_KEY = 'waha-test-key';
delete process.env.WA_ENGINE;

const { api } = await import('../sara-api.js');
const headers = { 'x-sara-api-key': process.env.SARA_API_KEY };
let res = await api.inject({ method: 'GET', url: '/api/sara/qr', headers });
assert.ok(res.body.includes('data:image/png;base64,'), 'QR read from WAHA');
paired = true;
res = await api.inject({ method: 'GET', url: '/api/sara/qr', headers });
assert.ok(res.body.includes('No QR code available'), 'paired session shows no QR');
await api.close();
waha.close();
console.log('waha-qr tests passed');
process.exit(0);
