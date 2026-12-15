import { Router } from 'express';
import { User } from '../models.js';
import { verifyToken } from '../middleware.js';

const router = Router();
const getPlatformUser = (id) => User.findOne({ _id: id, recordType: 'user' });

router.get('/me', verifyToken, async (q, r) => {
  const user = await getPlatformUser(q.user.sub).select('-password');
  user ? r.json(user) : r.status(404).json({ message: 'User not found' });
});

router.patch('/', verifyToken, async (q, r) => {
  const user = await User.findOneAndUpdate(
    { _id: q.user.sub, recordType: 'user' },
    { name: q.body.name, phone: q.body.phone, bio: q.body.bio, image: q.body.image },
    { new: true },
  ).select('-password');

  user ? r.json(user) : r.status(404).json({ message: 'User not found' });
});

router.post('/upload/image', verifyToken, async (q, r) => {
  try {
    if (!process.env.IMGBB_API_KEY) {
      return r.status(503).json({ message: 'ImgBB key is not configured' });
    }
    const form = new URLSearchParams({
      key: process.env.IMGBB_API_KEY,
      image: q.body.image,
    });
    const response = await fetch('https://api.imgbb.com/1/upload', {
      method: 'POST',
      body: form,
    });
    const data = await response.json();
    if (!data.success) return r.status(400).json({ message: 'Image upload failed' });
    r.json({ url: data.data.url });
  } catch (e) {
    r.status(500).json({ message: e.message });
  }
});

export default router;
