import { JwtPayload } from '@/auth/constants/auth.data';
import { registerUserDto, SafeUser } from '@/auth/dto/auth.dto';
import { RedisService } from '@/redis/redis.service';
import { CursorBasedPagiResponse, PaginationResponse } from '@/shared/dto/pagination.dto';
import { deleteWeboskcetTopic } from '@/shared/utils/websocket.ultil';
import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { Repository } from 'typeorm';
import { UserRoleEnum, UserRoleMap } from './constants/user.data';
import { CreateUserDto } from './dto/user.dto';
import { User } from './entities/user.entity';

@Injectable()
export class UserService implements OnModuleInit {
  private superAdminId: string | null = null;
  private sadminTokenResetPasswordTtl: number = 0;
  private frontEndUrl: string = '';
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit() {
    this.frontEndUrl = this.configService.getOrThrow<string>('FRONTEND_URL');
    this.sadminTokenResetPasswordTtl = +this.configService.get<number>('SADMIN_TOKEN_RESET_PASSWORD_TTL', 900);
  }

  async getSuperAdminId(): Promise<string> {
    if (this.superAdminId) {
      return this.superAdminId;
    }
    const admin = await this.userRepository
      .createQueryBuilder('u')
      .select('u.id', 'id')
      .where('u.role = :role', { role: UserRoleEnum.SUPER_ADMIN })
      .getRawOne<{ id: string }>();

    if (!admin) {
      throw new NotFoundException('Super Admin not found');
    }
    this.superAdminId = admin.id;
    return this.superAdminId;
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.userRepository.findOne({ where: { email } });
  }

  async createUser(payload: CreateUserDto | registerUserDto, currentUser: JwtPayload | null): Promise<SafeUser> {
    if (!payload.role) payload.role = UserRoleEnum.USER;
    if (currentUser && UserRoleMap[currentUser.role] >= UserRoleMap[payload.role]) {
      throw new ForbiddenException(
        `The '${currentUser.role}' role account does not have sufficient authority to create an account with the '${payload.role}' role.`,
      );
    }
    const { email, name, password, role } = payload;
    const parentId = currentUser ? currentUser.id : null;
    const usedEmailUser = await this.userRepository.exists({ where: { email } });
    if (usedEmailUser) {
      throw new HttpException('this email has been use, please use other email', HttpStatus.FORBIDDEN);
    }
    const salt = bcrypt.genSaltSync(10);
    const hashedPassword = await bcrypt.hash(password, salt);
    const newAdmin = this.userRepository.create({
      parentId: parentId,
      email: email,
      name: name,
      passwordHash: hashedPassword,
      role: role,
    });
    const newUser = await this.userRepository.save(newAdmin);
    return {
      id: newUser.id,
      email: newUser.email,
      name: newUser.name,
      parentId: newUser.parentId,
      role: newUser.role,
      status: newUser.status,
    };
  }

  async findById(id: string): Promise<SafeUser | null> {
    return this.userRepository
      .createQueryBuilder('u')
      .select(['u.id', 'u.email', 'u.name', 'u.role', 'u.status', 'u.parentId'])
      .where('id = :id', { id })
      .getOne();
  }

  async rename(id: string, newName: string, currentRole: UserRoleEnum): Promise<SafeUser> {
    const user = await this.findById(id);
    if (!user) {
      throw new HttpException('user id is now available', HttpStatus.NOT_FOUND);
    }
    if (UserRoleMap[currentRole] > UserRoleMap[user.role]) {
      throw new ForbiddenException(
        `The '${currentRole}' role account does not have sufficient authority to rename the account with the '${user.role}' role.`,
      );
    }
    const res = await this.userRepository.update(id, { name: newName });
    if (res.affected === 0) {
      throw new HttpException('update user name failed', HttpStatus.BAD_REQUEST);
    }
    user.name = newName;
    return user;
  }

  async getUserInfo(id: string, currentUser?: JwtPayload): Promise<SafeUser> {
    function thr() {
      throw new ForbiddenException('You do not have the authority to perform this action for this userId.');
    }
    if (currentUser && currentUser.id !== id && currentUser.role !== UserRoleEnum.SUPER_ADMIN) {
      if (currentUser.role === UserRoleEnum.USER) thr();
      const user = await this.validateAndGetUser(id);
      if (user.parentId !== currentUser.id) thr();
      return user;
    }
    return await this.validateAndGetUser(id);
  }

