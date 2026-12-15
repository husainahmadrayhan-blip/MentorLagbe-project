# MentorLagbe API Server

Express and MongoDB API for the MentorLagbe Smart Tuition & Mentorship Platform.

- **Frontend:** https://mentorlagbe-client.vercel.app
- **Server repository:** https://github.com/husainahmadrayhan-blip/MentorLagbe-project
- **Client repository:** https://github.com/husainahmadrayhan-blip/booknook-client
- **API deployment:** Configure and verify the production API URL in the Vercel project settings.
- **Stack:** Node.js, Express, Mongoose/MongoDB, JWT role middleware, BetterAuth (client authentication), Stripe Checkout, ImgBB.

## Database architecture — exactly four collections

The application uses exactly these four MongoDB collections:

1. `users` — platform users and BetterAuth user/account/KV records
2. `tuitions` — tuition listings, moderation state, and embedded reviews
3. `applications` — student applications and tutor decisions
4. `payments` — Stripe subscription transactions

BetterAuth credential-account documents and secondary-storage records share the `users` collection. Database-backed sessions and verification records are disabled; they do not create separate collections. Platform user documents are identified by `recordType: "user"`.

## Admin account

- **Admin email:** configured by `ADMIN_EMAIL` (default: `admin@mentorlagbe.local`)
- **Admin password:** set locally using `ADMIN_PASSWORD`; never commit or publish the password. Share evaluator credentials privately through the assignment submission process.

## Run locally

1. Copy `.env.example` to `.env` and configure MongoDB, JWT, internal auth, Stripe, ImgBB, and admin settings.
2. Use the same MongoDB URI and `INTERNAL_AUTH_SECRET` in the client and server environment files.
3. Run `npm install`, then `npm run seed` to populate the sample approved tuition listings.
4. Start the API with `npm run dev` (port 5000).
5. Start the frontend from `client/` on port 3600 and run `npm run seed:admin` to provision the BetterAuth admin identity.

## Deployment

The Express app is exported from `src/index.js` for Vercel Functions and also supports local `app.listen` development. Configure `MONGODB_URI`, `JWT_SECRET`, `INTERNAL_AUTH_SECRET`, `CLIENT_URL`, `STRIPE_SECRET_KEY`, and `IMGBB_API_KEY` in the server deployment environment. Set `CLIENT_URL` to the deployed frontend origin.

## API routes

- `/api/auth` — sign-up, sign-in, BetterAuth JWT exchange
- `/api/tuitions` — browse, search/filter, details, tutor posting
- `/api/applications`, `/api/student`, `/api/reviews`
- `/api/tutor` — tutor listings and applicant management
- `/api/admin` — statistics, user roles, tuition approval, payments
- `/api/payments` — Stripe Checkout and session verification
- `/api/profile`, `/api/upload/image`, `/api/dashboard/me`

Main packages: `express`, `mongoose`, `mongodb`, `jsonwebtoken`, `bcryptjs`, `stripe`, `cors`, `dotenv`.
