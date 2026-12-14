# MentorLagbe API Server

Express and MongoDB API for the MentorLagbe Smart Tuition & Mentorship Platform.

- **Live API URL:** Not deployed yet.
- **Stack:** Node.js, Express, Mongoose/MongoDB, JWT role middleware, BetterAuth session exchange, Stripe Checkout, ImgBB.
- **Collections:** users, tuitions, applications, payments (BetterAuth Mongo adapter also persists auth records).
- **Admin email:** `ADMIN_EMAIL` in `.env` (default `admin@mentorlagbe.local`).
- **Admin password:** set your own `ADMIN_PASSWORD` before seeding; never commit it.

## Run
Copy `.env.example` to `.env`; set MongoDB URI, JWT secret, internal auth secret, Stripe and ImgBB credentials. Run `npm install`, then `npm run seed`, then `npm run dev`.

## Routes
- `/api/auth`: sign-up, sign-in, BetterAuth JWT exchange
- `/api/tuitions`: browse, details, tutor post
- `/api/applications`, `/api/student`, `/api/reviews`
- `/api/tutor`: own listings and applicants
- `/api/admin`: stats, users, approval and payments
- `/api/payments`: recurring Stripe Checkout and session verification
- `/api/profile`, `/api/upload/image`, `/api/dashboard/me`

Main packages: `express`, `mongoose`, `mongodb`, `better-auth` (client), `jsonwebtoken`, `bcryptjs`, `stripe`, `cors`, `dotenv`.
