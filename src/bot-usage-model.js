import mongoose from 'mongoose';

const { Schema, model, models } = mongoose;

const usageCounterSchema = new Schema({
  userId: { type: String, required: true },
  subscriptionId: { type: Schema.Types.ObjectId, required: true },
  serviceId: { type: Schema.Types.ObjectId, required: true },
  used: { type: Number, default: 0, min: 0 },
  reserved: { type: Number, default: 0, min: 0 },
  updatedAt: { type: Date, default: Date.now },
});
usageCounterSchema.index({ userId: 1, subscriptionId: 1, serviceId: 1 }, { unique: true });

const usageReservationSchema = new Schema({
  idempotencyKey: { type: String, required: true, unique: true },
  userId: { type: String, required: true, index: true },
  subscriptionId: { type: Schema.Types.ObjectId, required: true },
  serviceId: { type: Schema.Types.ObjectId, required: true },
  units: { type: Number, required: true, min: 1 },
  status: { type: String, enum: ['reserved', 'committed', 'released'], default: 'reserved', index: true },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

export const BotUsageCounter = models.BotUsageCounter || model('BotUsageCounter', usageCounterSchema);
export const BotUsageReservation = models.BotUsageReservation || model('BotUsageReservation', usageReservationSchema);
