import { Router } from 'express';
import { verifyToken } from '../middleware.js';
import { BotUserAccess, BotPackage } from '../bot-saas-models.js';

const router = Router();
router.use(verifyToken);

// A signed-in platform user can request Bot access without changing their
// existing Student/Tutor role or account record.
router.get('/access', async (req, res) => {
  const userId = String(req.user.sub);
  const access = await BotUserAccess.findOne({ userId }).lean();
  res.json({ status: access?.status || 'not_requested', access: access || null });
});

router.post('/access/request', async (req, res) => {
  const userId = String(req.user.sub);
  const existing = await BotUserAccess.findOne({ userId });
  if (existing?.status === 'approved') {
    return res.status(200).json({ ok: true, status: 'approved', message: 'Bot access is already approved' });
  }
  if (existing?.status === 'disabled') {
    return res.status(403).json({ ok: false, status: 'disabled', message: 'Contact an administrator to restore access' });
  }

  const access = await BotUserAccess.findOneAndUpdate(
    { userId },
    {
      $set: { status: 'pending', note: '', updatedAt: new Date() },
      $setOnInsert: { createdAt: new Date() },
    },
    { new: true, upsert: true, runValidators: true },
  );
  res.status(202).json({ ok: true, status: access.status, message: 'Access request submitted for admin review' });
});

// Only active packages are visible to signed-in customers.
router.get('/packages', async (_req, res) => {
  const packages = await BotPackage.find({ active: true })
    .select('name description price currency durationDays serviceLimits')
    .sort({ price: 1 })
    .lean();
  res.json({ packages });
});

export default router;
