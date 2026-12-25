import { Router } from 'express';
import mongoose from 'mongoose';
import { verifyToken, verifyAdmin } from '../middleware.js';
import { User } from '../models.js';
import { BotPackage } from '../bot-saas-models.js';
import { Subscription } from '../bot-subscription-model.js';

const router = Router();
const validId = (value) => mongoose.Types.ObjectId.isValid(value);

// Customer: return the current subscription and its package limits.
router.get('/current', verifyToken, async (req, res) => {
  const now = new Date();
  const subscription = await Subscription.findOne({
    userId: String(req.user.sub),
    status: 'active',
    startsAt: { $lte: now },
    expiresAt: { $gt: now },
  }).sort({ expiresAt: -1 }).populate('packageId').lean();

  if (!subscription) {
    const latest = await Subscription.findOne({ userId: String(req.user.sub) })
      .sort({ createdAt: -1 }).lean();
    if (latest?.status === 'active' && latest.expiresAt <= now) {
      await Subscription.updateOne({ _id: latest._id, status: 'active' }, { $set: { status: 'expired', updatedAt: now } });
    }
    return res.json({ subscription: null, status: latest?.status === 'active' ? 'expired' : (latest?.status || 'none') });
  }
  res.json({ subscription, status: 'active' });
});

// Admin: activate/renew a subscription after payment has been verified externally.
router.post('/admin/activate', verifyToken, verifyAdmin, async (req, res) => {
  const { userId, packageId } = req.body || {};
  if (!mongoose.Types.ObjectId.isValid(userId) || !validId(packageId)) {
    return res.status(400).json({ message: 'Valid userId and packageId are required' });
  }
  const [user, pack] = await Promise.all([
    User.findOne({ _id: userId, recordType: 'user' }).select('_id'),
    BotPackage.findOne({ _id: packageId, active: true }).select('durationDays'),
  ]);
  if (!user) return res.status(404).json({ message: 'User not found' });
  if (!pack) return res.status(404).json({ message: 'Active package not found' });

  const now = new Date();
  const current = await Subscription.findOne({
    userId: String(user._id), status: 'active', expiresAt: { $gt: now },
  }).sort({ expiresAt: -1 });
  const startsAt = current?.expiresAt > now ? current.expiresAt : now;
  const expiresAt = new Date(startsAt.getTime() + pack.durationDays * 24 * 60 * 60 * 1000);

  const subscription = await Subscription.create({
    userId: String(user._id), packageId: pack._id, status: 'active',
    startsAt, expiresAt, paymentReference: String(req.body.paymentReference || '').trim().slice(0, 120),
    activatedBy: String(req.user.sub), createdAt: now, updatedAt: now,
  });
  res.status(201).json({ ok: true, subscription });
});

export default router;
