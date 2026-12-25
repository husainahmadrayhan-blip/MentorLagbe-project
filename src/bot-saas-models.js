import mongoose from 'mongoose';

const { Schema, model, models } = mongoose;

const serviceLimitSchema = new Schema({
  serviceId: { type: Schema.Types.ObjectId, required: true },
  limit: { type: Number, required: true, min: 0 },
}, { _id: false });

const botUserAccessSchema = new Schema({
  userId: { type: String, required: true, unique: true, index: true },
  status: { type: String, enum: ['pending', 'approved', 'rejected', 'disabled'], default: 'pending', index: true },
  reviewedBy: String,
  reviewedAt: Date,
  note: { type: String, maxlength: 500 },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

const botServiceSchema = new Schema({
  key: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  active: { type: Boolean, default: true, index: true },
  defaultPrice: { type: Number, min: 0, default: 0 },
  defaultLimit: { type: Number, min: 0, default: 0 },
  unit: { type: String, default: 'uses' },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

const botPackageSchema = new Schema({
  name: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  price: { type: Number, required: true, min: 0 },
  currency: { type: String, default: 'BDT' },
  durationDays: { type: Number, required: true, min: 1 },
  serviceLimits: { type: [serviceLimitSchema], default: [] },
  active: { type: Boolean, default: true, index: true },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

const botUserPriceSchema = new Schema({
  userId: { type: String, required: true, index: true },
  packageId: { type: Schema.Types.ObjectId, ref: 'BotPackage', required: true, index: true },
  price: { type: Number, min: 0 },
  discountType: { type: String, enum: ['none', 'fixed', 'percent'], default: 'none' },
  discountValue: { type: Number, min: 0, default: 0 },
  startsAt: Date,
  expiresAt: Date,
  reason: { type: String, maxlength: 500, default: '' },
  updatedBy: String,
  updatedAt: { type: Date, default: Date.now },
});
botUserPriceSchema.index({ userId: 1, packageId: 1 }, { unique: true });

export const BotUserAccess = models.BotUserAccess || model('BotUserAccess', botUserAccessSchema);
export const BotService = models.BotService || model('BotService', botServiceSchema);
export const BotPackage = models.BotPackage || model('BotPackage', botPackageSchema);
export const BotUserPrice = models.BotUserPrice || model('BotUserPrice', botUserPriceSchema);
