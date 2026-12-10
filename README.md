# SalesTrack

**More than a till. A clearer picture of your business.**

SalesTrack is a web-based point of sale and bookkeeping app for small retail shops in Kenya. It records sales, stock, customer credit, supplier bills and expenses, then produces profit and loss, financial position and cash flow statements from those same records.

- **Live:** https://salestrack.tech
- **Try it without signing up:** https://salestrack.tech/login?demo=1 (sample data, manager login)

The demo is a sample store. Its figures are sample data, not a real business, and are not audited.

## What it does

- **Point of sale:** cash, M-Pesa, card, split payments, pay later, hold and resume a sale. M-Pesa is recorded as a payment method (there is no STK push).
- **Stock:** products, stock levels, stock valuation at cost and at retail.
- **Money owed:** credit sales with customer balances and ageing, supplier balances with recorded payments.
- **Expenses:** by category, with monthly budgets and a month-end projection. Budgets warn the owner; they do not stop spending.
- **Statements:** profit or loss, financial position and cash flows, all calculated from one shared module (`beautyshop/src/lib/financials.js`) so the figures agree with each other. They are generated from till records. They are not audited and not reconciled to bank or M-Pesa statements. Owner's capital is entered by the owner.
- **Analytics:** profit and margin by product and category.
- **Public shop page:** a shareable page for each business.
- **Offline:** sales can be queued on the device and synced when the connection returns. Tested for one basic offline sale only; not proven across all devices and conditions.
- **WhatsApp:** receipts, price lists and supplier orders open WhatsApp with a ready message. The person presses send. Nothing is sent automatically.

## What it does not do

- No M-Pesa STK push, no bank integration, no official WhatsApp Business API.
- No automatic submission of invoices to KRA eTIMS.
- No AI features. Reports are rule-based calculations on recorded data.
- The lender summary is management information. Any ratio in it is illustrative. It is not an approval, a credit score or a guarantee.

## Status

Live, with two paying small businesses. Early stage. Built and maintained by one developer, using AI coding assistants for parts of the code.

SalesTrack grew out of GlamTrack, an earlier product for beauty shops. The repository name still reflects that.

| Plan | Monthly |
|---|---:|
| Starter | KES 2,999 |
| Growth | KES 4,999 |
| Enterprise | KES 6,999 |

A 7-day free trial needs no payment card.

## Stack

React 18, Vite, PocketBase (hosted on Fly.io), Vercel serverless functions, Dexie (IndexedDB) for the offline queue, Workbox (PWA).

## Where to look in the code

| Area | Path |
|---|---|
| Financial statements | `beautyshop/src/lib/financials.js` |
| Offline sale queue | `beautyshop/src/lib/offlineQueue.js` |
| Plan access rules | `beautyshop/src/lib/planAccess.js` |
| Server endpoints (sign-up, payments, staff, shops) | `beautyshop/api/` |
| Pages | `beautyshop/src/pages/` |

## Run locally

```bash
git clone https://github.com/alexwainaina33-arch/glamtrack-beautyshop.git
cd glamtrack-beautyshop/beautyshop
npm install
npm run dev
```

Set `VITE_PB_URL` to your own PocketBase server. Never commit credentials or `.env` files.

## Author

Alex Gachiki Wainaina, with 13 years of Kenyan accounting and bookkeeping work. Marketed by DOUBLEX SOFTWARE AND CONSULTANTS SOLUTIONS LTD, Kenya. https://doublexsoftware.com