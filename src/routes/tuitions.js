import { Router } from 'express';
import { User, Tuition } from '../models.js';
import { verifyToken, verifyTutor } from '../middleware.js';

const router = Router();

router.get('/', async (q, r) => {
  try {
    const { q: term = '', subject = '', classLevel = '', mode = '', page = 1, limit = 9 } = q.query;
    const filter = { approvalStatus: 'approved', isActive: true };
    if (term) {
      filter.$or = [
        { title: { $regex: term, $options: 'i' } },
        { subject: { $regex: term, $options: 'i' } },
      ];
    }
    if (subject) filter.subject = subject;
    if (classLevel) filter.classLevel = classLevel;
    if (mode) filter.mode = mode;

    const currentPage = Math.max(1, Number(page));
    const pageSize = Math.min(30, Math.max(1, Number(limit)));
    const [items, total] = await Promise.all([
      Tuition.find(filter).sort({ createdAt: -1 }).skip((currentPage - 1) * pageSize).limit(pageSize),
      Tuition.countDocuments(filter),
    ]);
    r.json({ items, total, page: currentPage, pages: Math.ceil(total / pageSize) });
  } catch (e) {
    r.status(500).json({ message: e.message });
  }
});

router.get('/:id', async (q, r) => {
  try {
    const tuition = await Tuition.findOne({
      _id: q.params.id,
      approvalStatus: 'approved',
      isActive: true,
    });
    tuition ? r.json(tuition) : r.status(404).json({ message: 'Tuition not found' });
  } catch {
    r.status(400).json({ message: 'Invalid id' });
  }
});

router.post('/', verifyToken, verifyTutor, async (q, r) => {
  try {
    const user = await User.findOne({ _id: q.user.sub, recordType: 'user' });
    if (!user) return r.status(404).json({ message: 'User not found' });

    const count = await Tuition.countDocuments({ tutorEmail: user.email });
    if (user.plan !== 'pro' && count >= 2) {
      return r.status(403).json({ message: 'Free plan allows 2 posts. Upgrade to Pro.' });
    }

    const data = q.body;
    if (!data.title || !data.subject || !data.classLevel ||
      !['Online', 'Offline'].includes(data.mode) || !data.monthlyFee || !data.description) {
      return r.status(400).json({ message: 'Please complete all required fields' });
    }

    const tuition = await Tuition.create({
      ...data,
      tutorName: user.name,
      tutorEmail: user.email,
      approvalStatus: 'pending',
      isActive: true,
    });
    r.status(201).json(tuition);
  } catch (e) {
    r.status(400).json({ message: e.message });
  }
});

export default router;
