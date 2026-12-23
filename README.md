# TaleWeaver

Personalized AI children's book site. Digital, softcover, and hardcover checkout run through Stripe. Paid physical orders are fulfilled by RPI Print.

## Run

```bash
npm install
npm run db:push
npm run dev
```

The app listens on `PORT` (default `5000`).

## Environment

Copy `.env.example` to `.env`. Never commit real secrets.

### Core

- `DATABASE_URL`
- `SESSION_SECRET`
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `ANTHROPIC_API_KEY`
- `GEMINI_API_KEY`

### Object storage

Production needs an S3-compatible bucket:

- `OBJECT_STORAGE_BUCKET`
- `OBJECT_STORAGE_ACCESS_KEY_ID`
- `OBJECT_STORAGE_SECRET_ACCESS_KEY`
- `OBJECT_STORAGE_REGION`
- `OBJECT_STORAGE_ENDPOINT` (optional; Cloudflare R2, MinIO, and similar)
- `OBJECT_STORAGE_PUBLIC_BASE_URL` (optional)

RPI Print downloads press-ready PDFs from time-limited HTTPS URLs. With S3-compatible storage the app mints pre-signed GET URLs that last 7 days. Use long-term access keys so those URLs stay valid for the full window.

Local development can omit the bucket variables and write files under `.local-object-storage/`. In that mode set `APP_PUBLIC_URL` to a public HTTPS origin so RPI can fetch `/api/print-assets/:token`.

### RPI Print

- `RPI_AUTH_HEADER` — the dashboard **Authorization Header** value, including the `Basic` prefix. The key selects sandbox vs production.
- `RPI_WEBHOOK_SECRET` — sandbox or production webhook secret from the API Keys page.
- `APP_PUBLIC_URL` — public HTTPS origin, for example `https://taleweaver.example`.
- `ADMIN_EMAILS` — comma-separated admin emails for `/admin`. `OWNER_EMAIL` is also accepted.
- `RPI_AUTO_SUBMIT` — default `false`. Paid physical orders generate PDFs and wait in `pending_review` until the owner approves. Set `true` only to submit to RPI without review.
- `RPI_SOFTCOVER_SKU` — default `BKPH_SCIW_STD_8.000x8.000IN_10PT_MT_40_100T_GLS_44`
- `RPI_HARDCOVER_SKU` — default `BKPH_HCIW_STD_8.000x8.000IN_80C_MT_40_100T_GLS_44`
- `RPI_SHIPPING_CLASSIFICATION` — default `standard`
- `RPI_API_BASE_URL` — default `https://open.api.rpiprint.com`
- `PRINT_ASSET_URL_TTL_SECONDS` — default 7 days
- `PRINT_ASSET_SIGNING_SECRET` — optional; falls back to `SESSION_SECRET`

Register this webhook URL on each RPI order automatically when `APP_PUBLIC_URL` is HTTPS:

`https://<your-app>/api/webhooks/rpi`

RPI requires HTTPS and rejects localhost. After schema changes, run `npm run db:push`.

## Admin dashboard

1. Set `ADMIN_EMAILS` (or `OWNER_EMAIL`) to the owner’s login email.
2. Create or sign in with that same email on the TaleWeaver site.
3. Open `/admin`.

The dashboard uses the existing email/password session. Admin pages and `/api/admin/*` routes check the allowlist on the server. Regular users receive 403.

Admin sections: overview, orders, pending print review, print/fulfillment, customers, books, and CSV export.

## Print-at-home booklet

A paid order can download the regular digital PDF plus a saddle-stitch booklet PDF. The booklet is imposed for US Letter landscape, with an A4 option, a single-sided variant, and a separate printing guide.

## Tests

```bash
npm test
```
