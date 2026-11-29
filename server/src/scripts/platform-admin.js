// Grants or removes the platform admin role. There is deliberately no API for this.
//   npm run admin:grant -- someone@example.com
//   npm run admin:revoke -- someone@example.com
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { usersService } from '../modules/users/index.js';

const [action, email] = process.argv.slice(2);
const ROLES = { grant: 'admin', revoke: 'user' };

if (!ROLES[action] || !email) {
  console.error('Usage: npm run admin:grant -- <email>   |   npm run admin:revoke -- <email>');
  process.exit(1);
}

await mongoose.connect(env.MONGO_URI);
try {
  const user = await usersService.setPlatformRoleByEmail(email, ROLES[action]);
  if (!user) {
    console.error(`No account with the email ${email}. Register it first.`);
    process.exitCode = 1;
  } else {
    console.log(`${user.email} is now ${user.platformRole === 'admin' ? 'a platform admin' : 'a regular user'}.`);
    console.log('They may need to reload the app (or log in again) to see the change.');
  }
} finally {
  await mongoose.disconnect();
}
