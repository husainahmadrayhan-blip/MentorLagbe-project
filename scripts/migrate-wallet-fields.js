import 'dotenv/config';
import { MongoClient } from 'mongodb';

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error('MONGODB_URI is required');

const apply = process.argv.includes('--apply');
const confirmRemote = process.argv.includes('--confirm-remote');
const client = new MongoClient(uri);

function isLocalMongoUri(value) {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return ['localhost', '127.0.0.1', '::1'].includes(host);
  } catch {
    return false;
  }
}

try {
  await client.connect();
  const db = client.db(process.env.MONGODB_DATABASE_OVERRIDE || undefined);
  const users = db.collection('users');
  const filter = {
    recordType: 'user',
    $or: [
      { walletBalancePaisa: { $exists: false } },
      { walletBalancePaisa: null },
      { walletCurrency: { $exists: false } },
      { walletCurrency: null },
    ],
  };

  const matchedCount = await users.countDocuments(filter);
  console.log('Platform user documents needing wallet defaults:', matchedCount);
  console.log('Planned change: set only missing wallet fields to 0 paisa / BDT; preserve existing non-zero balances.');
  console.log('No new collection will be created.');

  if (!apply) {
    console.log('DRY RUN ONLY. Review the count, then explicitly pass --apply to write.');
  } else if (!isLocalMongoUri(uri) && !confirmRemote) {
    throw new Error('Remote MongoDB write blocked. Add --confirm-remote only after verifying the target database.');
  } else if (matchedCount === 0) {
    console.log('No migration required.');
  } else {
    const result = await users.updateMany(filter, [
      {
        $set: {
          walletBalancePaisa: { $ifNull: ['$walletBalancePaisa', 0] },
          walletCurrency: { $ifNull: ['$walletCurrency', 'BDT'] },
          walletUpdatedAt: { $ifNull: ['$walletUpdatedAt', null] },
        },
      },
    ]);
    console.log(JSON.stringify({
      matchedCount: result.matchedCount,
      modifiedCount: result.modifiedCount,
    }));
  }
} finally {
  await client.close();
}
