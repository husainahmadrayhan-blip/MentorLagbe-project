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

## Wallet data model (phase 1)

- Platform users carry `walletBalancePaisa`, `walletCurrency` (BDT), and `walletUpdatedAt`. Amounts use integer paisa; 100 paisa = 1 BDT.
- Wallet ledger entries are immutable documents marked `recordType: wallet_ledger` in the existing `payments` collection. This preserves the four-collection database constraint.
- Ledger records include user, credit/debit direction, amount, reason, service/job references, idempotency key, and before/after balances.
- A unique partial index protects ledger idempotency keys. The Admin payments list excludes wallet ledger and future billing-hold records.
- Run `npm run test:wallet-models` for schema-only tests (no database connection).
- `npm run wallet:migrate-fields` is a read-only dry run. Apply local data only with `-- --apply`; remote MongoDB writes additionally require `-- --apply --confirm-remote`. Review the target database before applying.
