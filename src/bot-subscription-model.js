import mongoose from 'mongoose';

const { Schema, model, models } = mongoose;

const subscriptionSchema = new Schema({
  userId: { type: String, required: true, index: true },
  packageId: { type: Schema.Types.ObjectId, ref: 'BotPackage', required: true },
  status: { type: String, enum: ['pending', 'active', 'expired', 'cancelled'], default: 'pending', index: true },
  startsAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true, index: true },
  paymentReference: { type: String, trim: true, maxlength: 120, default: '' },
  activatedBy: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});
subscriptionSchema.index({ userId: 1, status: 1, expiresAt: -1 });

const Subscription = models.BotSubscription || model('BotSubscription', subscriptionSchema);
export { Subscription };
