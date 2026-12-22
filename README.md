# WhatsApp ordering bot

A demo bot that takes orders over WhatsApp: catalog, cart, delivery and payment, all inside the chat. It runs on Cloudflare Workers and is written in TypeScript with no runtime dependencies.

The catalog uses real products from Japi, a sweets shop, as sample content. Prices are made up and Japi does not operate this bot. The conversation is in Spanish.

## What it does

- Shows the catalog as interactive lists, or as a native form with WhatsApp Flows.
- Understands free text such as "quiero 3 gomitas de toronja".
- Asks for whatever is missing: quantity, flavor, personalization, delivery address.
- Closes the order with a Stripe payment link, a bank transfer or a confirmation from the shop.
- Notifies the shop and keeps a password-protected order panel at `/pedidos`.
- Reminds customers who leave an order unfinished.

## How it works

```
WhatsApp -> Meta webhook -> Worker -> Durable Object (one per phone number)
                                   -> Workers AI (free text to order items)
                                   -> D1 (orders)
                                   -> Stripe Checkout -> signed webhook
```

Decisions worth explaining:

- **Durable Objects instead of KV for the conversation.** KV can return an old value for up to a minute, and the bot repeated the menu.
- **The language model never writes to the customer.** It only returns structured items. The code checks them against the catalog and uses the real prices, so the bot cannot promise something the shop does not sell.
- **Repeated webhooks are ignored.** Meta retries deliveries, and a repeated "finish order" would create two orders.
- **Stripe signatures are verified** before an order is marked as paid.

## Code

| File | Purpose |
| --- | --- |
| `src/index.ts` | Routes and webhook entry point |
| `src/flow.ts` | Conversation steps |
| `src/conversation.ts` | Durable Object: state, duplicates, reminders |
| `src/ai.ts` | Free text to order items |
| `src/whatsapp.ts` | WhatsApp Cloud API calls |
| `src/stripe.ts`, `src/stripe-webhook.ts` | Payments |
| `src/db.ts`, `src/pages.ts` | Orders and panel |
| `src/site.ts`, `src/catalog.ts` | Shop details, texts and products |

## Run it

You need a Cloudflare account and a Meta app with WhatsApp enabled.

```bash
npm install
npm run typecheck
npm run dev
```

Set the plain variables in `wrangler.jsonc` and these secrets in Cloudflare, or in `.dev.vars` for local use:

| Secret | Needed for |
| --- | --- |
| `WHATSAPP_TOKEN`, `VERIFY_TOKEN` | WhatsApp |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Payments. Use test keys |
| `ADMIN_USER`, `ADMIN_PASSWORD` | Order panel. Without them the route is disabled |

Point the Meta webhook to `/webhook` and the Stripe webhook to `/stripe-webhook`. Deploy with `npm run deploy`.

## Limits

- There are no automated tests yet.
- Prices are samples and Stripe is meant to run in test mode.
- WhatsApp Web does not support Flows, so the interactive list is the fallback.
