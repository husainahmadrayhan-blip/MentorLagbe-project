import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import auth from './routes/auth.js';
import tuitions from './routes/tuitions.js';
import applications from './routes/applications.js';
import tutor from './routes/tutor.js';
import admin from './routes/admin.js';
import botAdmin from './routes/bot-admin.js';
import botSelfService from './routes/bot-self-service.js';
import botSubscriptions from './routes/bot-subscriptions.js';
import botUsage from './routes/bot-usage.js';
import payments from './routes/payments.js';
import manualPayments from './routes/manual-payments.js';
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
app.use(express.json({ limit: '8mb' }));

app.use(async (req, res, next) => {
  try {
    await ensureDatabaseConnection();
    next();
  } catch (error) {
    console.error('MongoDB connection failed:', error.message);
    res.status(503).json({ message: 'Database connection unavailable' });
  }
});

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
app.use('/api/admin/bot', botAdmin);
app.use('/api/bot', botSelfService);
app.use('/api/bot/subscription', botSubscriptions);
app.use('/api/bot/usage', botUsage);
app.use('/api/payments', payments);
app.use('/api/manual-payments', manualPayments);
app.use('/api/profile', profile);
app.use('/api/dashboard', profile);
app.use('/api/upload', profile);

export default app;
