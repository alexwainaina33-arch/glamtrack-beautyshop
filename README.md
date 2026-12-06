# SalesTrack

### Run your business from your phone.

**SalesTrack** is a mobile-first point-of-sale and business management platform built for small and growing businesses. It brings sales, inventory, customers, staff, appointments, financial reporting and customer engagement into one application.

Built in Kenya, SalesTrack is designed around the realities of businesses that depend on smartphones, operate with limited resources and sometimes have unreliable internet connectivity.

**Live application:** https://getsalestrack.vercel.app

**Try the demo:** https://getsalestrack.vercel.app/login

---

## The problem we're solving

Many small businesses still manage their operations using notebooks, spreadsheets and disconnected applications.

Business owners need more than a way to record sales. They need to understand their stock, expenses, customers, staff performance and actual financial position.

SalesTrack brings these operations together so business owners can manage their businesses and make better decisions from their phones.

## What makes SalesTrack different

SalesTrack is not just a cash register. It combines a POS, inventory system, customer management, staff tools, public business website, appointment booking and financial reporting.

### 1. Point of Sale and sales management

- Record cash, card and M-Pesa sales.
- Hold and resume multiple sales.
- Handle product variants.
- Calculate gross profit on individual sales.
- Generate digital receipts.
- View sales history and transaction details.
- Process sales refunds.
- Filter and review sales by date.
- Support barcode and product-code workflows.
- Reconcile cash and review payment collections.

### 2. Inventory and product management

- Manage products, categories and product information.
- Track stock quantities and stock movements.
- Monitor inventory levels and low-stock items.
- Manage product variants.
- Maintain supplier information.
- Track stock valuation.
- Generate and print barcode and QR-based product labels.
- Support barcode/SKU-based product identification.
- Monitor stock movement and purchasing information.

### 3. Financial management and reporting

SalesTrack provides business owners with financial visibility beyond daily sales totals.

- Profit and Loss reporting.
- Balance Sheet calculations.
- Cash Flow Statement calculations.
- Expense management.
- Cash reconciliation.
- Gross profit reporting.
- Inventory valuation.
- Accounts receivable ageing.
- Sales and financial summaries.
- CSV exports for sales and customer information.

The financial reporting engine uses a shared financial calculation module for its core statements.

### 4. Lender-ready business information

SalesTrack includes reporting tools designed to help businesses understand and present their financial performance.

- Six-month Profit and Loss reporting.
- Lender-oriented reporting pack.
- Debt Service Coverage Ratio (DSCR) calculator.
- Accounts receivable ageing.
- Revenue and business performance information.

These tools help business owners organise financial information when evaluating financing opportunities.

### 5. Customer management and retention intelligence

SalesTrack helps businesses understand their customers, not just record transactions.

- Customer profiles and purchase history.
- Customer loyalty points.
- Customer spending analysis.
- Customer cohort retention analysis.
- 30-, 60- and 90-day retention views.
- Customer churn indicators based on changes in purchasing patterns.
- Recent customer activity and sales information.
- Customer data exports.

Its customer intelligence features can highlight customers whose recent spending has declined compared with their historical spending, helping business owners identify opportunities for follow-up.

### 6. Staff, commissions and attendance

SalesTrack provides tools for businesses that operate with employees or service providers.

- Staff accounts and role-based access.
- Owner, manager, cashier and viewer roles.
- Staff commission calculations.
- Percentage-based and fixed commission options.
- Attendance clock-in and clock-out.
- Staff performance leaderboards.
- Monthly sales targets.
- Commission payout recording.
- Staff performance monitoring.

### 7. Public business websites

Every business can have a public-facing shop page where customers can discover its products and services.

Features include:

- Business branding and logo.
- Cover images and business information.
- Public product catalogue.
- Product and service presentation.
- Business hours and open/closed status.
- Staff profiles.
- Customer reviews and ratings.
- Owner responses to customer reviews.
- Review approval workflow.
- Average rating and star distribution.
- Business gallery with before-and-after presentation.
- WhatsApp and contact actions.
- Downloadable price lists.

The public shop gives small businesses a digital presence without requiring them to build a separate website.

### 8. Online appointment booking

For service-based businesses, SalesTrack provides public appointment booking.

- Public booking page.
- Customers can book without creating an account.
- Multi-service booking cart.
- Staff selection.
- Appointment management.
- Booking and reassignment workflows.
- QR-based scan-to-book access.
- WhatsApp-oriented customer communication.

