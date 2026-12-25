import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { User, Payment, WalletLedger } from '../src/models.js';

const user = new User({
  name: 'Wallet Schema Test',
  email: 'wallet-schema-test@example.invalid',
});

assert.equal(user.walletBalancePaisa, 0, 'new users start with zero paisa');
assert.equal(user.walletCurrency, 'BDT', 'wallet currency defaults to BDT');
assert.equal(WalletLedger.collection.name, 'payments', 'ledger must reuse payments collection');
assert.equal(Payment.collection.name, WalletLedger.collection.name, 'ledger and payments share storage');

const validDebit = new WalletLedger({
  userId: new mongoose.Types.ObjectId(),
  entryType: 'debit',
  amountPaisa: 1250,
  reason: 'service_charge',
  idempotencyKey: 'test:pdf_render:job-1',
  balanceBeforePaisa: 5000,
  balanceAfterPaisa: 3750,
  serviceCode: 'pdf_render',
  jobId: 'job-1',
});
await validDebit.validate();
assert.ok(
  validDebit.stripeSessionId.startsWith('wallet-ledger:'),
  'ledger records receive a unique value for the existing Stripe unique index',
);

const fractionalAmount = new WalletLedger({
  userId: new mongoose.Types.ObjectId(),
  entryType: 'debit',
  amountPaisa: 12.5,
  reason: 'service_charge',
  idempotencyKey: 'test:fractional',
  balanceBeforePaisa: 100,
  balanceAfterPaisa: 87.5,
});
await assert.rejects(() => fractionalAmount.validate(), 'fractional paisa must be rejected');

const missingIdempotencyKey = new WalletLedger({
  userId: new mongoose.Types.ObjectId(),
  entryType: 'credit',
  amountPaisa: 100,
  reason: 'topup',
  balanceBeforePaisa: 0,
  balanceAfterPaisa: 100,
});
await assert.rejects(() => missingIdempotencyKey.validate(), 'ledger idempotency key is required');

const idempotencyIndex = WalletLedger.schema.indexes().find(
  ([, options]) => options.name === 'wallet_ledger_idempotency_unique',
);
assert.ok(idempotencyIndex, 'unique idempotency index exists');
assert.equal(idempotencyIndex[1].unique, true);
assert.equal(WalletLedger.schema.path('entryType').options.immutable, true);
assert.equal(WalletLedger.schema.path('amountPaisa').options.immutable, true);

console.log('PASS: Wallet user defaults');
console.log('PASS: integer-paisa validation');
console.log('PASS: append-only ledger fields');
console.log('PASS: unique idempotency index');
console.log('PASS: ledger shares existing payments collection');
console.log('PASS: no database connection or data mutation was performed');
