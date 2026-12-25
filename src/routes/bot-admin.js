import { Router } from 'express';
import mongoose from 'mongoose';
import { User } from '../models.js';
import { verifyToken, verifyAdmin } from '../middleware.js';
import { BotUserAccess, BotService, BotPackage, BotUserPrice } from '../bot-saas-models.js';

const router = Router();
const platformUserFilter = { recordType: 'user' };
const validId = (value) => mongoose.Types.ObjectId.isValid(value);
const cleanText = (value, max = 500) => String(value ?? '').trim().slice(0, max);

router.use(verifyToken, verifyAdmin);

router.get('/overview', async (_req, res) => {
  const [users, pending, approved, disabled, services, packages] = await Promise.all([
    User.countDocuments(platformUserFilter),
    BotUserAccess.countDocuments({ status: 'pending' }),
    BotUserAccess.countDocuments({ status: 'approved' }),
    BotUserAccess.countDocuments({ status: 'disabled' }),
    BotService.countDocuments(),
    BotPackage.countDocuments(),
  ]);
  res.json({ users, pending, approved, disabled, services, packages });
});

router.get('/users', async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
  const [users, total] = await Promise.all([
    User.find(platformUserFilter).select('-password').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    User.countDocuments(platformUserFilter),
  ]);
  const ids = users.map((user) => String(user._id));
  const accessRows = await BotUserAccess.find({ userId: { $in: ids } }).lean();
  const accessByUser = new Map(accessRows.map((row) => [row.userId, row]));
  res.json({
    users: users.map((user) => ({ ...user, botAccess: accessByUser.get(String(user._id)) || { status: 'not_requested' } })),
    page, limit, total,
  });
});

router.patch('/users/:id/review', async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Invalid user ID' });
  const decision = String(req.body.decision || '');
  if (!['approved', 'rejected'].includes(decision)) {
    return res.status(400).json({ message: 'Decision must be approved or rejected' });
  }
  const user = await User.findOne({ _id: req.params.id, ...platformUserFilter }).select('_id');
  if (!user) return res.status(404).json({ message: 'User not found' });
  const access = await BotUserAccess.findOneAndUpdate(
    { userId: String(user._id) },
    { $set: { status: decision, reviewedBy: req.user.sub, reviewedAt: new Date(), note: cleanText(req.body.note), updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } },
    { new: true, upsert: true, runValidators: true },
  );
  res.json({ ok: true, access });
});

router.patch('/users/:id/disable', async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Invalid user ID' });
  if (typeof req.body.disabled !== 'boolean') return res.status(400).json({ message: 'disabled must be boolean' });
  const user = await User.findOne({ _id: req.params.id, ...platformUserFilter }).select('_id');
  if (!user) return res.status(404).json({ message: 'User not found' });
  const status = req.body.disabled ? 'disabled' : 'approved';
  const access = await BotUserAccess.findOneAndUpdate(
    { userId: String(user._id) },
    { $set: { status, reviewedBy: req.user.sub, reviewedAt: new Date(), updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } },
    { new: true, upsert: true, runValidators: true },
  );
  res.json({ ok: true, access });
});

router.get('/services', async (_req, res) => {
  res.json(await BotService.find().sort({ name: 1 }).lean());
});

router.post('/services', async (req, res) => {
  const key = cleanText(req.body.key, 60).toLowerCase().replace(/[^a-z0-9-]/g, '-');
  const name = cleanText(req.body.name, 100);
  const defaultPrice = Number(req.body.defaultPrice ?? 0);
  const defaultLimit = Number(req.body.defaultLimit ?? 0);
  if (!key || !name || !Number.isFinite(defaultPrice) || defaultPrice < 0 || !Number.isInteger(defaultLimit) || defaultLimit < 0) {
    return res.status(400).json({ message: 'Valid key, name, price and whole-number limit are required' });
  }
  try {
    const service = await BotService.create({
      key, name, description: cleanText(req.body.description), defaultPrice, defaultLimit,
      unit: cleanText(req.body.unit, 30) || 'uses', active: req.body.active !== false,
    });
    res.status(201).json(service);
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'Service key already exists' });
    throw error;
  }
});

router.patch('/services/:id', async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Invalid service ID' });
  const updates = {};
  if (req.body.name !== undefined) updates.name = cleanText(req.body.name, 100);
  if (req.body.description !== undefined) updates.description = cleanText(req.body.description);
  if (req.body.active !== undefined) updates.active = Boolean(req.body.active);
  if (req.body.defaultPrice !== undefined) updates.defaultPrice = Number(req.body.defaultPrice);
  if (req.body.defaultLimit !== undefined) updates.defaultLimit = Number(req.body.defaultLimit);
  if (req.body.unit !== undefined) updates.unit = cleanText(req.body.unit, 30);
  if ((updates.defaultPrice !== undefined && (!Number.isFinite(updates.defaultPrice) || updates.defaultPrice < 0)) ||
      (updates.defaultLimit !== undefined && (!Number.isInteger(updates.defaultLimit) || updates.defaultLimit < 0))) {
    return res.status(400).json({ message: 'Price must be non-negative and limit must be a whole number' });
  }
  updates.updatedAt = new Date();
  const service = await BotService.findByIdAndUpdate(req.params.id, { $set: updates }, { new: true, runValidators: true });
  service ? res.json(service) : res.status(404).json({ message: 'Service not found' });
});

