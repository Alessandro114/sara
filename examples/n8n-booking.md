# SARA booking webhook for n8n

Import [`n8n-booking.json`](n8n-booking.json) into a private, self-hosted n8n instance. Tested with n8n 2.15.1. It starts inactive. The example produces one item for each accepted delivery. It does not write to a database or spreadsheet.

## Set up

1. The Code node uses Node's built-in `crypto` module for the signature comparison. On self-hosted n8n, include `crypto` in `NODE_FUNCTION_ALLOW_BUILTIN` on the JavaScript task runner (on n8n itself with the internal runner). Use a dedicated trusted instance. No environment-variable access from the workflow is required.
2. Set a private, random `SARA_WEBHOOK_SECRET` on SARA. In **Sign raw body**, select a new n8n Crypto credential with the same **Hmac Secret**. Keep this secret out of the workflow JSON.
3. Keep **Raw Body** enabled. The Crypto node computes the HMAC-SHA256 over the original bytes. Reformatting the JSON before verification can change the signature.
4. Click **Listen for test event** on **SARA booking**. Set `SARA_WEBHOOK_BOOKING_CONFIRMED` to the test URL shown by n8n on a test SARA instance. For a persistent setup, publish the workflow on your instance and switch SARA to the production URL. Use HTTPS across networks.

## Check with fictional data

With Node.js 20+ and the two SARA variables configured in your test shell, save this as `sample.mjs` and run `node sample.mjs`. Only use an endpoint you control.

```js
import { createHmac } from 'node:crypto';

const body = JSON.stringify({
  event: 'booking.confirmed',
  timestamp: new Date().toISOString(),
  data: { phone: '+447700900123', tool: 'demo_booking', result: { reference: 'DEMO-38' } }
});
const signature = createHmac('sha256', process.env.SARA_WEBHOOK_SECRET)
  .update(body).digest('hex');
const response = await fetch(process.env.SARA_WEBHOOK_BOOKING_CONFIRMED, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-Sara-Event': 'booking.confirmed',
    'X-Sara-Signature': 'sha256=' + signature
  },
  body
});
console.log(response.status, await response.text());
```

Expect HTTP 200 and `{"ok":true}`. Inspect **Booking row** during a manual run. It contains timestamp, phone as text, tool and result. Objects are stored as JSON text. The timestamp records the notification time, not the appointment time.

Remove the signature or change the body after signing and expect HTTP 401. A correctly signed different event or missing phone returns HTTP 400. Neither rejection should reach **Booking row**.

The event comes from the signed body. The example does not prevent replays or deduplicate retries. If you add a persistent destination, deduplicate on a stable booking ID before writing and treat spreadsheet fields as plain text. Avoid retaining personal data in execution logs.