This makes it easier for customers to discover services and request appointments from their phones.

### 9. WhatsApp business workflows

SalesTrack incorporates WhatsApp into customer and business communication workflows.

Examples include:

- Digital receipt sharing.
- Low-stock notifications.
- Booking confirmations and reminders.
- Staff booking notifications.
- Customer review follow-up.
- Owner notifications when customers submit reviews.
- Customer contact actions.
- Business sharing and promotional workflows.

WhatsApp is particularly relevant to businesses in markets where customers and business owners already rely heavily on messaging.

### 10. Business insights and performance monitoring

SalesTrack includes tools that help business owners understand business activity.

- Revenue trend charts.
- Daily business insights.
- Dead-hours analysis.
- Customer retention indicators.
- Top products by gross profit margin.
- Business health indicators.
- Appointment-based revenue forecasting.
- Dashboard performance summaries.

The appointment forecast uses scheduled appointments and their recorded values to estimate upcoming appointment revenue.

### 11. Offline-first and mobile-first design

SalesTrack is built as a Progressive Web Application (PWA).

- Designed for smartphone screens.
- Can be installed from a compatible browser.
- Uses local browser storage for offline workflows.
- Includes an offline sales queue built with Dexie.js and IndexedDB.
- Supports sales workflows when internet connectivity is unavailable.
- Provides a path for queued offline activity to be synchronised when connectivity returns.

The objective is to help businesses continue serving customers even when connectivity is unreliable.

### 12. Subscription and business access management

SalesTrack includes subscription-oriented application controls.

- Seven-day free trial.
- Starter, Growth and Enterprise plans.
- Plan-based feature access.
- Subscription and renewal management.
- Read-only access restrictions when a subscription or trial expires.
- Referral and customer-retention features.

---

## Pricing

| Plan | Monthly | Annual |
|---|---:|---:|
| Starter | KES 2,999 | KES 29,990 |
| Growth | KES 4,999 | KES 49,990 |
| Enterprise | KES 6,999 | KES 69,990 |

Annual pricing provides two months free compared with twelve monthly payments.

A seven-day free trial is available without requiring a payment card.

Feature availability depends on the selected plan.

## Technology stack

| Technology | Purpose |
|---|---|
| React 18 | User interface |
| Vite | Frontend development and build tooling |
| PocketBase | Backend and application data |
| Dexie.js | Local IndexedDB storage and offline workflows |
| Vercel | Frontend hosting and serverless endpoints |
| Sentry | Application error monitoring |
| Workbox | Progressive Web App support |

SalesTrack uses a Progressive Web App architecture rather than requiring customers to install a conventional native mobile application.

## Architecture and project organisation

The repository contains the SalesTrack application in the `beautyshop` directory.

```text
glamtrack-beautyshop/
|
|-- README.md
|-- .gitignore
|
|-- beautyshop/
|   |-- api/
|   |-- public/
|   |-- scripts/
|   |-- src/
|   |   |-- components/
|   |   |-- context/
|   |   |-- lib/
|   |   |-- pages/
|   |-- package.json
|   |-- vite.config.js
```

The application is organised into dedicated business modules, shared components, application services and serverless API endpoints.

## Run locally

### Requirements

- Node.js
- npm
- Git

### 1. Clone the repository

```bash
git clone https://github.com/alexwainaina33-arch/glamtrack-beautyshop.git
```

### 2. Enter the application directory

```bash
cd glamtrack-beautyshop/beautyshop
```

### 3. Install dependencies

```bash
npm install
```

### 4. Configure the environment

Configure the required environment variables for your own development environment.

The frontend uses:

```text
VITE_PB_URL
```

This should point to your PocketBase server.

Do not commit private credentials, API secrets or production environment files.

### 5. Start the development server

```bash
npm run dev
```

### 6. Build for production

```bash
npm run build
```

## Current product status

SalesTrack is a live application with two paying business customers.

The platform continues to evolve through ongoing product development and improvements to real business workflows.

The project is independently developed in Kenya.

## About the founder

SalesTrack is developed by Alex Gachiki Wainaina, an independent Kenyan software developer and entrepreneur.

The project brings together practical business operations knowledge and software development to address challenges faced by small businesses.

## Try SalesTrack

**Live application:** https://getsalestrack.vercel.app

**Demo login:** https://getsalestrack.vercel.app/login

---

*Built in Kenya, for businesses that want to run smarter.*