  private async getUserOffsetBased(
    currentUser: JwtPayload,
    page: number,
    limit: number,
  ): Promise<{ data: SafeUser[]; pagination: PaginationResponse }> {
    const total =
      currentUser.role === UserRoleEnum.SUPER_ADMIN
        ? await this.userRepository.count()
        : await this.userRepository
            .createQueryBuilder('adm')
            .where('adm.id = :currentUserId', { currentUserId: currentUser.id })
            .orWhere('adm.parent_id = :currentUserId', {
              currentUserId: currentUser.id,
            })
            .getCount();
    if (!total) {
      return {
        data: [],
        pagination: {
          page: page,
          limit: limit,
          totalPage: 0,
          totalItem: 0,
          canNext: false,
          canPrev: false,
        },
      };
    }
    const totalPage = Math.ceil(total / limit);
    const offset = (page - 1) * limit;
    if (offset >= total) {
      throw new HttpException(`Page ${page} is out of range. Total pages: ${totalPage}`, HttpStatus.BAD_REQUEST);
    }
    const users =
      currentUser.role === UserRoleEnum.SUPER_ADMIN
        ? await this.userRepository
            .createQueryBuilder('adm')
            .select(['adm.id', 'adm.email', 'adm.name', 'adm.role', 'adm.status', 'adm.parentId'])
            .take(limit)
            .skip(offset)
            .orderBy('adm.id', 'ASC')
            .getMany()
        : await this.userRepository
            .createQueryBuilder('adm')
            .select(['adm.id', 'adm.email', 'adm.name', 'adm.role', 'adm.status', 'adm.parentId'])
            .where('adm.id = :currentUserId', { currentUserId: currentUser.id })
            .orWhere('adm.parent_id = :currentUserId', {
              currentUserId: currentUser.id,
            })
            .take(limit)
            .skip(offset)
            .orderBy('adm.id', 'ASC')
            .getMany();
    return {
      data: users,
      pagination: {
        page: page,
        limit: limit,
        totalPage: totalPage,
        totalItem: total,
        canNext: page < totalPage,
        canPrev: page > 1,
      },
    };
  }

  private async getUserCursorBased(
    currentUser: JwtPayload,
    lastId: string,
    limit: number,
  ): Promise<{ data: SafeUser[]; pagination: CursorBasedPagiResponse }> {
    const users =
      currentUser.role === UserRoleEnum.SUPER_ADMIN
        ? await this.userRepository
            .createQueryBuilder('adm')
            .select(['adm.id', 'adm.email', 'adm.name', 'adm.role', 'adm.status', 'adm.parentId'])
            .where('adm.id > :lastId', { lastId })
            .take(limit + 1)
            .orderBy('adm.id', 'ASC')
            .getMany()
        : await this.userRepository
            .createQueryBuilder('adm')
            .select(['adm.id', 'adm.email', 'adm.name', 'adm.role', 'adm.status', 'adm.parentId'])
            .where('(adm.id > :lastId) AND (adm.parent_id = :currentUserId OR adm.id = :currentUserId)', {
              lastId,
              currentUserId: currentUser.id,
            })
            .take(limit + 1)
            .orderBy('adm.id', 'ASC')
            .getMany();
    if (users.length === limit + 1) {
      return {
        data: users.slice(0, users.length - 1),
        pagination: {
          limit: limit,
          lastId,
          hasNextPage: true,
        },
      };
    }
    return {
      data: users,
      pagination: {
        limit: limit,
        lastId,
        hasNextPage: false,
      },
    };
  }

  async getUsers(
    currentUser: JwtPayload,
    page: number | undefined,
    lastId: string | undefined,
    limit: number,
  ): Promise<{ data: SafeUser[]; pagination: PaginationResponse | CursorBasedPagiResponse }> {
    if (page !== undefined || lastId === undefined) {
      return await this.getUserOffsetBased(currentUser, page || 1, limit);
    }
    return await this.getUserCursorBased(currentUser, lastId || '0', limit);
  }