router.get('/packages', async (_req, res) => {
  res.json(await BotPackage.find().sort({ createdAt: -1 }).lean());
});

router.post('/packages', async (req, res) => {
  const name = cleanText(req.body.name, 100);
  const price = Number(req.body.price);
  const durationDays = Number(req.body.durationDays);
  const rawLimits = Array.isArray(req.body.serviceLimits) ? req.body.serviceLimits : [];
  if (!name || !Number.isFinite(price) || price < 0 || !Number.isInteger(durationDays) || durationDays < 1) {
    return res.status(400).json({ message: 'Valid package name, price and durationDays are required' });
  }
  const serviceLimits = [];
  for (const item of rawLimits) {
    if (!validId(item.serviceId) || !Number.isInteger(Number(item.limit)) || Number(item.limit) < 0) {
      return res.status(400).json({ message: 'Each service limit needs a valid serviceId and non-negative whole number' });
    }
    serviceLimits.push({ serviceId: item.serviceId, limit: Number(item.limit) });
  }
  const serviceIds = [...new Set(serviceLimits.map((item) => String(item.serviceId)))];
  const count = await BotService.countDocuments({ _id: { $in: serviceIds } });
  if (count !== serviceIds.length) return res.status(400).json({ message: 'One or more services do not exist' });
  const pack = await BotPackage.create({
    name, description: cleanText(req.body.description), price, durationDays, serviceLimits,
    currency: 'BDT', active: req.body.active !== false,
  });
  res.status(201).json(pack);
});

router.patch('/packages/:id', async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Invalid package ID' });
  const updates = {};
  if (req.body.name !== undefined) updates.name = cleanText(req.body.name, 100);
  if (req.body.description !== undefined) updates.description = cleanText(req.body.description);
  if (req.body.price !== undefined) updates.price = Number(req.body.price);
  if (req.body.durationDays !== undefined) updates.durationDays = Number(req.body.durationDays);
  if (req.body.active !== undefined) updates.active = Boolean(req.body.active);
  if (req.body.serviceLimits !== undefined) {
    if (!Array.isArray(req.body.serviceLimits)) return res.status(400).json({ message: 'serviceLimits must be an array' });
    const ids = req.body.serviceLimits.map((item) => String(item.serviceId));
    if (req.body.serviceLimits.some((item) => !validId(item.serviceId) || !Number.isInteger(Number(item.limit)) || Number(item.limit) < 0)) {
      return res.status(400).json({ message: 'Invalid service limit entry' });
    }
    const uniqueIds = [...new Set(ids)];
    if (await BotService.countDocuments({ _id: { $in: uniqueIds } }) !== uniqueIds.length) {
      return res.status(400).json({ message: 'One or more services do not exist' });
    }
    updates.serviceLimits = req.body.serviceLimits.map((item) => ({ serviceId: item.serviceId, limit: Number(item.limit) }));
  }
  if ((updates.price !== undefined && (!Number.isFinite(updates.price) || updates.price < 0)) ||
      (updates.durationDays !== undefined && (!Number.isInteger(updates.durationDays) || updates.durationDays < 1))) {
    return res.status(400).json({ message: 'Invalid price or duration' });
  }
  updates.updatedAt = new Date();
  const pack = await BotPackage.findByIdAndUpdate(req.params.id, { $set: updates }, { new: true, runValidators: true });
  pack ? res.json(pack) : res.status(404).json({ message: 'Package not found' });
});

router.put('/users/:id/pricing', async (req, res) => {
  if (!validId(req.params.id) || !validId(req.body.packageId)) return res.status(400).json({ message: 'Valid user ID and packageId are required' });
  const user = await User.findOne({ _id: req.params.id, ...platformUserFilter }).select('_id');
  if (!user) return res.status(404).json({ message: 'User not found' });
  const pack = await BotPackage.findById(req.body.packageId).select('_id');
  if (!pack) return res.status(404).json({ message: 'Package not found' });
  const price = req.body.price === null || req.body.price === undefined || req.body.price === '' ? undefined : Number(req.body.price);
  const discountType = String(req.body.discountType || 'none');
  const discountValue = Number(req.body.discountValue ?? 0);
  if ((price !== undefined && (!Number.isFinite(price) || price < 0)) ||
      !['none', 'fixed', 'percent'].includes(discountType) || !Number.isFinite(discountValue) || discountValue < 0 ||
      (discountType === 'percent' && discountValue > 100)) {
    return res.status(400).json({ message: 'Invalid custom price or discount' });
  }
  const override = await BotUserPrice.findOneAndUpdate(
    { userId: String(user._id), packageId: pack._id },
    { $set: {
      price, discountType, discountValue,
      startsAt: req.body.startsAt ? new Date(req.body.startsAt) : undefined,
      expiresAt: req.body.expiresAt ? new Date(req.body.expiresAt) : undefined,
      reason: cleanText(req.body.reason), updatedBy: req.user.sub, updatedAt: new Date(),
    } },
    { new: true, upsert: true, runValidators: true },
  );
  res.json({ ok: true, pricing: override });
});

router.get('/users/:id/pricing', async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Invalid user ID' });
  res.json(await BotUserPrice.find({ userId: req.params.id }).populate('packageId').lean());
});

export default router;
