# Gridcart: Project Status and Handoff

Read this first when starting a new session. It is written so someone with no memory of earlier work can continue.
Last updated: 2026-11-28. Check `git log --oneline -15` for the latest commits.

## 0. Resume checklist

1. Read this file, then [REQUIREMENTS.md](REQUIREMENTS.md), [DATABASE.md](DATABASE.md) and [DESIGN.md](DESIGN.md). They are the approved sources of truth.
2. Run `git status` and `git log --oneline -15` in `D:\Project`. Confirm the working tree is clean.
3. Check the toolchain (section 4) and that `backend\.env` exists (section 5). If `.env` is missing, the user must run `backend\scripts\setup-db.ps1` (it asks for the PostgreSQL superuser password in their own terminal).
4. Run the backend tests (`npm.cmd test` in `backend`). All 279 should pass (about 7 minutes) before new work.
5. Continue with the first unfinished item in section 9 (Backlog): **Step 4 (order management and notifications)** or Step 5 (customer accounts), as the user chooses. Step 3 (cart, checkout, payments, frontend) is done.
6. The user's Razorpay **test** keys (regenerated 2026-12-06) are in `backend\.env`. Never print them. The webhook secret is still empty, so the webhook route answers 503 until a public URL exists (section 5). Payments can still be tested locally through the verify endpoint.

## 1. What the project is

Gridcart is an online gift store for customers across India. Shoppers browse gifts, optionally upload their own photo to personalise a product (lamps, frames and similar), pay online with Razorpay, and track the order. The owner (a non-technical friend of the developer) manages products, stock and orders from an admin dashboard and never touches the database.

