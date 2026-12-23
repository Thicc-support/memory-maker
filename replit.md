# TaleWeaver - Custom AI Family Books

## Overview

TaleWeaver is a full-stack web application that turns family memories into custom AI-illustrated children's books. Users go through a guided chat interface where an AI interviewer asks questions about their stories, memories, and values. The app then generates a personalized narrative with custom illustrations, which can be previewed as a digital book and ordered as a physical printed copy (digital, softcover, or hardcover).

The application follows a monorepo structure with a React frontend, Express backend, and PostgreSQL database.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Directory Structure
- `client/` — React frontend (Vite-based SPA)
- `server/` — Express backend API
- `shared/` — Shared types and database schema (used by both client and server)
- `migrations/` — Drizzle database migrations
- `script/` — Build scripts

### Frontend Architecture
- **Framework**: React with TypeScript, bundled by Vite
- **Routing**: Wouter (lightweight client-side router) with three main pages: Home (`/`), Create (`/create`), Profile (`/profile`)
- **State Management**: TanStack React Query for server state; local React state for UI
- **Styling**: Tailwind CSS v4 (using `@tailwindcss/vite` plugin) with CSS variables for theming. Uses a warm "storybook" color palette with cream backgrounds and deep ink text.
- **UI Components**: shadcn/ui (new-york style) built on Radix UI primitives. Components live in `client/src/components/ui/`.
- **Animations**: Framer Motion for page transitions and interactive elements
- **Fonts**: DM Sans (body) and Fraunces (headings) from Google Fonts
- **Auth**: Custom `useAuth` hook in `client/src/lib/auth.ts` manages session-based authentication with a global listener pattern for state sharing across components

### Backend Architecture
- **Framework**: Express 5 on Node.js with TypeScript (run via `tsx`)
- **API Pattern**: RESTful JSON API under `/api/` prefix. Routes defined in `server/routes.ts`.
- **Authentication**: Passport.js with Local Strategy, session-based auth stored in PostgreSQL via `connect-pg-simple`. Passwords hashed with scrypt.
- **Storage Layer**: `IStorage` interface in `server/storage.ts` with `DatabaseStorage` implementation using Drizzle ORM. This abstraction allows swapping storage backends.
- **Dev Server**: Vite dev server is integrated as middleware during development (`server/vite.ts`). In production, pre-built static files are served from `dist/public` (`server/static.ts`).

### Database
- **Database**: PostgreSQL (required, referenced by `DATABASE_URL` environment variable)
- **ORM**: Drizzle ORM with `drizzle-zod` for schema validation
- **Schema** (`shared/schema.ts`): Main tables:
  - `users` — id (UUID), email, name, password hash, emailVerified, verificationToken, createdAt
  - `drafts` — id (UUID), userId (FK), title, various story metadata fields (recipient, theme, bookType, etc.), messages (JSONB array for chat history), photos (text array), step, progress, interviewAnswers (JSONB), updatedAt
  - `books` — id (UUID), userId (FK), title, recipientName, theme, style, format, status, pages (JSONB), draftId, createdAt
  - `orders` — id (UUID), userId (FK), bookId (FK), format, status, amount (cents), stripeSessionId, stripePaymentId, shippingAddress (JSONB), fulfillmentStatus, rpiCustomerOrderId, rpiOrderStatus, trackingNumber, trackingCarrier, trackingUrl, printError, createdAt
  - `favorites` — id (UUID), userId (FK), bookId (FK), theme, style, createdAt
  - `uploads` — id (UUID), userId (FK), filename, path, mimeType, size, createdAt
  - `story_profiles` — id (UUID), userId (FK), name, relationship, age, personality, appearance, interests, catchphrases, favoriteThemes (text[]), storyHistory (JSONB array of past book summaries), aiNotes, createdAt, updatedAt
  - `customer_insights` — id (UUID), userId (FK, unique), totalSpent, totalBooks, totalOrders, preferredThemes/Styles/Formats (text[]), averageBookLength, recipientAges (text[]), lastPurchaseDate, purchaseFrequency, aiSummary, behaviorLog (JSONB), updatedAt
  - `ai_usage_events` — durable per-user AI quota and rate-limit records
  - `generation_jobs` — persistent background book-generation jobs (`queued` | `running` | `completed` | `failed`) with page progress, safe errors, and retry payload
- **Migrations**: Use `drizzle-kit push` (`npm run db:push`) to sync schema to database. After pulling Batch 2, run `npm run db:push` so `generation_jobs` exists before starting the server.

