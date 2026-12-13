import { UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';
import { User } from '@/users/entities/user.entity';
import * as bcrypt from 'bcrypt';
import 'reflect-metadata';
import { AppDataSource } from '../data-source';

async function main() {
  const email = process.env.SUPERADMIN_EMAIL;
  const password = process.env.SUPERADMIN_PASSWORD;

  if (!email || !password) {
    throw new Error('SUPERADMIN_EMAIL / SUPERADMIN_PASSWORD missing in container env');
  }

  await AppDataSource.initialize();

  try {
    const repo = AppDataSource.getRepository(User);
    const existing = await repo.findOne({ where: { email } });
    if (existing) {
      console.log(`[seed] superadmin already exists: ${email}`);
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    await repo.save(
      repo.create({
        email,
        name: 'Super Admin',
        passwordHash,
        role: UserRoleEnum.SUPER_ADMIN,
        status: UserStatusEnum.FORCE_CHANGE,
      }),
    );

    console.log(`[seed] superadmin created: ${email}`);
  } finally {
    await AppDataSource.destroy();
  }
}

main().catch((err) => {
  console.error('[seed] failed:', err);
  process.exit(1);
});
