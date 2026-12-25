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

  // Wallet amounts are stored as integer paisa (1 BDT = 100 paisa).
  // This avoids floating-point rounding errors in billing calculations.
  walletBalancePaisa: {
    type: Number,
    default: 0,
    min: 0,
    validate: {
      validator: Number.isSafeInteger,
      message: 'Wallet balance must be a safe integer number of paisa',
    },
  },
  walletCurrency: { type: String, enum: ['BDT'], default: 'BDT' },
  walletUpdatedAt: { type: Date, default: null },

  bookmarks: { type: [String], default: [] },
  createdAt: { type: Date, default: Date.now },
});

// Wallet ledger entries share the existing payments collection to preserve
// MentorLagbe's four-collection database constraint. They are distinguished
// from Stripe payment records by recordType and must be append-only.
const walletLedgerSchema = new Schema(
  {
    // The existing payments collection has a unique stripeSessionId index.
    // Give ledger rows a namespaced unique value so they coexist safely.
    stripeSessionId: {
      type: String,
      default: () => 'wallet-ledger:' + new mongoose.Types.ObjectId().toString(),
      immutable: true,
    },
    recordType: {
      type: String,
      enum: ['wallet_ledger'],
      default: 'wallet_ledger',
      immutable: true,
    },
    userId: { type: Schema.Types.ObjectId, required: true, immutable: true, index: true },
    entryType: {
      type: String,
      enum: ['credit', 'debit'],
      required: true,
      immutable: true,
    },
    amountPaisa: {
      type: Number,
      required: true,
      min: 1,
      immutable: true,
      validate: {
        validator: Number.isSafeInteger,
        message: 'Ledger amount must be a safe integer number of paisa',
      },
    },
    currency: { type: String, enum: ['BDT'], default: 'BDT', immutable: true },
    reason: {
      type: String,
      enum: ['topup', 'service_charge', 'refund', 'adjustment'],
      required: true,
      immutable: true,
    },
    serviceCode: { type: String, immutable: true },
    jobId: { type: String, immutable: true },
    referenceId: { type: String, immutable: true },
    idempotencyKey: { type: String, required: true, immutable: true },
    balanceBeforePaisa: {
      type: Number,
      required: true,
      min: 0,
      immutable: true,
      validate: Number.isSafeInteger,
    },
    balanceAfterPaisa: {
      type: Number,
      required: true,
      min: 0,
      immutable: true,
      validate: Number.isSafeInteger,
    },
    description: { type: String, maxlength: 500, immutable: true },
    metadata: { type: Schema.Types.Mixed, immutable: true },
    createdAt: { type: Date, default: Date.now, immutable: true },
  },
  {
    collection: 'payments',
    versionKey: false,
    timestamps: false,
  },
);

walletLedgerSchema.index(
  { idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      recordType: 'wallet_ledger',
      idempotencyKey: { $type: 'string' },
    },
    name: 'wallet_ledger_idempotency_unique',
  },
);
walletLedgerSchema.index(
  { userId: 1, createdAt: -1 },
  { name: 'wallet_ledger_user_history' },
);
walletLedgerSchema.index(
  { userId: 1, referenceId: 1 },
  {
    partialFilterExpression: { recordType: 'wallet_ledger', referenceId: { $type: 'string' } },
    name: 'wallet_ledger_reference_lookup',
  },
);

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
  recordType: {
    type: String,
    enum: ['stripe_payment', 'manual_payment'],
    default: 'stripe_payment',
  },
  userEmail: String,
  userName: String,
  userRole: String,
  planName: String,
  amount: Number,
  currency: String,
  transactionId: String,
  stripeSessionId: { type: String, unique: true },
  paymentStatus: String,
  paidAt: Date,
});

export const User = models.User || model('User', userSchema);
export const Tuition = models.Tuition || model('Tuition', tuitionSchema);
export const Application = models.Application || model('Application', applicationSchema);
export const Payment = models.Payment || model('Payment', paymentSchema);
export const WalletLedger =
  models.WalletLedger || model('WalletLedger', walletLedgerSchema, 'payments');
