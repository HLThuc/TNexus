import { UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';
import { User } from '@/users/entities/user.entity';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { Repository } from 'typeorm';

@Injectable()
export class SuperAdminSeed implements OnModuleInit {
  private logger = new Logger(SuperAdminSeed.name);
  constructor(
    private readonly configService: ConfigService,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  async onModuleInit() {
    const email = this.configService.get<string>('SUPERADMIN_EMAIL');
    const password = this.configService.get<string>('SUPERADMIN_PASSWORD');
    if (!email || !password) return;
    try {
      const existingAdmin = await this.userRepository.findOne({
        where: { email: email },
      });
      if (!existingAdmin) {
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(password, salt);
        const adminObj = this.userRepository.create({
          email: email,
          name: 'Super Admin',
          passwordHash: passwordHash,
          role: UserRoleEnum.SUPER_ADMIN,
          status: UserStatusEnum.FORCE_CHANGE,
        });
        await this.userRepository.save(adminObj);
      }
    } catch (error) {
      this.logger.error('cannot run seeder' + error);
    }
  }
}
