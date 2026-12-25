import { Router } from 'express';
import { User, Tuition, Payment } from '../models.js';
import { verifyToken, verifyAdmin } from '../middleware.js';

const router = Router();
const platformUserFilter = { recordType: 'user' };

router.get('/stats', verifyToken, verifyAdmin, async (q, r) => {
  const [users, tutors, pending, approved, payments] = await Promise.all([
    User.countDocuments(platformUserFilter),
    User.countDocuments({ ...platformUserFilter, role: 'tutor' }),
    Tuition.countDocuments({ approvalStatus: 'pending' }),
    Tuition.countDocuments({ approvalStatus: 'approved' }),
    Payment.aggregate([
      { $match: { paymentStatus: 'paid' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
  ]);

  r.json({
    users,
    tutors,
    pending,
    approved,
    revenue: payments[0]?.total || 0,
  });
});

router.get('/users', verifyToken, verifyAdmin, async (q, r) => {
  const users = await User.find(platformUserFilter)
    .select('-password')
    .sort({ createdAt: -1 });
  r.json(users);
});

router.patch('/users/:id/role', verifyToken, verifyAdmin, async (q, r) => {
  if (!['student', 'tutor', 'admin'].includes(q.body.role)) {
    return r.status(400).json({ message: 'Invalid role' });
  }

  const user = await User.findOneAndUpdate(
    { _id: q.params.id, ...platformUserFilter },
    { role: q.body.role },
    { new: true },
  ).select('-password');

  user ? r.json(user) : r.status(404).json({ message: 'User not found' });
});

router.get('/tuitions', verifyToken, verifyAdmin, async (q, r) => {
  r.json(await Tuition.find().sort({ createdAt: -1 }));
});

router.patch('/tuitions/:id/review', verifyToken, verifyAdmin, async (q, r) => {
  if (!['approved', 'rejected'].includes(q.body.approvalStatus)) {
    return r.status(400).json({ message: 'Invalid status' });
  }
  r.json(await Tuition.findByIdAndUpdate(
    q.params.id,
    { approvalStatus: q.body.approvalStatus },
    { new: true },
  ));
});

router.get('/payments', verifyToken, verifyAdmin, async (q, r) => {
  const visiblePayments = await Payment.find({
    recordType: { $nin: ['wallet_ledger', 'billing_hold'] },
  }).sort({ paidAt: -1 });
  r.json(visiblePayments);
});

export default router;
