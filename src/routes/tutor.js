import { Router } from 'express';
import { Tuition, Application } from '../models.js';
import { verifyToken, verifyTutor } from '../middleware.js';

const router = Router();

const editableTuitionFields = [
  'title',
  'subject',
  'classLevel',
  'mode',
  'location',
  'monthlyFee',
  'daysPerWeek',
  'bannerImage',
  'description',
  'isActive',
];

router.get('/tuitions', verifyToken, verifyTutor, async (q, r) => {
  r.json(await Tuition.find({ tutorEmail: q.user.email }).sort({ createdAt: -1 }));
});

router.get('/applicants', verifyToken, verifyTutor, async (q, r) => {
  r.json(await Application.find({ tutorEmail: q.user.email }).sort({ appliedAt: -1 }));
});

router.patch('/applications/:id', verifyToken, verifyTutor, async (q, r) => {
  if (!['accepted', 'rejected'].includes(q.body.status)) {
    return r.status(400).json({ message: 'Invalid status' });
  }

  const application = await Application.findOneAndUpdate(
    { _id: q.params.id, tutorEmail: q.user.email },
    { status: q.body.status },
    { new: true },
  );

  application ? r.json(application) : r.status(404).json({ message: 'Not found' });
});

router.patch('/tuitions/:id', verifyToken, verifyTutor, async (q, r) => {
  // Allow only content fields and the tutor's own Active/Closed switch.
  // In particular, never accept tutorEmail, tutorName or approvalStatus here.
  const updates = Object.fromEntries(
    editableTuitionFields
      .filter((field) => Object.prototype.hasOwnProperty.call(q.body || {}, field))
      .map((field) => [field, q.body[field]]),
  );

  if (!Object.keys(updates).length) {
    return r.status(400).json({ message: 'No editable tuition fields supplied' });
  }
  if (updates.mode !== undefined && !['Online', 'Offline'].includes(updates.mode)) {
    return r.status(400).json({ message: 'Mode must be Online or Offline' });
  }
  if (updates.monthlyFee !== undefined &&
      (!Number.isFinite(Number(updates.monthlyFee)) || Number(updates.monthlyFee) < 1)) {
    return r.status(400).json({ message: 'Monthly fee must be a positive number' });
  }
  if (updates.daysPerWeek !== undefined &&
      (!Number.isInteger(Number(updates.daysPerWeek)) ||
       Number(updates.daysPerWeek) < 1 || Number(updates.daysPerWeek) > 7)) {
    return r.status(400).json({ message: 'Days per week must be between 1 and 7' });
  }
  if (updates.isActive !== undefined && typeof updates.isActive !== 'boolean') {
    return r.status(400).json({ message: 'Active status must be true or false' });
  }

  if (updates.monthlyFee !== undefined) updates.monthlyFee = Number(updates.monthlyFee);
  if (updates.daysPerWeek !== undefined) updates.daysPerWeek = Number(updates.daysPerWeek);

  const tuition = await Tuition.findOneAndUpdate(
    { _id: q.params.id, tutorEmail: q.user.email },
    { $set: updates },
    { new: true, runValidators: true },
  );

  tuition ? r.json(tuition) : r.status(404).json({ message: 'Not found' });
});

router.delete('/tuitions/:id', verifyToken, verifyTutor, async (q, r) => {
  const tuition = await Tuition.findOneAndDelete({
    _id: q.params.id,
    tutorEmail: q.user.email,
  });

  tuition ? r.json({ ok: true }) : r.status(404).json({ message: 'Not found' });
});

export default router;
