# MentorLagbe API Server

Express and MongoDB API for the MentorLagbe Smart Tuition & Mentorship Platform.

- **Live API URL:** Not deployed yet.
- **Stack:** Node.js, Express, Mongoose/MongoDB, JWT role middleware, BetterAuth, Stripe Checkout, ImgBB.
- **Required MongoDB collections:** exactly four — users, tuitions, applications, payments.
- **Authentication storage:** BetterAuth user and credential-account records, sessions, verification data, and rate-limit counters are stored within the users collection. They do not create separate MongoDB collections.
- **User document marker:** platform user records use recordType: user; BetterAuth credential and KV records use separate internal record markers.
- **Admin email:** ADMIN_EMAIL in server/.env (default admin@mentorlagbe.local).
- **Admin password:** configured locally using ADMIN_PASSWORD and never committed to Git.

## Run

Copy .env.example to .env and set MongoDB URI, JWT secret, internal auth secret, Stripe and ImgBB credentials. Run npm install, then npm run seed to create the sample tuition records. Run the client npm run seed:admin command to create the BetterAuth admin identity. Start the API with npm run dev.

## Four-collection migration

Before applying the migration, make a backup of the database. The migration script defaults to a dry run:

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

Main packages: express, mongoose, mongodb, better-auth (client), jsonwebtoken, bcryptjs, stripe, cors, dotenv.