### API Routes
- `POST /api/auth/register` — Create account
- `POST /api/auth/login` — Log in
- `POST /api/auth/logout` — Log out
- `GET /api/auth/me` — Get current user
- `POST /api/auth/change-password` — Change password (requires currentPassword, newPassword)
- `GET /api/drafts` — List user's drafts
- `POST /api/drafts` — Create draft
- `GET /api/drafts/:id` — Get single draft
- `PATCH /api/drafts/:id` — Update draft
- `DELETE /api/drafts/:id` — Delete draft
- `GET /api/books` — List user's books
- `GET /api/books/:id` — Get single book, including `canDownloadPdf` / `hasPaidDigitalOrder`
- `GET /api/books/:id/pdf` — Download the digital keepsake PDF for a paid digital order owner
- `POST /api/books` — Create book (auto-tracks customer insights)
- `PATCH /api/books/:id` — Update book
- `POST /api/books/:id/regenerate-page` — Regenerate illustration for a page
- `PATCH /api/books/:id/page/:pageIndex` — Update page text
- `POST /api/uploads` — Upload photos (multipart, max 5 files)
- `POST /api/generate/story` — Generate story pages from draft data
- `POST /api/generate/illustration` — Generate single illustration
- `POST /api/generate/book` — Queue background book generation and return `202` with `{ jobId, status, totalPages, completedPages }`
- `GET /api/generation-jobs/:id` — Poll generation progress for the signed-in owner
- `POST /api/generation-jobs/:id/retry` — Retry a failed generation job for the signed-in owner
- `GET /api/books/:id/pages/:pageIndex/image` — Owner-checked generated illustration bytes
- `GET /api/orders` — List user's orders
- `POST /api/orders` — Create order (auto-tracks customer insights)
- `GET /api/favorites` — List favorites
- `POST /api/favorites` — Add favorite
- `DELETE /api/favorites/:id` — Remove favorite
- `GET /api/story-profiles` — List user's story profiles
- `POST /api/story-profiles` — Create story profile
- `GET /api/story-profiles/:id` — Get single profile
- `PATCH /api/story-profiles/:id` — Update story profile
- `DELETE /api/story-profiles/:id` — Delete story profile
- `GET /api/insights` — Get customer insights for current user
- `POST /api/checkout/create-session` — Stripe Checkout for book order; returns `{ url }`
- `POST /api/checkout/create-subscription` — Stripe Checkout for subscription (`tier: storyteller | family`)
- `POST /api/checkout/portal` — Stripe Billing Portal session
- `POST /api/webhooks/stripe` — Stripe webhook (raw body); handles `checkout.session.completed` and subscription updates
- `POST /api/webhooks/rpi` — RPI Print webhook (HMAC-SHA256); updates print status and tracking
- `GET /api/print-assets/:token` — Time-limited local print PDF download used when object storage cannot mint S3 pre-signed URLs
- `GET /api/admin/print-orders` — Owner-only list of print orders waiting for review
- `POST /api/admin/print-orders/:id/approve` — Owner approves a reviewed order and submits it to RPI Print
- `POST /api/admin/print-orders/:id/reject` — Owner holds an order and records a review note
- `GET /api/orders/:id` — Get single order (used by /order/success page)

All routes (except auth and webhook) require authentication via `requireAuth` middleware.

### Pages
- `/` Home, `/create`, `/profile`, `/book/:id`, `/pricing`, `/terms`, `/privacy`, `/refund`, `/order/success`
- `/admin`, `/admin/orders`, `/admin/print-review`, `/admin/fulfillment`, `/admin/customers`, `/admin/books` — admin dashboard, allowlisted by `ADMIN_EMAILS`

### AI Memory System
- Story profiles store character details (personality, appearance, interests) and accumulate story history across books
- When generating a book with a profileId, the AI receives the character's full profile and summaries of their previous adventures
- The AI is instructed to reference past adventures, show character growth, and not repeat plots
- Customer insights auto-track preferences (themes, styles, formats) and spending to personalize recommendations

### Build System
- **Development**: `npm run dev` starts the Express server with Vite middleware for HMR
- **Production Build**: `npm run build` runs `script/build.ts` which builds the client with Vite and bundles the server with esbuild (output to `dist/`). Key dependencies are bundled to reduce cold start times.
- **Production Start**: `npm start` runs `node dist/index.cjs`

### Key Design Decisions
1. **Shared schema between client and server** — The `shared/` directory contains Drizzle schema and Zod validators used by both sides, ensuring type safety across the stack.
2. **Session-based auth over JWT** — Sessions stored in PostgreSQL for simplicity and security; no token refresh logic needed on the client.
3. **Monorepo with unified build** — Single `package.json` manages both client and server dependencies, simplifying deployment on Replit.
4. **Path aliases** — `@/` maps to `client/src/`, `@shared/` maps to `shared/`, configured in both `tsconfig.json` and `vite.config.ts`.

## External Dependencies