  async deleteUser(id: string, currentRole: UserRoleEnum): Promise<boolean> {
    const deletingUser = await this.findById(id);
    if (!deletingUser) {
      throw new HttpException('user id is not available', HttpStatus.NOT_FOUND);
    }
    if (UserRoleMap[currentRole] > UserRoleMap[deletingUser.role]) {
      throw new ForbiddenException('You do not have permission to perform this action.');
    }
    const res = await this.userRepository.softDelete(id);
    if (res.affected === 0) {
      throw new HttpException('delete user failed', HttpStatus.BAD_REQUEST);
    }
    await this.redisService.redisClient.hdel('user-deleted', id);
    await deleteWeboskcetTopic(this.redisService, id);
    return true;
  }

  async changePassword(id: string, oldPassword: string, newPassword: string): Promise<boolean> {
    const user = await this.userRepository
      .createQueryBuilder('u')
      .select(['u.id', 'u.passwordHash'])
      .where('id = :id', { id })
      .getOne();
    if (!user) {
      throw new HttpException('user id is not available', HttpStatus.NOT_FOUND);
    }
    console.log(user);
    if (oldPassword === newPassword) {
      throw new HttpException('old password and new password must be difference', HttpStatus.FORBIDDEN);
    }
    if (!bcrypt.compareSync(oldPassword, user.passwordHash)) {
      throw new HttpException('wrong old password', HttpStatus.FORBIDDEN);
    }
    const salt = bcrypt.genSaltSync(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);
    user.passwordHash = hashedPassword;
    await this.userRepository.save(user);
    return true;
  }

  async saveUpdatedUser(user: User): Promise<User> {
    return await this.userRepository.save(user);
  }

  async generateResetPasswordUrl(id: string): Promise<string> {
    const user = await this.validateAndGetUser(id);
    if (!user) {
      throw new HttpException('email not found!', HttpStatus.NOT_FOUND);
    }
    const redisKey = `token:${user.email}`;
    const token = randomBytes(32).toString('hex');
    await this.redisService.set(redisKey, token, this.sadminTokenResetPasswordTtl);
    return `${this.frontEndUrl}/reset-password?token=${token}&email=${user.email}`;
  }

  async validateAndGetUser(id: string): Promise<SafeUser> {
    const user = await this.findById(id);
    if (!user) {
      throw new HttpException('user id does not exist', HttpStatus.NOT_FOUND);
    }
    return user;
  }

  async isExistUser(id: string): Promise<boolean> {
    return await this.userRepository.exists({
      where: {
        id,
      },
    });
  }

  async validateUserManager(currentUser: JwtPayload, validatingUserId: string): Promise<void> {
    function thr() {
      throw new ForbiddenException('You do not have the authority to perform this action for this userId.');
    }
    if (currentUser.id === validatingUserId || currentUser.role === UserRoleEnum.SUPER_ADMIN) return;
    if (currentUser.role === UserRoleEnum.USER) thr();
    const validatingUser = await this.validateAndGetUser(validatingUserId);
    if (validatingUser.parentId !== currentUser.id) thr();
  }

  async getIdAndManagerIds(id: string): Promise<string[]> {
    const user = await this.validateAndGetUser(id);
    const superAdminId = await this.getSuperAdminId();
    if (user.role === UserRoleEnum.SUPER_ADMIN) {
      return [superAdminId];
    }
    if (!user.parentId || user.parentId === superAdminId) {
      return [superAdminId, user.id];
    }
    return [superAdminId, user.parentId, user.id];
  }

  async isDeleted(id: string): Promise<boolean> {
    const hkey = 'user-deleted';
    const ttl = 3 * 60 * 60;
    const isDeleted = await this.redisService.hgetex(hkey, id, ttl);
    if (isDeleted === null) {
      const user = await this.userRepository
        .createQueryBuilder('u')
        .select('u.deleted_at', 'deletedAt')
        .where('u.id = :id', { id })
        .withDeleted()
        .getRawOne<{ deletedAt: string }>();
      if (!user) {
        throw new NotFoundException('user not found');
      }
      await this.redisService.hsetex(hkey, id, user.deletedAt ? 1 : 0, ttl);
      if (user.deletedAt) {
        return true;
      }
      return false;
    }
    return isDeleted == 1;
  }
}
