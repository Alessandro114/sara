// Minimal receiver for SARA outbound webhooks: verifies the signature and prints the event.
// Run:  SARA_WEBHOOK_SECRET=change-me node examples/webhook-receiver.mjs
// Then point SARA at it, e.g. SARA_WEBHOOK_BOOKING_CONFIRMED=http://your-host:8787/
import { createServer } from 'node:http';
import { createHmac, timingSafeEqual } from 'node:crypto';

const secret = process.env.SARA_WEBHOOK_SECRET;
if (!secret) { console.error('Set SARA_WEBHOOK_SECRET'); process.exit(1); }

createServer((req, res) => {
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks);
    const expected = Buffer.from('sha256=' + createHmac('sha256', secret).update(body).digest('hex'));
    const got = Buffer.from(String(req.headers['x-sara-signature'] || ''));
    if (got.length !== expected.length || !timingSafeEqual(got, expected)) { res.writeHead(401).end(); return; }
    console.log(req.headers['x-sara-event'], JSON.parse(body.toString()).data);
    res.writeHead(204).end();
  });
}).listen(process.env.PORT || 8787);
