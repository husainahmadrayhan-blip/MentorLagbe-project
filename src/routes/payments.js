import { Router } from 'express';
import Stripe from 'stripe';
import { User, Payment } from '../models.js';
import { verifyToken } from '../middleware.js';

const router = Router();
const getPlatformUser = (id) => User.findOne({ _id: id, recordType: 'user' });
const getStripeId = (value) => (typeof value === 'string' ? value : value?.id || null);

async function syncSubscriptionPlan({
  userId,
  subscriptionId,
  customerId,
  status,
  updatedAt = new Date(),
}) {
  if (!userId) return;

  const isEntitled = status === 'active' || status === 'trialing';
  await User.updateOne(
    {
      _id: userId,
      recordType: 'user',
      $or: [
        { stripeSubscriptionStatusUpdatedAt: { $exists: false } },
        { stripeSubscriptionStatusUpdatedAt: { $lte: updatedAt } },
      ],
    },
    {
      $set: {
        plan: isEntitled ? 'pro' : 'free',
        stripeSubscriptionId: subscriptionId || undefined,
        stripeCustomerId: customerId || undefined,
        stripeSubscriptionStatus: status,
        stripeSubscriptionStatusUpdatedAt: updatedAt,
      },
    },
  );
}

async function recordPaidCheckoutSession(session, eventCreatedAt = null) {
  const userId = session.metadata?.userId;
  if (!userId || !['paid', 'no_payment_required'].includes(session.payment_status)) {
    return;
  }

  const user = await getPlatformUser(userId);
  if (!user) return;

  const paidAt = eventCreatedAt || (
    session.created ? new Date(session.created * 1000) : new Date()
  );

  await syncSubscriptionPlan({
    userId,
    subscriptionId: getStripeId(session.subscription),
    customerId: getStripeId(session.customer),
    status: 'active',
    updatedAt: paidAt,
  });

  await Payment.updateOne(
    { stripeSessionId: session.id },
    {
      $set: {
        userEmail: user.email,
        userName: user.name,
        userRole: session.metadata.role || user.role,
        planName: 'Pro',
        amount: (session.amount_total || 0) / 100,
        currency: session.currency,
        transactionId: getStripeId(session.payment_intent),
        stripeSessionId: session.id,
        stripeCustomerId: getStripeId(session.customer),
        stripeSubscriptionId: getStripeId(session.subscription),
        paymentStatus: 'paid',
        paidAt,
      },
    },
    { upsert: true },
  );
}

export const stripeWebhookHandler = async (req, res) => {
  if (!process.env.STRIPE_SECRET_KEY || !process.env.STRIPE_WEBHOOK_SECRET) {
    return res.status(503).json({ message: 'Stripe webhook is not configured' });
  }

  const signature = req.headers['stripe-signature'];
  if (!signature || !Buffer.isBuffer(req.body)) {
    return res.status(400).json({ message: 'Invalid Stripe webhook request' });
  }

  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  let event;

  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET,
    );
  } catch (error) {
    console.warn('Stripe webhook signature verification failed:', error.message);
    return res.status(400).json({ message: 'Invalid Stripe webhook signature' });
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        await recordPaidCheckoutSession(
          event.data.object,
          new Date(event.created * 1000),
        );
        break;

      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const subscription = event.data.object;
        await syncSubscriptionPlan({
          userId: subscription.metadata?.userId,
          subscriptionId: subscription.id,
          customerId: getStripeId(subscription.customer),
          status: subscription.status,
          updatedAt: new Date(event.created * 1000),
        });
        break;
      }

      default:
        break;
    }

    return res.status(200).json({ received: true });
  } catch (error) {
    console.error('Stripe webhook processing failed:', error.message);
    return res.status(500).json({ message: 'Stripe webhook processing failed' });
  }
};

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
      subscription_data: {
        metadata: { userId: user.id, role: user.role },
      },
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
    if (
      session.payment_status !== 'paid'
      || session.metadata?.userId !== q.user.sub
    ) {
      return r.status(400).json({ message: 'Payment not verified' });
    }

    const user = await getPlatformUser(q.user.sub);
    if (!user) return r.status(404).json({ message: 'User not found' });

    await recordPaidCheckoutSession(session);
    r.json({ ok: true });
  } catch (e) {
    r.status(400).json({ message: e.message });
  }
});

export default router;
