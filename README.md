# MentorLagbe API Server

Express and MongoDB API for the MentorLagbe Smart Tuition & Mentorship Platform.

- **Live website:** https://booknook-client-1wtc.vercel.app
- **Production API:** https://mentorlagbe-api-husainahmadrayhan.vercel.app
- **Health check:** https://mentorlagbe-api-husainahmadrayhan.vercel.app/api/health
- **Runtime status:** Production deployment is READY; the health endpoint returns HTTP 200 when the database connection is available.
- **Stack:** Node.js, Express, Mongoose/MongoDB, JWT role middleware, BetterAuth (client auth), Stripe Checkout and Webhooks, ImgBB.
- **Required MongoDB collections:** exactly four — `users`, `tuitions`, `applications`, and `payments`.
- **Authentication storage:** BetterAuth user and credential-account records, plus its secondary key-value records, share the `users` collection. They do not create separate MongoDB collections.
- **Admin email:** `ADMIN_EMAIL` in the private environment (default `admin@mentorlagbe.local`).
- **Admin password:** configured through `ADMIN_PASSWORD`; never commit the actual password to Git.

## Environment variables

Configure these in the API deployment environment, not in source code:

- `MONGODB_URI`, `JWT_SECRET`, `INTERNAL_AUTH_SECRET`, and `CLIENT_URL`.
- `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` for Stripe Checkout and signed webhook delivery.
- `IMGBB_API_KEY` for profile and tuition image upload.
- `ADMIN_EMAIL` and `ADMIN_PASSWORD` for the seeded administrator identity.

The client deployment also needs `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_API_URL`, `MONGODB_URI`, and the same `INTERNAL_AUTH_SECRET`.

## Stripe Webhook

The production endpoint is:

`https://mentorlagbe-api-husainahmadrayhan.vercel.app/api/payments/webhook`

Configure the endpoint in Stripe Test Mode or Live Mode to match the corresponding API keys. The endpoint verifies the `Stripe-Signature` header against the raw request body before processing events.

Current supported events:

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `invoice.paid`
- `customer.subscription.updated`
- `customer.subscription.deleted`

Successful Checkout events activate the user's Pro plan and create/update the initial payment row. `invoice.paid` records the initial and recurring subscription invoices without duplicating a Checkout payment. Subscription update/cancellation events synchronize the Pro/free plan. The session verification route remains available as a fallback.

## Run locally

Copy `.env.example` to `.env`, set the MongoDB URI and secrets, then run:

```bash
npm install
npm run seed
npm run dev
```

In the client directory, run `npm run seed:admin` and `npm run seed:tutor` to provision evaluator accounts. The demo Tutor uses `tutor1@mentorlagbe.local`, which is linked to the corresponding seeded tuition listings. Demo passwords are managed through private local environment files and must not be committed.

## Deploy on Vercel

The Express app is default-exported from `src/index.js` for Vercel Functions. The same file retains `app.listen` for local development. Set the environment variables listed above in the Vercel API project. Set `CLIENT_URL` to the deployed client origin(s), comma separated.

## Four-collection migration

The migration script defaults to a dry run:

```bash
npm run migrate:four-collections:check
```

Apply only after reviewing the counts and ensuring that no email-verification process is pending:

```bash
npm run migrate:four-collections
```

The script creates a local backup outside the repository, merges existing BetterAuth users and credentials into `users`, invalidates existing sessions (users sign in again), and removes the four legacy auth collections. It does not drop tuition, application, payment, or unknown collections.

## API routes

- `/api/auth`: registration, sign-in, and BetterAuth JWT exchange.
- `/api/tuitions`: public browse/search/filter/pagination/details and Tutor posting.
- `/api/applications`, `/api/student`, `/api/reviews`: applications, bookmarks, cancellation, reviews.
- `/api/tutor`: own listings, applicant management, safe listing updates.
- `/api/admin`: stats, user management, tuition approval, payment records.
- `/api/payments`: Stripe Checkout, session verification, signed webhook endpoint.
- `/api/profile`, `/api/upload/image`, `/api/dashboard/me`: profile and image upload.

Main packages: express, mongoose, mongodb, jsonwebtoken, bcryptjs, stripe, cors, dotenv.
