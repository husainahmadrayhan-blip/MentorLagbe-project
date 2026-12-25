import { Router } from 'express';
import mongoose from 'mongoose';
import { verifyToken } from '../middleware.js';
import { BotUserAccess, BotService } from '../bot-saas-models.js';
import { Subscription } from '../bot-subscription-model.js';
import { BotUsageCounter, BotUsageReservation } from '../bot-usage-model.js';

const router = Router();
const validId = (value) => mongoose.Types.ObjectId.isValid(value);
const internalAuth = (req, res, next) => {
  const expected = process.env.BOT_INTERNAL_API_KEY;
  if (!expected) return res.status(503).json({ message: 'Internal usage API is not configured' });
  if (req.headers['x-bot-internal-key'] !== expected) return res.status(401).json({ message: 'Unauthorized internal service' });
  next();
};

router.get('/summary', verifyToken, async (req, res) => {
  const userId = String(req.user.sub);
  const access = await BotUserAccess.findOne({ userId, status: 'approved' }).lean();
  if (!access) return res.status(403).json({ message: 'Bot access is not approved' });
  const now = new Date();
  const subscription = await Subscription.findOne({
    userId, status: 'active', startsAt: { $lte: now }, expiresAt: { $gt: now },
  }).sort({ expiresAt: -1 }).populate('packageId').lean();
  if (!subscription?.packageId) return res.status(403).json({ message: 'No active Bot subscription' });
  const limits = subscription.packageId.serviceLimits || [];
  const counters = await BotUsageCounter.find({ userId, subscriptionId: subscription._id }).lean();
  const byService = new Map(counters.map((row) => [String(row.serviceId), row]));
  const services = await BotService.find({ _id: { $in: limits.map((x) => x.serviceId) }, active: true }).lean();
  res.json({
    subscription: { id: subscription._id, packageName: subscription.packageId.name, expiresAt: subscription.expiresAt },
    usage: services.map((service) => {
      const limit = limits.find((x) => String(x.serviceId) === String(service._id))?.limit ?? 0;
      const row = byService.get(String(service._id));
      return { serviceId: service._id, key: service.key, name: service.name, limit, used: row?.used || 0, reserved: row?.reserved || 0, remaining: Math.max(0, limit - (row?.used || 0) - (row?.reserved || 0)), unit: service.unit };
    }),
  });
});

