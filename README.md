# MentorLagbe API Server

Express and MongoDB API for the MentorLagbe Smart Tuition & Mentorship Platform.

- **API deployment:** https://mentorlagbe-api-husainahmadrayhan.vercel.app
- **Runtime status:** Vercel build is ready. The API returns 503 until its environment variables (MongoDB URI and JWT secret) are configured.
- **Stack:** Node.js, Express, Mongoose/MongoDB, JWT role middleware, BetterAuth (client auth), Stripe Checkout, ImgBB.
- **Required MongoDB collections:** exactly four — users, tuitions, applications, payments.
- **Authentication storage:** BetterAuth user and credential-account records, sessions, verification data, and rate-limit counters are stored within the users collection. They do not create separate MongoDB collections.
- **User document marker:** platform user records use recordType: user; BetterAuth credential and KV records use separate internal record markers.
- **Admin email:** ADMIN_EMAIL in server/.env (default admin@mentorlagbe.local).
- **Admin password:** configured locally using ADMIN_PASSWORD and never committed to Git.

## Run locally

Copy .env.example to .env and set MongoDB URI, JWT secret, internal auth secret, Stripe and ImgBB credentials. Run npm install, then npm run seed to create the sample tuition records. Run the client seed:admin command to create the BetterAuth admin identity. Start the API with npm run dev.

## Deploy on Vercel

The Express app is default-exported from src/index.js for Vercel Functions. The same file retains app.listen for local development. Set MONGODB_URI, JWT_SECRET, INTERNAL_AUTH_SECRET, and CLIENT_URL in the Vercel project. Set CLIENT_URL to the deployed client origin(s), comma separated. Set STRIPE_SECRET_KEY and IMGBB_API_KEY after obtaining real account keys.

## Four-collection migration

The migration script defaults to a dry run:

```bash
npm run migrate:four-collections:check
```

Apply only after reviewing the counts and ensuring that no email-verification process is pending:

```bash
npm run migrate:four-collections
```

The script creates a local backup outside the repository, merges existing BetterAuth users and credentials into users, invalidates existing sessions (users sign in again), and removes the four legacy auth collections. It does not drop tuition, application, payment, or unknown collections.

## API routes

- /api/auth: sign-up, sign-in, BetterAuth JWT exchange
- /api/tuitions: browse, details, tutor post
- /api/applications, /api/student, /api/reviews
- /api/tutor: own listings and applicants
- /api/admin: stats, users, approval and payments
- /api/payments: Stripe Checkout and session verification
- /api/profile, /api/upload/image, /api/dashboard/me

Main packages: express, mongoose, mongodb, jsonwebtoken, bcryptjs, stripe, cors, dotenv.


## bKash Tokenized Checkout

The Pro pricing page uses the bKash checkout endpoint at `POST /api/payments/bkash/checkout`. The backend creates an invoice, redirects to the bKash-hosted checkout, executes the payment on the callback, and verifies status server-side before activating the Pro plan. Admin-only search and refund endpoints are also available.

Configure these values in the API deployment environment (never in the client):
- `BKASH_BASE_URL` (sandbox default: `https://tokenized.sandbox.bka.sh/v1.2.0-beta`; use the exact URL supplied by bKash for production)
- `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `BKASH_USERNAME`, `BKASH_PASSWORD`
- `BKASH_API_PUBLIC_URL` (public API origin, e.g. `https://mentorlagbe-api-husainahmadrayhan.vercel.app`)
- `BKASH_STUDENT_AMOUNT_BDT` and `BKASH_TUTOR_AMOUNT_BDT` (merchant-approved BDT prices)

Do not enable live transactions until bKash has approved the merchant API integration and issued production credentials. Sandbox checkout is a one-time payment; it does not implement automatic monthly recurring billing. Recurring billing requires the separately approved bKash Agreement/tokenized recurring flow and explicit customer consent.


## Bot SaaS admin foundation

The Bot SaaS admin API is isolated from existing Student/Tutor records and routes. All endpoints below require an existing JWT with the `admin` role.

- `GET /api/admin/bot/overview` — Bot SaaS account/service/package counts.
- `GET /api/admin/bot/users?page=1&limit=25` — platform users with Bot access state.
- `PATCH /api/admin/bot/users/:id/review` — approve or reject Bot access; JSON: `{"decision":"approved"|"rejected","note":"optional"}`.
- `PATCH /api/admin/bot/users/:id/disable` — disable/enable Bot access; JSON: `{"disabled":true|false}`.
- `GET|POST /api/admin/bot/services` and `PATCH /api/admin/bot/services/:id` — manage service catalogue and default price/limit.
- `GET|POST /api/admin/bot/packages` and `PATCH /api/admin/bot/packages/:id` — manage packages, duration and per-service limits.
- `GET|PUT /api/admin/bot/users/:id/pricing` — read or set a user-specific package price/discount.

This is the backend foundation only. The separate web client still needs the Admin UI screens, and the next backend phases must add customer-facing package checkout, verified payment-to-subscription activation, WhatsApp linking, usage reservation/commit/release, and authenticated private connections to the Bot/React/Make services. Do not expose service ports or server secrets to browser code. Existing MentorLagbe Student/Tutor account and payment flows remain unchanged.
