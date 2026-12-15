import { Router } from 'express';
import { User, Tuition, Application } from '../models.js';
import { verifyToken, verifyStudent } from '../middleware.js';

const router = Router();
const getPlatformUser = (id) => User.findOne({ _id: id, recordType: 'user' });

router.post('/', verifyToken, verifyStudent, async (q, r) => {
  try {
    const user = await getPlatformUser(q.user.sub);
    const tuition = await Tuition.findOne({
      _id: q.body.tuitionId,
      approvalStatus: 'approved',
      isActive: true,
    });
    if (!user) return r.status(404).json({ message: 'User not found' });
    if (!tuition) return r.status(404).json({ message: 'Tuition unavailable' });

    if (await Application.findOne({ tuitionId: tuition.id, studentEmail: user.email })) {
      return r.status(409).json({ message: 'Already applied' });
    }

    const studentPhone = String(q.body.studentPhone || '').trim();
    const preferredSchedule = String(q.body.preferredSchedule || '').trim();
    const studentNote = String(q.body.studentNote || '').trim().slice(0, 1000);

    if (!studentPhone || !preferredSchedule) {
      return r.status(400).json({ message: 'Phone and preferred schedule are required' });
    }

    // Never spread the untrusted request body after verified database fields:
    // identity, tutor, tuition and status must come from trusted records.
    const application = await Application.create({
      tuitionId: tuition.id,
      tuitionTitle: tuition.title,
      subject: tuition.subject,
      monthlyFee: tuition.monthlyFee,
      tutorEmail: tuition.tutorEmail,
      studentName: user.name,
      studentEmail: user.email,
      studentPhone,
      preferredSchedule,
      studentNote,
      status: 'pending',
    });
    r.status(201).json(application);
  } catch (e) {
    r.status(400).json({ message: e.message });
  }
});

router.get('/applications', verifyToken, verifyStudent, async (q, r) => {
  r.json(await Application.find({ studentEmail: q.user.email }).sort({ appliedAt: -1 }));
});

router.delete('/applications/:id', verifyToken, verifyStudent, async (q, r) => {
  const application = await Application.findOneAndDelete({
    _id: q.params.id,
    studentEmail: q.user.email,
    status: 'pending',
  });
  application
    ? r.json({ ok: true })
    : r.status(404).json({ message: 'Pending application not found' });
});

router.post('/saved/:id', verifyToken, verifyStudent, async (q, r) => {
  const user = await getPlatformUser(q.user.sub);
  if (!user) return r.status(404).json({ message: 'User not found' });

  const id = q.params.id;
  const has = (user.bookmarks || []).includes(id);
  if (has) {
    user.bookmarks = user.bookmarks.filter((item) => item !== id);
  } else {
    if (user.plan !== 'pro' && user.bookmarks.length >= 5) {
      return r.status(403).json({ message: 'Free plan allows 5 saved tuitions' });
    }
    user.bookmarks.push(id);
  }

  await user.save();
  r.json({ saved: !has });
});

router.get('/saved', verifyToken, verifyStudent, async (q, r) => {
  const user = await getPlatformUser(q.user.sub);
  if (!user) return r.status(404).json({ message: 'User not found' });

  r.json(await Tuition.find({
    _id: { $in: user.bookmarks || [] },
    approvalStatus: 'approved',
    isActive: true,
  }));
});

router.post('/:tuitionId', verifyToken, verifyStudent, async (q, r) => {
  try {
    const user = await getPlatformUser(q.user.sub);
    if (!user) return r.status(404).json({ message: 'User not found' });

    const application = await Application.findOne({
      tuitionId: q.params.tuitionId,
      studentEmail: user.email,
      status: 'accepted',
    });
    if (!application) {
      return r.status(403).json({ message: 'Only students with an accepted application can review this tuition' });
    }

    const tuition = await Tuition.findById(q.params.tuitionId);
    if (!tuition) return r.status(404).json({ message: 'Tuition not found' });
    if (tuition.reviews.some((review) => review.studentEmail === user.email)) {
      return r.status(409).json({ message: 'You already reviewed this tuition' });
    }

    const rating = Number(q.body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return r.status(400).json({ message: 'Rating must be 1 to 5' });
    }

    tuition.reviews.push({
      studentEmail: user.email,
      studentName: user.name,
      rating,
      comment: String(q.body.comment || '').slice(0, 1000),
    });
    await tuition.save();
    r.status(201).json({ ok: true, reviews: tuition.reviews });
  } catch (e) {
    r.status(400).json({ message: e.message });
  }
});

export default router;
