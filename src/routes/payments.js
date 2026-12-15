import { Router } from 'express';
import Stripe from 'stripe';
import { User, Payment } from '../models.js';
import { verifyToken } from '../middleware.js';

const router = Router();
const getPlatformUser = (id) => User.findOne({ _id: id, recordType: 'user' });

router.post('/checkout', verifyToken, async (q, r) => {
  try {
    if (!process.env.STRIPE_SECRET_KEY) {
      return r.status(503).json({ message: 'Stripe is not configured' });
    }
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
    if (!process.env.STRIPE_SECRET_KEY) {
      return r.status(503).json({ message: 'Stripe is not configured' });
    }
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
      {
        $setOnInsert: {
          userEmail: q.user.email,
          userName: user.name,
          userRole: session.metadata.role,
          planName: 'Pro',
          amount: (session.amount_total || 0) / 100,
          currency: session.currency,
          transactionId: session.payment_intent,
          stripeSessionId: session.id,
          paymentStatus: 'paid',
          paidAt: new Date(),
        },
      },
      { upsert: true },
    );

    r.json({ ok: true });
  } catch (e) {
    r.status(400).json({ message: e.message });
  }
});

export default router;
