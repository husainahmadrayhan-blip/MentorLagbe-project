import { Router } from 'express';
import Stripe from 'stripe';
import { randomUUID } from 'node:crypto';
import { User, Payment } from '../models.js';
import { verifyToken } from '../middleware.js';
import { bkash } from '../services/bkash.js';

const router = Router();
const getPlatformUser = (id) => User.findOne({ _id: id, recordType: 'user' });
const isBkashConfigured = () => ['BKASH_APP_KEY', 'BKASH_APP_SECRET', 'BKASH_USERNAME', 'BKASH_PASSWORD', 'BKASH_API_PUBLIC_URL'].every((key) => Boolean(process.env[key]));
const clientUrl = () => (process.env.CLIENT_URL || '').replace(/\/$/, '');
const paymentKey = (paymentID) => 'bkash:' + paymentID;

async function completeBkashPayment(paymentID) {
  let result;
  try {
    result = await bkash.execute(paymentID);
  } catch (error) {
    // Execute may time out after bKash has completed the transaction; query before failing.
    result = await bkash.query(paymentID);
  }
  if (!['Completed', 'Success'].includes(String(result.transactionStatus || result.status || ''))) {
    result = await bkash.query(paymentID);
  }
  if (!['Completed', 'Success'].includes(String(result.transactionStatus || result.status || ''))) {
    throw new Error('bKash payment is not completed');
  }

  const payment = await Payment.findOne({ stripeSessionId: paymentKey(paymentID), paymentProvider: 'bkash' });
  if (!payment) throw new Error('Payment record not found');
  if (result.paymentID && String(result.paymentID) !== String(paymentID)) throw new Error('bKash payment ID mismatch');
  if (result.amount && Math.abs(Number(result.amount) - Number(payment.amount)) > 0.001) {
    throw new Error('bKash payment amount mismatch');
  }
  if (result.currency && String(result.currency).toUpperCase() !== 'BDT') throw new Error('Unexpected payment currency');
  if (result.merchantInvoiceNumber && result.merchantInvoiceNumber !== payment.merchantInvoiceNumber) {
    throw new Error('bKash invoice mismatch');
  }
  if (payment.paymentStatus !== 'paid') {
    const user = await getPlatformUser(payment.userId);
    if (!user) throw new Error('Payment user not found');
    user.plan = 'pro';
    await user.save();
    payment.paymentStatus = 'paid';
    payment.transactionId = result.trxID || payment.transactionId;
    payment.amount = Number(result.amount || payment.amount);
    payment.currency = result.currency || 'BDT';
    payment.paidAt = new Date();
    await payment.save();
  }
  return payment;
}

// Existing Stripe checkout remains available for backward compatibility.
router.post('/checkout', verifyToken, async (q, r) => {
  try {
    if (!process.env.STRIPE_SECRET_KEY) return r.status(503).json({ message: 'Stripe is not configured' });
    const user = await getPlatformUser(q.user.sub);
    if (!user) return r.status(404).json({ message: 'User not found' });
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
    const amount = user.role === 'tutor' ? 1500 : 1000;
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer_email: user.email,
      line_items: [{
        price_data: {
          currency: 'usd',
          product_data: { name: user.role === 'tutor' ? 'MentorLagbe Pro Tutor' : 'MentorLagbe Pro Student' },
          unit_amount: amount,
          recurring: { interval: 'month' },
        },
        quantity: 1,
      }],
      metadata: { userId: user.id, role: user.role },
      success_url: process.env.CLIENT_URL + '/payment/success?session_id={CHECKOUT_SESSION_ID}',
      cancel_url: process.env.CLIENT_URL + '/payment/cancel',
    });
    r.json({ url: session.url });
  } catch (e) {
    r.status(500).json({ message: e.message });
  }
});

router.post('/verify', verifyToken, async (q, r) => {
  try {
    if (!process.env.STRIPE_SECRET_KEY) return r.status(503).json({ message: 'Stripe is not configured' });
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
    const session = await stripe.checkout.sessions.retrieve(q.body.sessionId);
    if (session.payment_status !== 'paid' || session.metadata.userId !== q.user.sub) {
      return r.status(400).json({ message: 'Payment not verified' });
    }
    const user = await getPlatformUser(q.user.sub);
    if (!user) return r.status(404).json({ message: 'User not found' });
    user.plan = 'pro';
    await user.save();
    await Payment.updateOne(
      { stripeSessionId: session.id },
      { $setOnInsert: {
        userEmail: q.user.email, userName: user.name, userRole: session.metadata.role,
        planName: 'Pro', amount: (session.amount_total || 0) / 100, currency: session.currency,
        transactionId: session.payment_intent, stripeSessionId: session.id,
        paymentStatus: 'paid', paidAt: new Date(),
      } },
      { upsert: true },
    );
    r.json({ ok: true });
  } catch (e) {
    r.status(400).json({ message: e.message });
  }
});