- Roles: `CUSTOMER` (guest or registered) and `ADMIN`.
- GitHub: `Sukumar19/gridcart`, a **public** repository (the user's decision). Never commit secrets, uploads, product photos or `.env` files; Git history is permanent.
- The user is the developer and is learning. They want phase-by-phase guidance with the reasoning explained, short answers, no emojis, and no assumptions about business facts (ask instead).

## 2. Decisions already made (details in REQUIREMENTS.md section 2)

| Area | Decision |
|---|---|
| Brand | Gridcart. Colours from the logo and approved template: brown `#6C2704`, cream `#FCF5EA`, peach `#F8E7D0`, brand orange `#FA6903` (graphics only), action orange `#C2410C` (buttons and links), amber `#FDC96A`. Font: Inter. Earlier red/green palette was dropped. |
| Menu | Browse by type (Lamps & lights, Photo frames, Crystal gifts, Roses & flowers, Soft toys & figurines, Anime collectibles, Spiritual & car dashboard, Home & kitchen, Keychains), with occasion and recipient filters. "Personalised" is a badge and filter, not a category. |
| Checkout | Guest checkout and accounts. Razorpay only, no Cash on Delivery. No gift extras (no gift message, wrap or scheduled delivery) at launch. Reviews and wishlist after launch. |
| Money | Prices include GST. `NUMERIC(12,2)` rupees; the API sends money as strings such as `"499.00"`. |
| Shipping | India only. Flat fee Rs 40, free from Rs 499 (treated as 499 and over). Values live in `store_settings`, not in code. |
| Delivery | 3 to 5 days (confirm whether this includes making personalised items). Production time not yet given. |
| Returns | No returns, except damaged, defective or wrong items reported within 48 hours with photos (replacement or refund). The "Easy Returns" claim must not be shown. |
| Invoices | Automatic PDF GST invoice emailed with every order (`invoices` table exists). |
| Business | Gridcart, 12/15 Mannappan Lane, Old Washermanpet, Chennai 600021, Tamil Nadu. Legal name, GSTIN, support email and phone are **still needed**. |
| Catalogue | 28 launch products (the ones with photos). 51 more folders wait for photos. Placeholder price Rs 100 and placeholder stock 10 are for development only; products stay DRAFT until the owner sets real prices. |
| Photos | Kept **local** during development. Everything is uploaded to Cloudinary at the very end. |
| Design approach | Hybrid: the four template screens (home, products, product page, cart) follow the template image; every other screen is specified in DESIGN.md and reviewed in the browser. No full Figma prototypes. |

## 3. Repository layout

```
D:\Project
  README.md, .gitignore, .gitattributes
  docs\            REQUIREMENTS.md, DATABASE.md, DESIGN.md, PROJECT_STATUS.md (this file)
  backend\         Express + TypeScript API
    prisma\        schema.prisma, migrations\ (one init migration), seed.ts
    scripts\       setup-db.ps1, create-admin.ts, import-product-images.ts
    src\           app.ts, server.ts, config\env.ts, lib\, middleware\, services\,
                   controllers\, routes\, validators\, utils\, types\
    tests\         vitest + supertest suites, helpers
    uploads\       local product photos (git-ignored)
  frontend\        Next.js app: storefront (app\(shop)) and admin (app\admin)
  assets\          product photos, logos, product-inventory.csv (git-ignored)
```

Git ignores: `assets/`, `.env*` (except `.env.example`), `node_modules`, `dist`, `.next`, `backend/uploads/`, `backend/private-uploads/`, `backend/src/generated/`, and a few stray root files.

## 4. Toolchain and how to run things (Windows, PowerShell)

- Node v26.13.1, npm 11.20, Git 2.56, PostgreSQL 17.12 (Windows service `postgresql-x64-17`, port 5432). `psql` is not on PATH: `C:\Program Files\PostgreSQL\17\bin\psql.exe`.
- **PowerShell blocks `npm.ps1`. Always use `npm.cmd` and `npx.cmd`.** Do not change the execution policy.
- Backend (`D:\Project\backend`): `npm.cmd run dev` (port 4000), `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run db:seed`, `npm.cmd run images:import`, `npm.cmd run admin:create`.
- Frontend (`D:\Project\frontend`): `npm.cmd run dev` (port 3000), `npm.cmd run lint`, `npm.cmd run build`.
- Versions: Express 5.3, TypeScript 7, Prisma 7.10.1 (stay on 7; Prisma 8 is a release candidate), zod 4, argon2, sharp, vitest 5, supertest. Frontend: Next.js 16.4.6, React 19.3, Tailwind 4.3.3. `frontend\AGENTS.md` warns that this Next.js version differs from older ones: read `node_modules/next/dist/docs/` before writing Next.js code.
- VS Code was opened on `D:\Project\frontend` only. Opening `D:\Project` as the workspace makes search tools see the whole project.

## 5. Environment, secrets and accounts

- `backend\.env` is git-ignored and was generated by `scripts\setup-db.ps1`. Keys: `NODE_ENV`, `PORT` (4000), `FRONTEND_URL` (http://localhost:3000), `DATABASE_URL`, `AUTH_SECRET`, optional `PUBLIC_API_URL`, `UPLOAD_DIR`, `PRIVATE_UPLOAD_DIR` (customer photos, default `private-uploads`), `SESSION_TTL_DAYS`, `ADMIN_SESSION_TTL_HOURS`, and `RAZORPAY_*` and `CLOUDINARY_*` entries. See `backend\.env.example`.
- Razorpay **test** keys are in `backend\.env`, put there by the user (never print them). The earlier pair was exposed in a screenshot and the user regenerated it on 2026-12-06. `config/env.ts` reads `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` (all optional; an empty line counts as not set). Without keys, `POST /orders/:id/pay` answers 503. **The webhook secret is empty on purpose for now:** Razorpay cannot call `localhost` (and blocks tunnel services such as ngrok), so webhooks can only be set up once the API has a public URL (a staging deploy). Then create the webhook in the Razorpay dashboard (Test mode) with the URL `<API>/api/webhooks/razorpay`, the events `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`, and put the secret you choose into `RAZORPAY_WEBHOOK_SECRET`. Until then the browser's verify call confirms payments, and the expiry job (which asks Razorpay) catches any that the browser never reported. For live mode the same variables hold the live keys.
- **Never ask the user to paste secrets (passwords, keys, tokens) into chat.** The user types them into their own terminal or edits `.env` themselves. Scripts that need secrets prompt in the user's terminal.
- The local PostgreSQL superuser password is known to the user and must never be written to any file. The app uses its own generated user `gridcart_app`.
- Dev database `gridcart` and test database `gridcart_test` (created and migrated automatically by the tests).
- An ADMIN account already exists in the dev database (created by the user with `admin:create`). To add another admin or reset a password, the user runs `npm.cmd run admin:create` (optionally `-- --reset-password`) in their own terminal.
- GitHub: pushes work as `Sukumar19` (remote URL contains the username). A different saved Windows credential for another GitHub account exists on the PC; do not clear or modify it. Commits use the GitHub no-reply email set in the repo-local Git config. The global Git email is the user's employer address and must not be used here.

## 6. Current state of the database (development)

- 22 categories (groups `type`, `occasion`, `recipient` plus children), 3 `store_settings` rows (`shipping`, `delivery`, `store_profile`), 28 **DRAFT** products each with one default variant (Rs 100.00 placeholder, stock 10), 161 product images, 1 admin user.
- Because every product is DRAFT, the public product and category endpoints return empty lists until products are published. This is expected.
- Nine launch products have no type yet (Amb & Per, Elio Blue, Elio Pink, Happy-Birthday, Mini Guitar Sleep, Moon Love Heart, Sitting Su, The Paradise, Uni With Wings). No product is flagged personalisable yet (the photo lamps `text-heart` and `plugsss` should be). Product names are rough drafts from folder names. All of this is for the owner to fix in the admin panel.
- `gst_rate` and `hsn_code` are empty; publishing must require a GST rate.
- Schema changes go through Prisma migrations. Partial indexes and CHECK constraints are hand-written SQL appended to the init migration (see DATABASE.md sections 7 and 8).

## 7. What is built (backend)

**Authentication** (`/api/auth`): `POST register`, `POST login`, `POST logout`, `GET me`. Plus `GET /api/admin/ping` (ADMIN only).
- Opaque 256-bit session token in an HttpOnly, SameSite=Lax cookie (`gc_session`, or `__Host-gc_session` in production with Secure). Only the SHA-256 hash is stored in `auth_sessions`; sessions are revocable. Customer sessions 14 days, admin sessions 8 hours.
- Argon2id password hashing (`src/lib/password.ts`). Login errors are generic and timing-equalised. The role is always `CUSTOMER` on registration.
- CSRF defence: SameSite cookies plus an Origin check on non-GET requests (`middleware/same-origin.ts`) plus CORS limited to `FRONTEND_URL`. Rate limits on login and registration (`middleware/rate-limit.ts`).
- Error format everywhere: `{ "error": { "code", "message", "details?" } }`. Throw `HttpError(status, code, message)` from services; zod errors become 400 `VALIDATION_ERROR`.
- Request context: `req.auth = { sessionId, user }` (types in `src/types/express.d.ts`). Use `requireAuth` and `requireRole('ADMIN')` from `middleware/auth.ts`.

**Public catalogue** (`/api`, `Cache-Control: public, max-age=30`):
- `GET /categories`: groups with only categories that have ACTIVE products, with counts.
- `GET /products`: search (`q`: substring plus pg_trgm typo tolerance), filters `type`, `occasion`, `recipient` (comma lists; OR within a group, AND across groups), `personalised`, `inStock`, `minPrice`, `maxPrice`; sort `relevance|newest|featured|price_asc|price_desc`; `page`, `pageSize` (max 48). Filtering and sorting happen in memory, which is fine for a few hundred products.
- `GET /products/:slug`: ACTIVE products only. Variants, images, categories, up to 4 related products. Remaining stock is exposed only when at or below the low-stock threshold. GST and HSN are never exposed.
- `GET /store/settings`: shipping, delivery days, public store profile. `getShippingSettings()` in `services/settings.service.ts` is what checkout must use for shipping.
- Prices are strings; `compareAtPrice` and `discountPercent` appear only when the old price is genuinely higher.

**Images**: `src/lib/storage/` has an `ImageStorage` interface and a local-disk driver (sharp: auto-rotate, max 1600 px, WebP quality 82, rejects non-images). `imageStorage` in `storage/index.ts` is the single line to swap for a Cloudinary driver. Files live under `backend/uploads` and are served at `/media/...` with `Cross-Origin-Resource-Policy: cross-origin`. DB rows store a relative URL (`/media/...`) plus `public_id`; `publicUrl()` makes them absolute. Customer personalisation photos must NOT be served from `/media` (they are private).

**Cart API** (`/api`, step 3a, done 2026-11-28; code in `services/cart.service.ts`, `services/pricing.ts`, `controllers/cart.controller.ts`, `routes/cart.routes.ts`, `validators/cart.validators.ts`, `lib/storage/private.ts`). Responses are `Cache-Control: no-store`; writes need the trusted Origin.
- `GET /cart` returns `{cart:{items, summary}}`. Each item has `unitPrice`, `compareAtPrice`, `lineTotal`, `product`, `variant`, `photos` and `availability` (`{ok:true}` or `{ok:false, reason: UNAVAILABLE|SOLD_OUT|NOT_ENOUGH_STOCK|PHOTOS_MISSING, stockLeft?}`). `summary` has `itemCount`, `subtotal`, `shipping`, `taxIncluded`, `total`, `freeShipping {threshold, remaining, achieved}`, `issues` and `canCheckout`. Lines that cannot be bought are shown with a warning but are left out of the totals, and `canCheckout` is false until they are fixed. Prices are always read live from the variant; the browser can never send a price.
- `POST /cart/items {variantId, quantity?, designAssetIds?}`, `PATCH /cart/items/:id {quantity}`, `DELETE /cart/items/:id`. Mutations return `{cart}`. Quantity 1 to 50 per line (`QUANTITY_LIMIT`), max 50 lines, stock checked for tracked variants (`INSUFFICIENT_STOCK` with `details.available`), made-to-order variants have no limit. Non-personalised adds of the same variant merge; every personalised add is its own line.
- Visitors are identified by the `gc_cart` cookie (HttpOnly, SameSite=Lax; `__Host-` prefix in production), issued with the first successful write. Only its SHA-256 hash is stored. Signed-in customers use their account cart. On login and registration the guest cart is merged into the account (quantities capped at 50, photos move along, guest cart deleted, cookie cleared).
- Personalised products need 1 to `maxCustomImages` photos (`PHOTOS_REQUIRED`, `PHOTOS_NOT_ALLOWED`, `INVALID_PHOTOS`). `POST /cart/photos` (multipart field `photo`; JPG, PNG or WebP verified by decoding; 10 MB; the original bytes are stored untouched) returns `{photo:{id,width,height,mimeType,sizeBytes,previewUrl}}`; at most 20 unattached photos per cart (`TOO_MANY_PHOTOS`). `DELETE /cart/photos/:id` works only for photos not yet in a line. Removing a line deletes its photos.
- `GET /photos/:id/file` serves a customer photo only to its cart's owner or an ADMIN (everyone else gets 404, so ids reveal nothing), with `Cache-Control: private, no-store` and `nosniff`. Files live in `PRIVATE_UPLOAD_DIR`, never under `/media`. The stored `url` column holds `private:<file>`.
- `services/pricing.ts` (`computeTotals`, `containedTax`, `shippingFor`, `freeShippingProgress`) is the single source of the numbers; checkout must reuse it so the customer is charged exactly what the cart showed.

**Checkout and orders API** (step 3b, done 2026-12-06; code in `services/order.service.ts`, `controllers/order.controller.ts`, `routes/order.routes.ts`, `validators/order.validators.ts`, `lib/india.ts`). Responses are `Cache-Control: no-store`; writes need the trusted Origin. Checkout is limited to 20 requests per hour per IP.
- `POST /checkout` body: `{contact:{email, phone}, address:{recipientName, phone, line1, line2?, landmark?, city, state, postalCode}, note?, saveAddress?}` (strict: prices, totals and a country are refused; `state` must be one of the 36 states and union territories in `lib/india.ts`; phones are normalised to `+91...`; PIN is 6 digits not starting with 0). It reads the caller's cart (account or `gc_cart` cookie) and answers 201 `{order, trackingToken}`; `trackingToken` is only for guests, `null` for signed-in customers. Errors: 400 `CART_EMPTY`, 400 `VALIDATION_ERROR` (field names like `address.postalCode`), 409 `CART_HAS_ISSUES` (`details`: `[{itemId, productName, reason, stockLeft?}]`, reasons as in the cart), 409 `INSUFFICIENT_STOCK` (`details.variantId`, `details.available`; happens when two lines of one variant, or two shoppers, want more than is left).
- One transaction (DATABASE.md 9.1): lock the cart row (a double click waits and then finds the cart empty), re-check every line, compute totals with `computeTotals` and `getShippingSettings()`, reserve stock per tracked variant in id order with a conditional update (`stock_quantity >= qty`), create the order (`PENDING_PAYMENT`, `expires_at` = now + 30 minutes, order number from the sequence, shown as `GC-<n>`), item snapshots (name, SKU, colour, size, image, unit price, quantity, line total, HSN, GST rate, GST amount, lines kept in cart order), status history row, one `RESERVED` ledger row per tracked variant, photos moved to the order items (`order_item_id` set, `cart_item_id` cleared, `cart_id` kept so the owner can still view them), cart lines deleted. For a signed-in customer with `saveAddress`, the address is saved in the same transaction.
- `GET /orders/:id` returns the same order shape. Allowed for the signed-in owner, or a guest sending the tracking token in the `X-Order-Token` header (never in the URL). Everyone else, including other signed-in users, gets 404. There is no admin access here yet (step 4).
- Order shape: `id`, `orderNumber`, `number`, `status`, `paymentStatus`, `createdAt`, `expiresAt`, `contact`, `shippingAddress`, `customerNote`, `items[]` (with `photos[]` using `previewUrl`), `summary {subtotal, shipping, taxIncluded, total, currency}`.
- Not built yet: cancelling an unpaid order on the customer's request, and the order list (accounts and admin steps).

**Payments API** (step 3c, done 2026-12-06; code in `lib/razorpay.ts`, `services/payment.service.ts`, `services/refund.service.ts`, `services/order-inventory.ts`, `services/order-expiry.service.ts`, `jobs/order-expiry.job.ts`, `controllers/webhook.controller.ts`, `routes/webhook.routes.ts`). Verified against Razorpay's documentation on 2026-12-06. There is no Razorpay SDK: `lib/razorpay.ts` calls the REST API with `fetch` (Basic auth, 15 s timeout) behind a small `PaymentGateway` interface, so tests use `tests/fake-gateway.ts`. `setPaymentGateway(null)` switches payments off and `setPaymentGateway(undefined)` restores the keys; under `NODE_ENV=test` the real gateway is never used.
- `POST /orders/:id/pay` (owner or `X-Order-Token`) for an order in `PENDING_PAYMENT` or `PAYMENT_FAILED` that has not expired. Creates a Razorpay order for the exact total in paise and an open `payments` row (`CREATED`); a repeat call reuses the open attempt. Answers `{payment:{keyId, gatewayOrderId, amount, currency, prefill:{email, contact}}}`, which is everything Razorpay Checkout needs (the key secret never leaves the server). After a failed attempt the next call opens a fresh gateway order and puts the order back to `PENDING_PAYMENT`. Errors: 409 `ORDER_NOT_PAYABLE`, 409 `ORDER_EXPIRED`, 502 `PAYMENT_GATEWAY_ERROR`, 503 `PAYMENTS_NOT_CONFIGURED`. Limited to 60 requests per hour per IP.
- `POST /orders/:id/verify` body `{razorpay_order_id, razorpay_payment_id, razorpay_signature}` (the three values Checkout returns). Checks that the gateway order belongs to this order, verifies the HMAC-SHA256 signature of `<our stored gateway order id>|<payment id>` in constant time (400 `INVALID_PAYMENT` or `INVALID_SIGNATURE`), then asks Razorpay for the real payment state and settles it. Answers `{order}`; if the payment is not captured yet the order simply stays `PENDING_PAYMENT`, so the page should poll `GET /orders/:id`. Never trust the browser alone.
- **Settling** (`settlePayment`, the one place that decides): fetch the payment from Razorpay; an `authorized` payment is captured through the API (works whether or not auto-capture is on in the dashboard); `captured` confirms the order (`PENDING_PAYMENT` or `PAYMENT_FAILED` to `PAID`, `paid_at`, history row, payment row `CAPTURED` with method and a trimmed snapshot, never card data); `failed` records the reason and moves a `PENDING_PAYMENT` order to `PAYMENT_FAILED`. Everything runs under a row lock on the order, so the browser, a webhook and the job can arrive in any order or twice. A captured amount that differs from the total is not confirmed: the payment is flagged `AMOUNT_MISMATCH` and the order gets an `admin_note` for manual review. A failure message after a capture is ignored (UPI retries can produce `payment.failed` then `payment.captured`).
- `POST /webhooks/razorpay` (mounted before the JSON parser and the Origin check, raw body, no cookies): rejects a missing or wrong `X-Razorpay-Signature` (HMAC-SHA256 of the exact bytes) with 400, requires `X-Razorpay-Event-Id`, stores the event in `payment_webhook_events` (unique per provider and event id, so a repeat is acknowledged and not processed again; an event that failed earlier is processed again), then handles `payment.authorized|captured`, `order.paid` (by settling from the live gateway state), `payment.failed`, `refund.processed`, `refund.failed`. Anything else is stored as `IGNORED` and answered 200. A processing error answers non-2xx (502 for gateway trouble), so Razorpay retries.
- **Late payment** (money arrives for an order the job already cancelled, DATABASE.md 9.2 step 5): the released stock is taken again, all or nothing, and the order becomes `PAID` again (history `CANCELLED` to `PAID`); if something sold out meanwhile, a `refunds` row is created, the order becomes `REFUND_PENDING` and the refund is sent to Razorpay with the idempotency key `refund-<refund id>`. A refund that Razorpay cannot take yet stays `PENDING` and `retryPendingRefunds()` sends it later. When processed refunds add up to the payment, the order becomes `REFUNDED` and `payment_status` `REFUNDED`.
- **Expiry** (`expireUnpaidOrders`, run every 5 minutes by `startOrderExpiryJob` in `server.ts`, safe to run twice at once): for unpaid orders past `expires_at` it first asks Razorpay about every attempt; a captured or authorised payment settles the order instead of cancelling it; if Razorpay cannot be asked (down, or payments switched off) and an attempt exists, the order is left for the next run; otherwise it is cancelled (`CANCELLED`, reason, history) and the held stock is released with `RELEASED` ledger rows, computed from the ledger itself so it is exact even if tracking changed.
- Not built yet: customer-initiated cancel of an unpaid order, admin-initiated refunds and restocking after a refund (step 4), emails (step 4).

**Seed and scripts**: `prisma/seed.ts` is idempotent and never overwrites existing rows. `scripts/import-product-images.ts` is idempotent (skips products that already have images).

**Admin API** (`/api/admin`, ADMIN only, `Cache-Control: no-store`; code in `controllers/admin.controller.ts`, `services/admin/*`, `validators/admin.validators.ts`, `routes/admin.routes.ts`). All inputs use `z.strictObject`, so unknown fields are rejected with 400.
- Products: `GET /products` (filters `q` name or SKU, `status`, `type`, `featured`, `personalised`, `incomplete`; `sort`; pagination; `statusCounts`), `POST /products` (always DRAFT, auto slug and SKU `GC-0001`, optional first variant, otherwise a placeholder variant at price 0), `GET|PATCH|DELETE /products/:id`, `PUT /products/:id/categories`, `POST /products/:id/publish|unpublish|archive|restore`. DELETE works only for products never ordered (otherwise 409 `HAS_ORDERS`, archive instead).
- **Publish rule** lives in `services/admin/readiness.ts`: at least one active variant, every active variant priced above 0, at least one photo, and a GST rate (0 is allowed). Publishing fails with 400 `NOT_PUBLISHABLE` and `details` listing the issues. Edits that would break a live product (price 0, last active variant, last photo, clearing GST) are rolled back with 409 `LIVE_PRODUCT_INCOMPLETE`. `readiness` (issues and warnings) is returned with every product so the UI can show a checklist. A missing product type is only a warning.
- Variants: `POST /products/:id/variants`, `PATCH|DELETE /products/:id/variants/:variantId`. Stock cannot be edited here (only through the inventory endpoint). Exactly one default variant is kept automatically. SKU and colour plus size must be unique (409). Cannot delete the last variant or an ordered variant.
- Photos: `POST /products/:id/images` (multipart, field `images`, up to 8 files of 8 MB, JPG, PNG or WebP only; content is verified by decoding, so GIF, SVG and fake extensions are refused; all-or-nothing), `PUT /products/:id/images/order`, `PATCH|DELETE /products/:id/images/:imageId` (alt text, primary, link to a variant). Max 12 per product. Files are deleted with their rows.
- Categories: `GET|POST /categories`, `PATCH|DELETE /categories/:id`. The three groups (type, occasion, recipient) can be renamed but not re-linked, deactivated or deleted. A category with products cannot be deleted (deactivate it).
- Inventory: `GET /inventory` (states `OUT`, `LOW`, `OK`, `MADE_TO_ORDER`; filter `state`, search `q`), `POST /variants/:variantId/stock` (`mode` adjust or set, `reason` RESTOCK, ADJUSTMENT or RETURN, optional note; row-locked, never below zero, writes the ledger row in the same transaction), `GET /variants/:variantId/stock-history`.
- Customers: `GET /customers` (search, status, order count, money spent), `GET /customers/:id`, `PATCH /customers/:id {isActive}` (blocking also revokes all their sessions). Admin accounts are not reachable here.
- Settings: `GET /settings`, `PUT /settings/shipping|delivery|store` (camelCase in, stored snake_case, GSTIN, email, phone and PIN validated).

**Tests**: see section 0 for the current count; roughly 4 minutes in total. They use a separate `gridcart_test` database; `tests/setup-env.ts` refuses to run against any other database, and uploads go to a temp folder. Helpers: `tests/helpers.ts` (`resetDatabase`, `createUser`, `createCategory`, `createCatalogGroups`, `createProduct`, `createImageRow`, `createOrderFor`, `signInAs`). Files: `auth`, `catalog`, `storage`, `admin-products`, `admin-media`, `admin-misc`, `pricing`, `cart`, `checkout`, `payments` (shared helpers for the shop tests are in `tests/shop-helpers.ts`, the in-memory Razorpay in `tests/fake-gateway.ts`; `resetDatabase` also clears `payment_webhook_events`). 279 tests at the end of step 3c. Add tests with every new feature.

## 8. What is built (frontend)

Brand tokens in `app/globals.css` (Tailwind `@theme`: colours `brown`, `cream`, `peach`, `orange`, `action`, `amber`, `ink`, `muted`, `line`, `success`, `danger`; radii `control`, `card`, `section`), Inter font, logos in `public/brand`.

**Storefront** (done 2026-11-28, browse only; verified in a browser against sample data and against the real, empty shop). Server-rendered and cached, unlike the admin. Routes in `app/(shop)`: `/` (hero, benefits strip, collection tiles, favourites or new arrivals, occasion and recipient chips, how personalising works), `/products` (filters, sort, pagination), `/category/[slug]` (the category's own filter is locked on), `/search`, `/product/[slug]` (gallery, colour and size options, quantity, personalisation uploader, delivery and shipping text, details, related products, JSON-LD), plus not-found and error pages.
- Data: `lib/shop/api.ts` has four `'use cache'` functions (`getCategories`, `getProducts`, `getProduct`, `getStoreSettings`, 1 minute revalidate) that call the public API. Server calls use `API_URL`, falling back to `NEXT_PUBLIC_API_URL`, then `http://localhost:4000`. `next build` calls the API, so the API must be reachable at build time. `lib/shop/query.ts` parses and builds filter URLs (invalid values are ignored). Header and footer fall back to empty menus when the API is down.
- Components in `components/shop/*`; shared `components/ui/drawer.tsx` (side or bottom panel on native `<dialog>`). Filters use `useOptimistic` so checkboxes answer instantly while the server renders; pagination is plain links.
- Photos: `next.config.ts` allows images from `<NEXT_PUBLIC_API_URL>/media/**`. In development localhost images are allowed; to run `next start` against a local API set `ALLOW_LOCAL_IMAGES=true`.
- **Cart, checkout and payment (step 3d, done 2026-12-06).** Routes: `/cart`, `/checkout`, `/checkout/processing?order=ID[&paid=1]` (polls `GET /orders/:id`; without `paid` it is the retry page, "Try again, pay X"), `/orders/[id]/confirmed`. Plumbing: `components/shop/shop-providers.tsx` (SWR), `cart-link.tsx` (header icon with count), `lib/shop/cart-types.ts`, `order-token.ts` (guest tracking token in `localStorage` for 7 days, sent only in the `X-Order-Token` header), `checkout-form.ts` (validation), `pay.ts` (`payForOrder`: `POST /orders/:id/pay`, load Razorpay checkout.js, open the window, send the three values to `POST /orders/:id/verify`), `use-order.ts`. The photo uploader uploads to the private `/api/cart/photos` when a file is chosen; photos show through the private file URL with `next/image unoptimized`. The "save this address" tick box appears only when `/auth/me` returns a user (there is no customer login screen yet).
- **Verified in a browser** (throwaway sandbox database and API, real Razorpay test keys): uploader, cart, stock warnings, checkout validation, the Razorpay window opening with the exact amount, gateway order in exact paise, signed-in prefill and save address, retry page, processing to confirmation redirect, confirmation page, dismissed window, invalid signature. **Not verified:** a real completed Razorpay test payment through verify (the payment window cannot be automated; success was simulated in the sandbox database and failure by stubbing `window.Razorpay`), the webhook, and the desktop two-column layout visually. Guests cause a harmless 401 on `GET /auth/me` (console noise).
- **Not built yet:** customer login and register screens and an account link in the header (step 5), editing photos in the cart, Buy now, sticky mobile buy bar, About and Contact links, footer help links, emails (step 4), order tracking page.
- Texts that still need the owner's approval: benefits strip claims, the hero headline, the returns sentence in the Delivery and returns accordion (taken from the agreed policy).

**Admin app** at `/admin` (done 2026-11-28; all screens verified in a browser against a sandbox API). It is a client-side app: pages in `app/admin/(panel)` are thin server wrappers around client components in `components/admin/*`.
- Screens: login (`/admin/login`), products list and editor with publish checklist, variants dialog, photo manager (upload with per-file results, reorder by arrows or drag, make main, alt text, link to variant), categories, inventory (stock change dialog and history), customers (detail dialog, block or unblock), settings (business details, shipping, delivery time).
- Plumbing: `lib/api.ts` (fetch wrapper with `credentials: include`, `ApiError` with `fieldErrors`; base URL from `NEXT_PUBLIC_API_URL`, default `http://localhost:4000`), SWR for reads (config in `components/admin/providers.tsx`), `lib/admin-types.ts` (response types), `lib/use-url-filters.ts` (filters kept in the URL), `lib/use-unsaved-warning.ts`, UI primitives in `components/ui` (button, fields, dialog on native `<dialog>`, toasts, chips, layout). Authorisation is always enforced by the API; the shell only checks `GET /auth/me` to decide what to show.
- Rules for new admin pages: export `const instant = false` from every `page.tsx` (otherwise Next logs an instant-navigation error in dev); wrap anything using `useSearchParams` in `<Suspense>`; never call `new Date()` or `Math.random()` while rendering (Cache Components); read dynamic `params` as `params.then(...)` inside `<Suspense>`.
- Not built because the API does not exist yet: dashboard, orders, sales overview, category images, admin account management.
- Cookies: the API sets the session cookie; the browser sends it to the API directly (same site, different port in development). In production the frontend and API must be subdomains of one domain.

## 9. Backlog (in recommended order)

Follow the approved specs: screens and behaviour in DESIGN.md, tables and the critical algorithms in DATABASE.md section 9 (place order, confirm payment, cancel or expire, stock change, refund) and section 10 (order state machine).

**Step 1: Admin catalogue API (B1) and admin product screens**
- **Done (2026-11-28): the whole admin API** described in section 7, with tests, **and the admin screens** described in section 8 (login, products with publish checklist, variants, photos, categories, inventory, customers, settings). The owner can now enter real prices, GST rates and photos and publish. Product data is entered by the owner and the developer, not by scripts.
- Possible later addition: a script that reads a `details.txt` plus photos per product folder (format agreed with the user: `Key: value` lines, variants as `- Colour: ... | Size: ... | Price: ... | Old price: ... | Stock: ...`) and creates DRAFT products. Not written yet.
- Original B1 scope, for reference (all of it is now done):
- ADMIN-only routes under `/api/admin` (all writes already covered by the Origin check).
- Products: list with filters, create, edit, archive (never delete products that have order history). Fields: name, slug, description, status, featured, customisation (is_customizable, max_custom_images 1 to 10, note), HSN, GST rate, categories.
- Variants: create, edit, deactivate (sku, colour with hex, size, price, compare-at price, track inventory, stock, low-stock threshold, default).
- Images: multipart upload (use memory storage, size limit about 5 to 10 MB, JPEG, PNG or WebP only, validate with sharp through `imageStorage.save`), reorder, set primary, edit alt text, delete (also remove the file), optional link to a variant.
- **Publish rule** (service layer): at least one active variant with price above 0, at least one image, and a GST rate. Otherwise 400 with a clear message.
- Categories: create, edit, reorder, deactivate (not delete when products are attached).
- Inventory: list variants with stock, adjust stock with a reason, every change writes an `inventory_transactions` row (`ADJUSTMENT`) in the same transaction.
- Customers list (read-only) and settings update (`store_settings`, validated with zod).
- Then the admin UI screens for products, categories and inventory (DESIGN.md section 5), so the owner can start entering real data.

**Step 2: Storefront (F1, F2)**: **done for browsing** (see section 8): header, footer and mobile drawer, shop with filters and sort, category pages, search, product page, home. Left for step 3: API client and cart state, and wiring Add to cart and the uploader. Original scope for reference: header, footer and mobile drawer from the template; reusable components; API client and cart state; home, shop with filters and sort, category pages, search, product page (gallery, variants, uploader). Remove ratings, wishlist and unverifiable claims from the template (DESIGN.md section 2). Configure `next.config.ts` `images.remotePatterns` for `localhost:4000/media`.

**Step 3: Cart, checkout and payments (B2, B4, B5, F3)**. Split into 3a to 3d.
- **3a Cart API: done 2026-11-28** (see section 7, with tests).
- **3b Checkout and order placement: done 2026-12-06** (see section 7, with tests). Decisions: the cart is consumed by the order (lines deleted, photos move to the order items), so a customer who cancels or lets an unpaid order expire has to add the items again (restoring the cart is a possible later improvement); a signed-in customer can save the delivery address with a tick box (first saved address becomes the default, duplicates are skipped, at most 10 are kept); the address book screens and API (list, edit, delete) belong to step 5.
- **3c Razorpay payments: done 2026-12-06** (see section 7, with tests that use a fake gateway). Not yet tried against the real Razorpay test mode: that happens together with 3d, when the checkout page exists (test card and UPI details are in Razorpay's docs: UPI `success@razorpay` succeeds, `failure@razorpay` fails). The webhook can only be tested after a public URL exists.
- **3d Frontend: done 2026-12-06** (see section 8). Original plan, for reference: cart state (SWR or a small client store) and cart page, wire Add to cart and the photo uploader to `/api/cart/photos` (upload when the file is chosen, keep the returned id), header cart icon with count and account link, checkout page (contact and address form with the state list, "save this address" tick box for signed-in customers, order summary), then pay: `POST /checkout`, store the guest `trackingToken` (for example in `sessionStorage` or the confirmation URL fragment, never a query string that gets logged), `POST /orders/:id/pay`, load `https://checkout.razorpay.com/v1/checkout.js`, open Checkout with the returned `keyId`, `gatewayOrderId`, `amount`, `currency` and `prefill`, send the three values from the success handler to `POST /orders/:id/verify`, and then show `/checkout/processing`, which polls `GET /orders/:id` until the status is `PAID` (or tells the customer the payment failed and offers to pay again, which calls `/pay` again). Confirmation page per DESIGN.md section 4. Remove the "Ordering opens soon" placeholder. Customer photos are shown through `previewUrl` only. Test the whole flow in Razorpay test mode with the user's keys.
- Original Step 3 notes, for reference:
- Checkout: server computes subtotal, shipping (from settings), GST portion (price x rate / (100 + rate) per line) and total. Stock reserved in a transaction (`UPDATE ... WHERE stock_quantity >= qty`, variants sorted by id), order `PENDING_PAYMENT` with `expires_at` about 30 minutes, snapshots of product, price and address, status history, `RESERVED` ledger rows, order number `GC-1001` upward, guest tracking token (hash stored).
- Razorpay: create order (amount in paise), verify signature on the server, webhook with signature check, idempotency via `payment_webhook_events` (unique provider and event id), failed and abandoned payments, late payments, refunds. The user must put Razorpay **test** keys into `.env`. Never trust the browser's success message.
- Expiry job releases stock for unpaid orders after asking Razorpay for the payment state.

**Step 4: Order management and notifications (B6, B7)**: admin order list and detail, allowed status transitions only, shipments with tracking number, cancel and refund, dashboard and sales numbers. Emails (order, payment, shipped, delivered, refund) and the automatic PDF GST invoice (number `GC/2026-27/0001`, financial year April to March, taken under a lock; CGST plus SGST if the delivery state is Tamil Nadu, otherwise IGST). An email provider (Resend or Brevo, to be chosen with the user) and domain DNS are needed.

**Step 5: Accounts and remaining pages (B3, F4, F6)**: forgot and reset password and email verification (use `one_time_tokens`), address book, profile, change password, account deletion request, my orders, order details, guest tracking page, About, Contact, Shipping, Returns and refunds, Privacy, Terms (Razorpay reviews these), 404 and error pages.

**Step 6: Hardening and QA (B8)**: clean-up jobs (expire unpaid orders, orphan design assets older than 24 hours, idle guest carts after 30 days, expired sessions and tokens), Sentry, `docs/API.md`, end-to-end tests of full purchases (Playwright against Razorpay test mode), mobile, tablet and desktop checks, accessibility (WCAG 2.1 AA) and performance (LCP under 2.5 s on mid-range phones), dependency audit.

**Step 7: Deployment and launch**
- Frontend on Vercel, API on Render or Railway, database on Neon or Supabase. Use **one custom domain with subdomains** (for example `gridcart.shop` and `api.gridcart.shop`) so SameSite=Lax cookies work.
- Set production environment variables on the hosts; run `prisma migrate deploy`; seed only categories and settings (no placeholder prices); owner enters real prices and publishes.
- Migrate photos to Cloudinary: add a Cloudinary `ImageStorage` driver, switch the one line in `storage/index.ts`, run a script that re-uploads from `assets` and rewrites `product_images` URLs and public IDs.
- Razorpay live keys after KYC activation, webhook URL, backups with a restore test, HTTPS, monitoring, final production test purchase.

## 10. Still needed from the user or owner

- Real prices, GST rates and HSN codes per product; fix the nine uncategorised products; flag personalisable products; photos for the 51 products that have none; real product names.
- Legal business name, GSTIN, support email and phone.
- Production time for personalised items; confirm 3 to 5 days delivery includes making them.
- Cancellation rule (proposal: customer may cancel until the owner confirms the order).
- Customer photo limits (proposed default: JPG, PNG or WebP, 10 MB each, warn below 1000 px on the long side).
- Confirm with a CA: GST on the shipping fee, and whether refunds need credit notes at launch.
- Razorpay: a business account in the owner's name with KYC started (the `razorpay.me` link the user shared is only a payment page, not API access). Test keys are in `.env` (the user's own, regenerated 2026-12-06).
- An email sending service and DNS access; Vercel, Render and Neon accounts; Cloudinary account at the end.
- Logo: only a raster badge exists; an SVG from the designer would be sharper.

## 11. Gotchas learned the hard way

- **Prisma `migrate dev` is interactive** when it finds schema differences; a stray typed line becomes the migration name. Always use `--create-only --name something`. Migration folder names over about 200 characters break Windows paths (use the `\\?\` prefix to read or delete).
- **Prisma drops indexes it does not know about.** Any index Prisma can express (for example the trigram GIN index on `products.name`) must also be declared in `schema.prisma`.
- **Prisma blocks `migrate reset` for AI agents** and requires the user's explicit consent text in `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION`. Do not run it without asking the user and explaining that it destroys all data. Prefer targeted fixes.
- `npm audit` flags `effect` inside Prisma's config loader. `package.json` has an override (`effect ^3.22.5`); never run `npm audit fix --force` (it downgrades Prisma). New advisories can appear at any time: preview with `npm audit fix --dry-run` and apply a plain `npm audit fix` only when it is a small in-range bump (done on 2026-12-06 for `cross-spawn` 7.0.6 to 7.1.2).
- `vitest.config` must be `.mts`. Test files are not type-checked by `npm run typecheck` (it only covers `src`), so a test helper called with a missing argument fails only at run time.
- Test output written to a temp file by the agent can be read stale by the editor's file reader; read it through the terminal (`Select-String`) instead.
- `src/generated/prisma` is git-ignored and rebuilt by `prisma generate` (runs on `postinstall`).
- Order numbers use an `Int` serial restarted at 1001 (not `bigint`, to avoid BigInt in JSON).
- Express 5: async handlers and thrown errors reach the error handler automatically.
- Terminal quirks in the agent environment: long commands are best run in async mode and polled; the first line of a command is sometimes mangled, so begin with a throwaway line; `psql` needs `-P pager=off`; never leave a command waiting on a password prompt.

## 12. Working agreements

- Explain the reasoning behind decisions; ask when business information is missing; do not invent facts.
- Confirm before destructive actions (deleting files, force operations, data resets) and before pushing code.
- Before every push to the public repo: list changed files and check that no secrets, `.env`, uploads, photos or build output are included.
- Write tests with each feature, keep the suite green, and keep `docs/` and this file updated at the end of each step.
- Security rules: validate all input on the server, never trust prices, totals, stock or payment status from the browser, enforce roles on the server, keep money exact, and keep secrets only in environment variables.
