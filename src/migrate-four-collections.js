import 'dotenv/config';
import { MongoClient } from 'mongodb';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error('MONGODB_URI is required');

const apply = process.argv.includes('--apply');
const client = new MongoClient(uri);

try {
  await client.connect();
  const db = client.db(process.env.MONGODB_DATABASE_OVERRIDE || undefined);
  const required = ['users', 'user', 'account', 'session', 'verification', 'tuitions', 'applications', 'payments'];
  const existingNames = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map((item) => item.name),
  );

  const missing = required.filter((name) => !existingNames.has(name));
  if (missing.length) {
    throw new Error('Migration stopped; expected collections missing: ' + missing.join(', '));
  }

  const counts = {};
  for (const name of required) counts[name] = await db.collection(name).countDocuments();

  console.log('Current collection counts:', JSON.stringify(counts));
  console.log('Migration plan: merge BetterAuth user/account records into users; move session/verification to secondary storage; retain tuitions, applications and payments.');

  if (!apply) {
    console.log('Dry run only. Re-run with --apply after reviewing the backup and migration plan.');
    process.exitCode = 0;
  } else {
    if (counts.verification > 0) {
      throw new Error('Pending verification records exist. Resolve them before migration; no collections were dropped.');
    }

    const backupDir = process.env.MENTORLAGBE_BACKUP_DIR ||
      resolve(process.cwd(), '..', '..', 'MentorLagbe-backups');
    await mkdir(backupDir, { recursive: true });
    const backupPath = join(backupDir, 'before-four-collection-migration-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json');

    const backup = {};
    for (const name of required) {
      backup[name] = await db.collection(name).find({}).toArray();
    }
    await writeFile(backupPath, JSON.stringify(backup, null, 2), { flag: 'wx' });
    console.log('Backup created:', backupPath);

    const users = db.collection('users');
    const legacyAuthUsers = await db.collection('user').find({}).toArray();
    const accountRecords = await db.collection('account').find({}).toArray();
    const idMap = new Map();

    for (const authUser of legacyAuthUsers) {
      const existingUser = await users.findOne({
        email: authUser.email,
        recordType: { $nin: ['auth-account', 'auth-kv'] },
      });

      if (existingUser) {
        idMap.set(String(authUser._id), existingUser._id);
        await users.updateOne(
          { _id: existingUser._id },
          {
            $set: {
              recordType: 'user',
              name: existingUser.name || authUser.name,
              role: existingUser.role || authUser.role || 'student',
              plan: existingUser.plan || 'free',
              bookmarks: existingUser.bookmarks || [],
              emailVerified: authUser.emailVerified ?? false,
              updatedAt: authUser.updatedAt || existingUser.updatedAt || new Date(),
            },
            $setOnInsert: {
              createdAt: existingUser.createdAt || authUser.createdAt || new Date(),
            },
          },
        );
      } else {
        const newUser = {
          _id: authUser._id,
          recordType: 'user',
          name: authUser.name,
          email: authUser.email,
          emailVerified: authUser.emailVerified ?? false,
          role: authUser.role || 'student',
          plan: 'free',
          bookmarks: [],
          createdAt: authUser.createdAt || new Date(),
          updatedAt: authUser.updatedAt || new Date(),
        };
        await users.insertOne(newUser);
        idMap.set(String(authUser._id), authUser._id);
      }
    }

    // Tag existing application user records so Mongoose queries can exclude
    // account and secondary-storage documents in the same physical collection.
    await users.updateMany(
      {
        email: { $type: 'string' },
        role: { $in: ['student', 'tutor', 'admin'] },
        recordType: { $exists: false },
      },
      { $set: { recordType: 'user' } },
    );

    for (const account of accountRecords) {
      const mappedUserId = idMap.get(String(account.userId)) || account.userId;
      const accountDocument = {
        ...account,
        userId: mappedUserId,
        // BetterAuth account.accountId is mapped to users.email.
        email: String(mappedUserId),
        recordType: 'auth-account',
      };
      delete accountDocument.accountId;

      await users.replaceOne(
        { _id: account._id },
        accountDocument,
        { upsert: true },
      );
    }

    const finalUsers = await users.countDocuments({ recordType: 'user' });
    const finalAccounts = await users.countDocuments({ recordType: 'auth-account' });
    if (finalUsers < legacyAuthUsers.length || finalAccounts < accountRecords.length) {
      throw new Error('Migration verification failed; legacy collections were retained for recovery.');
    }

    for (const name of ['user', 'account', 'session', 'verification']) {
      if (existingNames.has(name)) await db.dropCollection(name);
    }

    const finalNames = (await db.listCollections({}, { nameOnly: true }).toArray())
      .map((item) => item.name)
      .sort();
    console.log('Final collections:', JSON.stringify(finalNames));
    console.log('Platform users:', finalUsers, '| BetterAuth credential accounts:', finalAccounts);
    console.log('Existing sessions were invalidated; users must sign in again.');

    const expected = ['applications', 'payments', 'tuitions', 'users'];
    if (JSON.stringify(finalNames) !== JSON.stringify(expected)) {
      console.warn('Unexpected collections remain. Review the database before submission.');
      process.exitCode = 2;
    } else {
      console.log('SUCCESS: database now contains exactly the four required collections.');
    }
  }
} finally {
  await client.close();
}