### Required Services
- **PostgreSQL Database** — Required. Connection string must be provided via `DATABASE_URL` environment variable. Used for all data storage and session management.

### Environment Variables
- `DATABASE_URL` — PostgreSQL connection string (required)
- `SESSION_SECRET` — Secret for session encryption (falls back to a dev default)
- `STRIPE_SECRET_KEY` — Stripe API secret key (required for payments)
- `STRIPE_PUBLISHABLE_KEY` — Stripe publishable key (frontend, not currently used; Checkout is server-redirected)
- `STRIPE_WEBHOOK_SECRET` — Stripe webhook signing secret (required; webhook fails closed without it)
- `STORY_PROVIDER` — Decision #2 default `anthropic` when unset. Set `openai` to use the OpenAI story fallback
- `ANTHROPIC_API_KEY` — Required for the default Anthropic story provider
- `ANTHROPIC_MODEL` — Default `claude-sonnet-5-6` (Claude Sonnet 5.6). Sonnet 5.x requests omit `temperature`, `top_p`, and `top_k`
- `ANTHROPIC_MAX_TOKENS` — Optional story output cap (default `4096`) because Sonnet 5.6 adaptive thinking is always on
- `IMAGE_PROVIDER` — Decision #2 default `gemini` when unset. `google` is accepted as an alias. Set `openai` to use the OpenAI image fallback
- `GEMINI_API_KEY` — Required for the default Gemini illustration provider
- `GEMINI_IMAGE_MODEL` — Default `gemini-nano-banana-3` (Nano Banana 3). Supported override: `gemini-3.1-flash-image` (Nano Banana 2)
- `OPENAI_STORY_MODEL` — Optional OpenAI story fallback model (default `gpt-6.2-sol`)
- `OPENAI_IMAGE_MODEL` — Optional OpenAI image fallback model (default `gpt-image-2.6-flare`; `gpt-image-2.6-sunburst` for fine detail)
- `AI_INTEGRATIONS_OPENAI_API_KEY` — Required only when using an OpenAI story or image provider
- `AI_INTEGRATIONS_OPENAI_BASE_URL` — Optional OpenAI-compatible base URL
- `OBJECT_STORAGE_BUCKET` — S3-compatible bucket for generated book illustrations (required in production)
- `OBJECT_STORAGE_ACCESS_KEY_ID` — Object storage access key (required in production)
- `OBJECT_STORAGE_SECRET_ACCESS_KEY` — Object storage secret key (required in production)
- `OBJECT_STORAGE_REGION` — Optional region; defaults to `auto` with a custom endpoint, otherwise `us-east-1`
- `OBJECT_STORAGE_ENDPOINT` — Optional custom S3-compatible endpoint (R2, B2, MinIO, GCS)
- `OBJECT_STORAGE_PUBLIC_BASE_URL` — Optional public base URL; private owner-checked serving is preferred
- `GENERATION_CONCURRENCY` — Optional illustration concurrency (default `2`)
- `APP_PUBLIC_URL` — Public HTTPS origin for RPI webhooks and local print-asset URLs
- `RPI_AUTH_HEADER` — RPI Print Authorization Header from the dashboard (includes `Basic`)
- `RPI_WEBHOOK_SECRET` — RPI Print webhook HMAC secret
- `ADMIN_EMAILS` — Comma-separated admin emails for `/admin`. `OWNER_EMAIL` is also accepted.
- `RPI_AUTO_SUBMIT` — Set `true` to skip owner review and submit paid print orders automatically
- `RPI_SOFTCOVER_SKU` / `RPI_HARDCOVER_SKU` — Optional manufacturing SKU overrides
- `PRINT_ASSET_URL_TTL_SECONDS` — Signed print PDF lifetime (default 7 days)

The same object storage adapter can later back SPEC-04 one-time character reference images by storing them under a dedicated prefix and attaching a bucket TTL lifecycle rule. This Batch 2 change does not alter the existing upload routes.

### Key NPM Dependencies
- **Frontend**: React, Wouter, TanStack React Query, Framer Motion, shadcn/ui (Radix UI), Tailwind CSS, embla-carousel-react, react-day-picker, recharts, vaul (drawer)
- **Backend**: Express 5, Passport.js, passport-local, express-session, connect-pg-simple, Drizzle ORM, pg (node-postgres), zod
- **Build Tools**: Vite, esbuild, tsx, drizzle-kit

### Potential AI Integrations
Story generation defaults to Anthropic Claude Sonnet 5.6 (`claude-sonnet-5-6`). Illustrations default to Google Gemini Nano Banana 3 (`gemini-nano-banana-3`) through `@google/genai`. OpenAI remains an optional fallback (`gpt-6.2-sol` / `gpt-image-2.6-flare`).