// bKash Tokenized Checkout: the amount is deliberately read from server env, never from the browser.
router.post('/bkash/checkout', verifyToken, async (q, r) => {
  try {
    if (!isBkashConfigured()) return r.status(503).json({ message: 'bKash production/sandbox credentials are not configured' });
    const user = await getPlatformUser(q.user.sub);
    if (!user) return r.status(404).json({ message: 'User not found' });
    const amount = Number(user.role === 'tutor' ? process.env.BKASH_TUTOR_AMOUNT_BDT : process.env.BKASH_STUDENT_AMOUNT_BDT);
    if (!Number.isFinite(amount) || amount < 1 || amount > 1000000) {
      return r.status(503).json({ message: 'Set a valid BDT plan amount in server environment variables' });
    }
    const invoice = 'ML-' + Date.now().toString(36).toUpperCase() + '-' + randomUUID().slice(0, 8).toUpperCase();
    const callbackURL = process.env.BKASH_API_PUBLIC_URL.replace(/\/$/, '') + '/api/payments/bkash/callback';
    const created = await bkash.create({
      mode: '0011',
      payerReference: String(user.phone || user.email).slice(0, 70),
      callbackURL,
      amount: amount.toFixed(2),
      currency: 'BDT',
      intent: 'sale',
      merchantInvoiceNumber: invoice,
    });
    if (!created.paymentID || !created.bkashURL) throw new Error(created.statusMessage || 'bKash did not return a checkout URL');
    await Payment.create({
      userId: user.id, userEmail: user.email, userName: user.name, userRole: user.role,
      planName: 'Pro', amount, currency: 'BDT', stripeSessionId: paymentKey(created.paymentID),
      transactionId: created.paymentID, paymentStatus: 'pending',
      merchantInvoiceNumber: invoice, paymentProvider: 'bkash',
    });
    r.json({ url: created.bkashURL, paymentID: created.paymentID, invoice });
  } catch (e) {
    console.error('bKash checkout failed:', e.message);
    r.status(502).json({ message: 'Unable to start bKash checkout', detail: e.message });
  }
});

// bKash redirects the customer here after checkout. Server executes and verifies the payment.
router.get('/bkash/callback', async (q, r) => {
  const paymentID = String(q.query.paymentID || '');
  const status = String(q.query.status || '').toLowerCase();
  if (!paymentID) return r.redirect(clientUrl() + '/payment/cancel?provider=bkash');
  try {
    if (status !== 'success') throw new Error('Payment was not completed');
    await completeBkashPayment(paymentID);
    return r.redirect(clientUrl() + '/payment/success?provider=bkash&paymentID=' + encodeURIComponent(paymentID));
  } catch (e) {
    console.error('bKash callback verification failed:', e.message);
    return r.redirect(clientUrl() + '/payment/cancel?provider=bkash');
  }
});

// Authenticated status endpoint lets the client confirm the result after redirect.
router.get('/bkash/status/:paymentID', verifyToken, async (q, r) => {
  try {
    const payment = await Payment.findOne({
      stripeSessionId: paymentKey(q.params.paymentID),
      userId: q.user.sub,
      paymentProvider: 'bkash',
    });
    if (!payment) return r.status(404).json({ message: 'Payment not found' });
    if (payment.paymentStatus !== 'paid') {
      const result = await bkash.query(q.params.paymentID);
      if (['Completed', 'Success'].includes(String(result.transactionStatus || result.status || ''))) {
        await completeBkashPayment(q.params.paymentID);
      }
    }
    const refreshed = await Payment.findById(payment._id).lean();
    r.json({ ok: refreshed.paymentStatus === 'paid', status: refreshed.paymentStatus });
  } catch (e) {
    r.status(502).json({ message: 'Unable to verify bKash payment', detail: e.message });
  }
});

router.post('/bkash/search', verifyToken, async (q, r) => {
  try {
    if (q.user.role !== 'admin') return r.status(403).json({ message: 'Admin access required' });
    const trxID = String(q.body.trxID || '').trim();
    if (!trxID) return r.status(400).json({ message: 'trxID is required' });
    r.json(await bkash.search(trxID));
  } catch (e) { r.status(502).json({ message: e.message }); }
});

router.post('/bkash/refund', verifyToken, async (q, r) => {
  try {
    if (q.user.role !== 'admin') return r.status(403).json({ message: 'Admin access required' });
    const { paymentID, trxID, amount, reason = 'Customer refund' } = q.body;
    if (!paymentID || !trxID || !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
      return r.status(400).json({ message: 'paymentID, trxID and a valid amount are required' });
    }
    r.json(await bkash.refund({ paymentID, trxID, amount: Number(amount).toFixed(2), reason: String(reason).slice(0, 200) }));
  } catch (e) { r.status(502).json({ message: e.message }); }
});

export default router;
