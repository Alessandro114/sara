# Examples

- [`webhook-receiver.mjs`](webhook-receiver.mjs): receive SARA events (booking confirmed, takeover requested, lead qualified) and verify the HMAC signature. No dependencies, Node 20+.
- [n8n booking workflow](n8n-booking.md): verify signed `booking.confirmed` events and prepare one row per delivery in a Set node.
