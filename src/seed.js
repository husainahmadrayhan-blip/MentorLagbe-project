import 'dotenv/config';
import mongoose from 'mongoose';
import { Tuition } from './models.js';

if (!process.env.MONGODB_URI) {
  throw new Error('MONGODB_URI is required before seeding.');
}

await mongoose.connect(process.env.MONGODB_URI);

const subjects = [
  'Mathematics', 'Physics', 'Chemistry', 'English', 'Biology', 'ICT',
  'Programming', 'IELTS', 'Accounting', 'Bangla', 'Economics', 'Higher Math',
];
const levels = ['Class 6-8', 'SSC', 'HSC', 'Admission', 'University'];
const names = [
  'Nusrat Jahan', 'Tanvir Hasan', 'Sadia Islam',
  'Rafi Ahmed', 'Mehedi Rahman', 'Ayesha Karim',
];

for (let i = 0; i < 12; i += 1) {
  const title = subjects[i] + ' expert tuition for ' + levels[i % levels.length];

  await Tuition.updateOne(
    { title },
    {
      $set: {
        title,
        subject: subjects[i],
        classLevel: levels[i % levels.length],
        mode: i % 2 ? 'Online' : 'Offline',
        location: i % 2 ? 'Online' : 'Dhanmondi, Dhaka',
        monthlyFee: 2500 + i * 250,
        daysPerWeek: 3 + (i % 3),
        bannerImage: 'https://images.unsplash.com/photo-1509062522246-3755977927d7?w=1200',
        description: 'Personalized lessons, weekly progress tracking, practice materials and focused guidance from an experienced mentor.',
        tutorName: names[i % names.length],
        tutorEmail: 'tutor' + (i % names.length + 1) + '@mentorlagbe.local',
        approvalStatus: 'approved',
        isActive: true,
      },
    },
    { upsert: true },
  );
}

console.log('Seeded 12 approved tuition listings. Create the admin with client npm run seed:admin.');
await mongoose.disconnect();
