import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectRepository } from "@nestjs/typeorm";
import { User } from "@/users/entities/user.entity";
import { Repository } from "typeorm";
import * as bcrypt from 'bcrypt';
import { UserRoleEnum, UserStatusEnum } from "@/users/user.data";

@Injectable()
export class SeedService implements OnModuleInit {
    private logger = new Logger(SeedService.name);
    constructor(
        private configService: ConfigService,
        @InjectRepository(User) private userRepository: Repository<User>
    ) {}

    async onModuleInit() {
        const email = this.configService.get<string>('SUPERADMIN_EMAIL');
        const password = this.configService.get<string>('SUPERADMIN_PASSWORD');
        if ( !email || !password ) return;
        try {
            const existingAdmin = await this.userRepository.findOne({
                where: { email: email }
            });
            if ( !existingAdmin ) {
                const salt = await bcrypt.genSalt(10);
                const passwordHash = await bcrypt.hash(password, salt);
                const adminObj = this.userRepository.create({
                    email: email,
                    name: 'Super Admin',
                    passwordHash: passwordHash,
                    role: UserRoleEnum.SUPPER_ADMIN,
                    status: UserStatusEnum.FORCE_CHANGE,
                });
                this.userRepository.save(adminObj);
            }
        } catch (error) {
            this.logger.error("cannot run seeder" + error);
        }
    }
}