// Internal Bot/service endpoints. Never expose BOT_INTERNAL_API_KEY to the browser.
router.post('/reserve', internalAuth, async (req, res) => {
  const { userId, serviceKey, idempotencyKey } = req.body || {};
  const units = Number(req.body?.units ?? 1);
  if (!userId || !serviceKey || !idempotencyKey || String(idempotencyKey).length > 160 || !Number.isInteger(units) || units < 1 || units > 10000) {
    return res.status(400).json({ message: 'userId, serviceKey, idempotencyKey and positive whole units are required' });
  }
  const prior = await BotUsageReservation.findOne({ idempotencyKey: String(idempotencyKey) }).lean();
  if (prior) {
    if (prior.userId !== String(userId) || prior.units !== units) return res.status(409).json({ message: 'Idempotency key was used with different request data' });
    return res.json({ ok: true, reservationId: prior._id, status: prior.status, reused: true });
  }
  const access = await BotUserAccess.findOne({ userId: String(userId), status: 'approved' }).lean();
  if (!access) return res.status(403).json({ message: 'Bot access is not approved' });
  const now = new Date();
  const subscription = await Subscription.findOne({
    userId: String(userId), status: 'active', startsAt: { $lte: now }, expiresAt: { $gt: now },
  }).sort({ expiresAt: -1 }).populate('packageId').lean();
  if (!subscription?.packageId) return res.status(403).json({ message: 'No active Bot subscription' });
  const service = await BotService.findOne({ key: String(serviceKey).toLowerCase(), active: true }).lean();
  if (!service) return res.status(404).json({ message: 'Active service not found' });
  const limitRow = (subscription.packageId.serviceLimits || []).find((x) => String(x.serviceId) === String(service._id));
  if (!limitRow || limitRow.limit < 1) return res.status(403).json({ message: 'Service is not included in this package' });

  let reservation;
  try {
    reservation = await BotUsageReservation.create({
      idempotencyKey: String(idempotencyKey), userId: String(userId), subscriptionId: subscription._id,
      serviceId: service._id, units, status: 'reserved',
    });
  } catch (error) {
    if (error.code === 11000) {
      const duplicate = await BotUsageReservation.findOne({ idempotencyKey: String(idempotencyKey) }).lean();
      if (duplicate && duplicate.userId === String(userId) && duplicate.units === units) return res.json({ ok: true, reservationId: duplicate._id, status: duplicate.status, reused: true });
      return res.status(409).json({ message: 'Duplicate idempotency key' });
    }
    throw error;
  }

  await BotUsageCounter.updateOne(
    { userId: String(userId), subscriptionId: subscription._id, serviceId: service._id },
    { $setOnInsert: { used: 0, reserved: 0 }, $set: { updatedAt: now } },
    { upsert: true },
  );
  const counter = await BotUsageCounter.findOneAndUpdate(
    {
      userId: String(userId), subscriptionId: subscription._id, serviceId: service._id,
      $expr: { $lte: [{ $add: ['$used', '$reserved', units] }, limitRow.limit] },
    },
    { $inc: { reserved: units }, $set: { updatedAt: now } },
    { new: true },
  );
  if (!counter) {
    await BotUsageReservation.deleteOne({ _id: reservation._id, status: 'reserved' });
    return res.status(429).json({ message: 'Package usage limit reached', limit: limitRow.limit });
  }
  res.status(201).json({ ok: true, reservationId: reservation._id, status: 'reserved', remaining: Math.max(0, limitRow.limit - counter.used - counter.reserved) });
});

router.post('/:reservationId/commit', internalAuth, async (req, res) => {
  if (!validId(req.params.reservationId)) return res.status(400).json({ message: 'Invalid reservation ID' });
  const reservation = await BotUsageReservation.findOneAndUpdate(
    { _id: req.params.reservationId, status: 'reserved' },
    { $set: { status: 'committed', updatedAt: new Date() } }, { new: true },
  );
  if (!reservation) {
    const existing = await BotUsageReservation.findById(req.params.reservationId).lean();
    if (existing?.status === 'committed') return res.json({ ok: true, status: 'committed', reused: true });
    return res.status(409).json({ message: 'Reservation not found or already released' });
  }
  await BotUsageCounter.updateOne(
    { userId: reservation.userId, subscriptionId: reservation.subscriptionId, serviceId: reservation.serviceId, reserved: { $gte: reservation.units } },
    { $inc: { reserved: -reservation.units, used: reservation.units }, $set: { updatedAt: new Date() } },
  );
  res.json({ ok: true, status: 'committed' });
});

router.post('/:reservationId/release', internalAuth, async (req, res) => {
  if (!validId(req.params.reservationId)) return res.status(400).json({ message: 'Invalid reservation ID' });
  const reservation = await BotUsageReservation.findOneAndUpdate(
    { _id: req.params.reservationId, status: 'reserved' },
    { $set: { status: 'released', updatedAt: new Date() } }, { new: true },
  );
  if (!reservation) {
    const existing = await BotUsageReservation.findById(req.params.reservationId).lean();
    if (existing?.status === 'released') return res.json({ ok: true, status: 'released', reused: true });
    return res.status(409).json({ message: 'Reservation not found or already committed' });
  }
  await BotUsageCounter.updateOne(
    { userId: reservation.userId, subscriptionId: reservation.subscriptionId, serviceId: reservation.serviceId, reserved: { $gte: reservation.units } },
    { $inc: { reserved: -reservation.units }, $set: { updatedAt: new Date() } },
  );
  res.json({ ok: true, status: 'released' });
});

export default router;
