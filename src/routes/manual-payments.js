import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { Payment, User } from '../models.js';
import { verifyToken } from '../middleware.js';

const router = Router();
const getUser = (id) => User.findOne({ _id: id, recordType: 'user' });
const clean = (v, max=120) => String(v || '').trim().slice(0,max);

router.post('/request', verifyToken, async (req, res) => {
  try {
    const user = await getUser(req.user.sub);
    if (!user) return res.status(404).json({ message: 'User not found' });
    const role = user.role === 'tutor' ? 'tutor' : 'student';
    const amount = Number(role === 'tutor' ? process.env.MANUAL_TUTOR_AMOUNT_BDT : process.env.MANUAL_STUDENT_AMOUNT_BDT);
    if (!Number.isFinite(amount) || amount < 1) return res.status(503).json({ message: 'Payment amount is not configured yet' });
    const method = clean(req.body.method, 20).toLowerCase();
    const senderNumber = clean(req.body.senderNumber, 20);
    const transactionId = clean(req.body.transactionId, 80);
    if (!['bkash-personal','bkash-merchant','nagad','rocket','bangla-qr'].includes(method)) return res.status(400).json({ message: 'Invalid payment method' });
    if (!/^01[3-9]\d{8}$/.test(senderNumber)) return res.status(400).json({ message: 'Enter a valid sender mobile number' });
    if (transactionId.length < 5) return res.status(400).json({ message: 'Enter the transaction ID' });
    const duplicate = await Payment.findOne({ transactionId, paymentProvider: 'manual' });
    if (duplicate) return res.status(409).json({ message: 'This transaction ID has already been submitted' });
    const invoice = 'MLM-' + randomUUID().slice(0,12).toUpperCase();
    const payment = await Payment.create({
      userId: user.id, userEmail: user.email, userName: user.name, userRole: role,
      planName: 'Pro', amount, currency: 'BDT', stripeSessionId: 'manual:' + invoice,
      transactionId, paymentStatus: 'pending', paymentProvider: 'manual',
      merchantInvoiceNumber: invoice, paymentMethod: method, senderNumber,
    });
    res.status(201).json({ ok: true, requestId: payment.id, invoice, status: 'pending' });
  } catch (error) {
    console.error('Manual payment request failed:', error.message);
    res.status(500).json({ message: 'Could not submit payment request' });
  }
});

router.get('/my-requests', verifyToken, async (req, res) => {
  const rows = await Payment.find({ userId: req.user.sub, paymentProvider: 'manual' })
    .select('amount currency paymentStatus paymentMethod transactionId merchantInvoiceNumber createdAt paidAt')
    .sort({ createdAt: -1 }).limit(20).lean();
  res.json(rows);
});

export default router;
