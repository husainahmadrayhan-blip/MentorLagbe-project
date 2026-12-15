import { Router } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { User } from '../models.js';

const router = Router();
const userFilter = { recordType: 'user' };
const tokenFor = (u) => jwt.sign(
  { sub: u.id, email: u.email, role: u.role },
  process.env.JWT_SECRET,
  { expiresIn: '7d' },
);

router.post('/sign-up', async (q, r) => {
  try {
    const { name, email, password, role } = q.body;
    if (!name || !email || !password || password.length < 8 || !['student', 'tutor'].includes(role)) {
      return r.status(400).json({ message: 'Valid name, email, password (8+ chars) and role are required' });
    }

    if (await User.findOne({ email, ...userFilter })) {
      return r.status(409).json({ message: 'Email already registered' });
    }

    const user = await User.create({
      name,
      email,
      password: await bcrypt.hash(password, 12),
      role,
      plan: 'free',
      recordType: 'user',
    });

    r.status(201).json({ user: { name: user.name, email: user.email, role: user.role } });
  } catch (e) {
    r.status(400).json({ message: e.message });
  }
});

router.post('/sign-in', async (q, r) => {
  try {
    const user = await User.findOne({ email: q.body.email, ...userFilter }).select('+password');
    if (!user?.password || !await bcrypt.compare(q.body.password || '', user.password)) {
      return r.status(401).json({ message: 'Incorrect email or password' });
    }

    r.json({
      token: tokenFor(user),
      user: { name: user.name, email: user.email, role: user.role, plan: user.plan },
    });
  } catch (e) {
    r.status(400).json({ message: e.message });
  }
});

router.post('/exchange', async (q, r) => {
  try {
    if (!process.env.INTERNAL_AUTH_SECRET || q.headers['x-internal-auth'] !== process.env.INTERNAL_AUTH_SECRET) {
      return r.status(401).json({ message: 'Invalid internal auth' });
    }

    const { email, name, role } = q.body;
    if (!email || !['student', 'tutor', 'admin'].includes(role)) {
      return r.status(400).json({ message: 'Invalid account details' });
    }

    let user = await User.findOne({ email, ...userFilter });
    if (!user) {
      const randomPassword = randomBytes(32).toString('hex');
      user = await User.create({
        email,
        name: name || email.split('@')[0],
        role,
        password: await bcrypt.hash(randomPassword, 12),
        plan: 'free',
        recordType: 'user',
      });
    } else if (role !== 'admin' && user.role !== role) {
      return r.status(403).json({ message: 'Account role mismatch' });
    }

    r.json({
      token: tokenFor(user),
      user: { email: user.email, name: user.name, role: user.role, plan: user.plan },
    });
  } catch (e) {
    r.status(500).json({ message: e.message });
  }
});

export default router;
