import 'dotenv/config';
import mongoose from 'mongoose';
import app from './app.js';

const port = Number(process.env.PORT || 5000);

if (!process.env.VERCEL) {
  mongoose.connect(process.env.MONGODB_URI)
    .then(() => app.listen(port, () => {
      console.log('MentorLagbe API running on ' + port);
    }))
    .catch((error) => {
      console.error('MongoDB connection failed:', error.message);
      process.exit(1);
    });
}

export default app;
