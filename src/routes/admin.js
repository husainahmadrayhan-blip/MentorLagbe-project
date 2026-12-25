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
  r.json(await Payment.find().sort({ createdAt: -1, paidAt: -1 }));
});

router.get('/manual-payment-requests', verifyToken, verifyAdmin, async (q, r) => {
  const rows = await Payment.find({ paymentProvider: 'manual' }).sort({ createdAt: -1 }).limit(200).lean();
  r.json(rows);
});

router.patch('/manual-payment-requests/:id', verifyToken, verifyAdmin, async (q, r) => {
  const status = String(q.body.status || '');
  if (!['paid', 'rejected'].includes(status)) return r.status(400).json({ message: 'Status must be paid or rejected' });
  const payment = await Payment.findOne({ _id: q.params.id, paymentProvider: 'manual' });
  if (!payment) return r.status(404).json({ message: 'Payment request not found' });
  if (payment.paymentStatus === 'paid') return r.status(409).json({ message: 'This payment is already approved' });
  payment.paymentStatus = status;
  if (status === 'paid') {
    const user = await User.findOne({ _id: payment.userId, recordType: 'user' });
    if (!user) return r.status(404).json({ message: 'Payment user not found' });
    user.plan = 'pro';
    await user.save();
    payment.paidAt = new Date();
  }
  await payment.save();
  r.json({ ok: true, status: payment.paymentStatus });
});

export default router;
