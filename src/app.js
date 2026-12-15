import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import auth from './routes/auth.js';
import tuitions from './routes/tuitions.js';
import applications from './routes/applications.js';
import tutor from './routes/tutor.js';
import admin from './routes/admin.js';
import payments, { stripeWebhookHandler } from './routes/payments.js';
import profile from './routes/profile.js';

const app = express();
let databaseConnection;

async function ensureDatabaseConnection() {
  if (mongoose.connection.readyState === 1) return;
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required');

  if (!databaseConnection) {
    databaseConnection = mongoose.connect(process.env.MONGODB_URI).catch((error) => {
      databaseConnection = undefined;
      throw error;
    });
  }
  await databaseConnection;
}

app.use(cors({
  origin: (process.env.CLIENT_URL || 'http://localhost:3600')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  credentials: true,
}));
// Vercel Functions are stateless between invocations. Reuse Mongoose's
// process-level connection when warm; connect before every API route otherwise.
app.use(async (req, res, next) => {
  try {
    await ensureDatabaseConnection();
    next();
  } catch (error) {
    console.error('MongoDB connection failed:', error.message);
    res.status(503).json({ message: 'Database connection unavailable' });
  }
});

// Stripe signature verification requires the untouched request body.
// This route must be registered before express.json() consumes the stream.
app.post(
  '/api/payments/webhook',
  express.raw({ type: 'application/json', limit: '2mb' }),
  stripeWebhookHandler,
);

app.use(express.json({ limit: '8mb' }));

app.get('/api/health', (_, res) => res.json({
  ok: true,
  service: 'MentorLagbe API',
  time: new Date().toISOString(),
}));

app.use('/api/auth', auth);
app.use('/api/tuitions', tuitions);
app.use('/api/applications', applications);
app.use('/api/student', applications);
app.use('/api/reviews', applications);
app.use('/api/tutor', tutor);
app.use('/api/admin', admin);
app.use('/api/payments', payments);
app.use('/api/profile', profile);
app.use('/api/dashboard', profile);
app.use('/api/upload', profile);

export default app;
