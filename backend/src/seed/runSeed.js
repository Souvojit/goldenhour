import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { connectDatabase, seedAll } from '../services/dataStore.js';

dotenv.config();

async function main() {
  await connectDatabase(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/goldenhour');
  const result = await seedAll({ reset: true });
  console.log(
    `[GoldenHour Seed] Mode=${result.mode} | Hospitals=${result.hospitals.length} | Ambulances=${result.ambulances.length}`
  );
  if (mongoose.connection.readyState === 1) {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('[GoldenHour Seed] Failed:', err);
  process.exit(1);
});
