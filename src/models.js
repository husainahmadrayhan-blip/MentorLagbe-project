import mongoose from 'mongoose';

const { Schema, model, models } = mongoose;

const reviewSchema = new Schema(
  {
    studentEmail: String,
    studentName: String,
    rating: { type: Number, min: 1, max: 5 },
    comment: String,
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const userSchema = new Schema({
  // BetterAuth support records share this physical collection.
  // Only documents tagged as "user" are platform users.
  recordType: { type: String, default: 'user', index: true },
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, index: true },
  // BetterAuth stores credential passwords in an auth-account document.
  // Keep this optional for legacy API-created accounts.
  password: { type: String, select: false },
  image: String,
  role: { type: String, enum: ['student', 'tutor', 'admin'], default: 'student' },
  phone: String,
  bio: String,
  plan: { type: String, enum: ['free', 'pro'], default: 'free' },
  stripeCustomerId: String,
  stripeSubscriptionId: String,
  stripeSubscriptionStatus: String,
  stripeSubscriptionStatusUpdatedAt: Date,
  bookmarks: { type: [String], default: [] },
  createdAt: { type: Date, default: Date.now },
});

const tuitionSchema = new Schema({
  title: String,
  subject: String,
  classLevel: String,
  mode: { type: String, enum: ['Online', 'Offline'] },
  location: String,
  monthlyFee: Number,
  daysPerWeek: Number,
  bannerImage: String,
  description: String,
  tutorName: String,
  tutorEmail: { type: String, index: true },
  approvalStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  isActive: { type: Boolean, default: true },
  reviews: { type: [reviewSchema], default: [] },
  createdAt: { type: Date, default: Date.now },
});

const applicationSchema = new Schema({
  tuitionId: Schema.Types.ObjectId,
  tuitionTitle: String,
  subject: String,
  monthlyFee: Number,
  tutorEmail: String,
  studentName: String,
  studentEmail: String,
  studentPhone: String,
  preferredSchedule: String,
  studentNote: String,
  status: { type: String, enum: ['pending', 'accepted', 'rejected'], default: 'pending' },
  appliedAt: { type: Date, default: Date.now },
});
applicationSchema.index({ tuitionId: 1, studentEmail: 1 }, { unique: true });

const paymentSchema = new Schema({
  userEmail: String,
  userName: String,
  userRole: String,
  planName: String,
  amount: Number,
  currency: String,
  transactionId: String,
  stripeSessionId: { type: String, unique: true },
  stripeInvoiceId: { type: String, unique: true, sparse: true },
  stripeCustomerId: String,
  stripeSubscriptionId: String,
  paymentStatus: String,
  paidAt: Date,
});

export const User = models.User || model('User', userSchema);
export const Tuition = models.Tuition || model('Tuition', tuitionSchema);
export const Application = models.Application || model('Application', applicationSchema);
export const Payment = models.Payment || model('Payment', paymentSchema);
