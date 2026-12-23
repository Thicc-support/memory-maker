# TaleWeaver Launch Checklist

## Product position
TaleWeaver sells story-first family keepsake books: real people, real memories, careers, service, trips, pets, and family adventures turned into child-friendly illustrated books. Photos are optional supporting references, not the whole product.

## Ready in code
- Landing page explains the story-first keepsake offer.
- Homepage shows concrete book ideas: Dad's career, Grandpa's military service, Aunt Judy's Europe adventure, family trips, legacy stories.
- Creation flow asks for title choice, cover direction, story category, helpful photo uploads, age/page length, and illustration style.
- Pricing is aligned across customer-facing pages and checkout:
  - Digital Keepsake: $19.99
  - Softcover Keepsake: $39.99
  - Hardcover Keepsake: $59.99
- Stripe checkout route creates payment sessions for digital/softcover/hardcover.
- Stripe success page verifies the checkout session and marks the order paid even if the webhook is delayed.
- Stripe shipping details are saved onto print orders when available.
- Paid softcover and hardcover orders generate press-ready PDFs and wait for owner review before RPI Print submission.

## Required Replit Secrets before taking real customers
Do not paste secret values into chat. Add them in Replit Secrets.

Required:
- `DATABASE_URL`
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `ANTHROPIC_API_KEY` (Decision #2 default story provider)
- `GEMINI_API_KEY` (Decision #2 default illustration provider)

Decision #2 provider defaults (Dec 22, 2026):
- Story text: `STORY_PROVIDER` unset or `anthropic` uses Anthropic Claude Sonnet 5.6
  - `ANTHROPIC_MODEL` default `claude-sonnet-5-6`
  - Do not send `temperature`, `top_p`, or `top_k` to Sonnet 5.x
  - Optional `ANTHROPIC_MAX_TOKENS` (default `4096`)
- Illustrations: `IMAGE_PROVIDER` unset, `gemini`, or `google` uses Google Gemini Nano Banana 3
  - `GEMINI_IMAGE_MODEL` default `gemini-nano-banana-3`
  - Supported override: `GEMINI_IMAGE_MODEL=gemini-3.1-flash-image` (Nano Banana 2)

Optional OpenAI fallbacks:
- `STORY_PROVIDER=openai` with `OPENAI_STORY_MODEL` default `gpt-6.2-sol`
- `IMAGE_PROVIDER=openai` with `OPENAI_IMAGE_MODEL` default `gpt-image-2.6-flare` (`gpt-image-2.6-sunburst` for fine detail)
- `AI_INTEGRATIONS_OPENAI_API_KEY`
- `AI_INTEGRATIONS_OPENAI_BASE_URL` if using a non-default OpenAI-compatible endpoint

Generated book image storage (required in production):
- `OBJECT_STORAGE_BUCKET`
- `OBJECT_STORAGE_ACCESS_KEY_ID`
- `OBJECT_STORAGE_SECRET_ACCESS_KEY`
- `OBJECT_STORAGE_REGION` (defaults to `auto` when a custom endpoint is set, otherwise `us-east-1`)
- `OBJECT_STORAGE_ENDPOINT` (optional; for Cloudflare R2, Backblaze B2, MinIO, GCS S3-compat, or another custom endpoint)
- `OBJECT_STORAGE_PUBLIC_BASE_URL` (optional; prefer a private bucket and the owner-checked `/api/books/:id/pages/:pageIndex/image` route)
- `GENERATION_CONCURRENCY` (optional; default `2`)

Development can omit the object storage variables and write generated illustrations under `.local-object-storage/`. Production refuses that local fallback.

Print fulfillment (RPI Print):
- `RPI_AUTH_HEADER` (dashboard Authorization Header; sandbox key first)
- `RPI_WEBHOOK_SECRET`
- `APP_PUBLIC_URL` (HTTPS origin used for the RPI webhook and local print-asset links)
- `OWNER_EMAIL` for the print review screen
- `RPI_AUTO_SUBMIT=false` (default; owner review is required)
- Optional SKU overrides: `RPI_SOFTCOVER_SKU`, `RPI_HARDCOVER_SKU`
- Object storage must mint HTTPS URLs RPI can download, or local signed `/api/print-assets/:token` links on `APP_PUBLIC_URL`

## Stripe setup needed
- Use test mode first.
- Add webhook endpoint: `/api/webhooks/stripe`.
- Listen for `checkout.session.completed`.
- Put the webhook signing secret into `STRIPE_WEBHOOK_SECRET`.
- Run one test purchase for each product type: digital, softcover, hardcover.

## Before public launch
- Confirm database migrations are pushed with `npm run db:push` (this adds the `generation_jobs` table used by background book generation).
- Confirm story generation works with real AI keys.
- Confirm image generation works with real AI keys.
- Confirm Stripe checkout redirects successfully.
- Confirm the success page shows order status as `paid`.
- Confirm a paid digital order can download `GET /api/books/:id/pdf` and that unpaid owners cannot.
- Confirm print orders keep shipping address.
- Confirm Stripe Checkout shipping is limited to US and CA.
- Run `npm run db:push` after pulling so order fulfillment and tracking columns exist.
- Place a sandbox RPI Print order and confirm the webhook updates status and tracking.
- Sign in as `OWNER_EMAIL` and approve the first live print orders at `/admin/print-review`.

## Recommended first sellable offer
Sell digital first while print fulfillment is guarded:

"Create a personalized digital storybook keepsake for $19.99. Turn Dad's career, Grandpa's service, Aunt Judy's trip, or your family adventure into a magical book children can read and remember."
