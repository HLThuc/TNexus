import { JwtPayload } from '@/auth/constants/auth.data';
import { registerUserDto, SafeUser } from '@/auth/dto/auth.dto';
import { EventStatusEnum, EventTypeEnum } from '@/events/constants/event.data';
import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { CursorBasedPagiResponse, PaginationResponse } from '@/shared/dto/pagination.dto';
import { EventUtil } from '@/shared/utils/event.util';
import { deleteWeboskcetTopic } from '@/shared/utils/websocket.ultil';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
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
    private readonly eventEmitter: EventEmitter2,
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
      throw new NotFoundException(ExceptionMessages.SUPER_ADMIN_NOT_FOUND);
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
      throw new ForbiddenException(ExceptionMessages.EMAIL_ALREADY_USED);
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
    if (currentUser) {
      EventUtil.pushEvent(
        this.eventEmitter,
        {
          type: EventTypeEnum.USER_CREATED,
          detail: { email: newUser.email, name: newUser.name, createdBy: currentUser.id },
          message: 'new user has beed created',
          status: EventStatusEnum.ACTIVE,
        },
        newUser.id,
      );
    }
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
      .select(['u.id', 'u.email', 'u.name', 'u.role', 'u.status', 'u.parentId', 'u.createdAt'])
      .where('id = :id', { id })
      .getOne();
  }

  async rename(id: string, newName: string, currentRole: UserRoleEnum): Promise<SafeUser> {
    const user = await this.findById(id);
    if (!user) {
      throw new NotFoundException(ExceptionMessages.USER_ID_AVAILABLE);
    }
    if (UserRoleMap[currentRole] > UserRoleMap[user.role]) {
      throw new ForbiddenException(
        `The '${currentRole}' role account does not have sufficient authority to rename the account with the '${user.role}' role.`,
      );
    }
    const res = await this.userRepository.update(id, { name: newName });
    if (res.affected === 0) {
      throw new BadRequestException(ExceptionMessages.UPDATE_USER_NAME_FAILED);
    }
    user.name = newName;
    return user;
  }

  async getUserInfo(id: string, currentUser?: JwtPayload): Promise<SafeUser> {
    function thr() {
      throw new ForbiddenException(ExceptionMessages.NO_AUTHORITY_FOR_USER);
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
    keyword?: string,
    role?: UserRoleEnum,
  ): Promise<{ data: SafeUser[]; pagination: PaginationResponse }> {
    const query = this.userRepository
      .createQueryBuilder('u')
      .select(['u.id', 'u.email', 'u.name', 'u.role', 'u.status', 'u.parentId', 'u.createdAt']);
    // if admin or user, add query parentId
    if (currentUser.role !== UserRoleEnum.SUPER_ADMIN) {
      query.where('u.id = :currentUserId', { currentUserId: currentUser.id }).orWhere('u.parent_id = :currentUserId', {
        currentUserId: currentUser.id,
      });
    }
    if (role) {
      query.andWhere('u.role = :role', { role });
    }
    // search keyword email, name
    if (keyword) {
      query.andWhere('(u.email ILIKE :keyword OR u.name ILIKE :keyword)', {
        keyword: `%${keyword}%`,
      });
    }
    const total = await query.getCount();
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
      throw new BadRequestException(
        ExceptionMessages.PAGE_OUT_OF_RANGE.replace('{page}', String(page)).replace('{totalPage}', String(totalPage)),
      );
    }
    const users = await query.take(limit).skip(offset).orderBy('u.id', 'ASC').getMany();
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
    keyword?: string,
    role?: UserRoleEnum,
  ): Promise<{ data: SafeUser[]; pagination: CursorBasedPagiResponse }> {
    const query = this.userRepository
      .createQueryBuilder('u')
      .select(['u.id', 'u.email', 'u.name', 'u.role', 'u.status', 'u.parentId', 'u.createdAt'])
      .where('u.id > :lastId', { lastId });
    if (currentUser.role !== UserRoleEnum.SUPER_ADMIN) {
      query.andWhere('u.parent_id = :currentUserId OR u.id = :currentUserId', { currentUserId: currentUser.id });
    }
    if (role) {
      query.andWhere('u.role = :role', { role });
    }
    // search keyword email, name
    if (keyword) {
      query.andWhere('(u.email ILIKE :keyword OR u.name ILIKE :keyword)', {
        keyword: `%${keyword}%`,
      });
    }
    const users = await query
      .take(limit + 1)
      .orderBy('u.id', 'ASC')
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
    keyword?: string,
    role?: UserRoleEnum,
  ): Promise<{ data: SafeUser[]; pagination: PaginationResponse | CursorBasedPagiResponse }> {
    if (page !== undefined || lastId === undefined) {
      return await this.getUserOffsetBased(currentUser, page || 1, limit, keyword, role);
    }
    return await this.getUserCursorBased(currentUser, lastId || '0', limit, keyword, role);
  }

  async deleteUser(id: string, currentUser: JwtPayload): Promise<boolean> {
    const deletingUser = await this.findById(id);
    if (!deletingUser) {
      throw new NotFoundException(ExceptionMessages.USER_ID_NOT_AVAILABLE);
    }
    if (UserRoleMap[currentUser.role] > UserRoleMap[deletingUser.role]) {
      throw new ForbiddenException(ExceptionMessages.NO_PERMISSION);
    }
    const res = await this.userRepository.softDelete(id);
    if (res.affected === 0) {
      throw new BadRequestException(ExceptionMessages.DELETE_USER_FAILED);
    }
    await this.redisService.redisClient.hdel('user-deleted', id);
    await deleteWeboskcetTopic(this.redisService, id);
    EventUtil.pushEvent(
      this.eventEmitter,
      {
        type: EventTypeEnum.USER_DELETED,
        detail: { email: deletingUser.email, name: deletingUser.name, deletedBy: currentUser.id },
        message: 'new user has beed deleted',
        status: EventStatusEnum.ACTIVE,
      },
      deletingUser.id,
    );
    return true;
  }

  async changePassword(id: string, oldPassword: string, newPassword: string): Promise<boolean> {
    const user = await this.userRepository
      .createQueryBuilder('u')
      .select(['u.id', 'u.passwordHash'])
      .where('id = :id', { id })
      .getOne();
    if (!user) {
      throw new NotFoundException(ExceptionMessages.USER_ID_NOT_AVAILABLE);
    }
    if (oldPassword === newPassword) {
      throw new ForbiddenException(ExceptionMessages.PASSWORD_MUST_DIFFER);
    }
    if (!bcrypt.compareSync(oldPassword, user.passwordHash)) {
      throw new ForbiddenException(ExceptionMessages.WRONG_OLD_PASSWORD);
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
      throw new NotFoundException(ExceptionMessages.EMAIL_NOT_FOUND);
    }
    const redisKey = `token:${user.email}`;
    const token = randomBytes(32).toString('hex');
    await this.redisService.set(redisKey, token, this.sadminTokenResetPasswordTtl);
    return `${this.frontEndUrl}/reset-password?token=${token}&email=${user.email}`;
  }

  async validateAndGetUser(id: string, includeDeleted: boolean = false): Promise<SafeUser> {
    const query = this.userRepository
      .createQueryBuilder('u')
      .select(['u.id', 'u.email', 'u.name', 'u.role', 'u.status', 'u.parentId', 'u.createdAt'])
      .where('id = :id', { id });
    if (includeDeleted) query.withDeleted();
    const user = await query.getOne();
    if (!user) {
      throw new NotFoundException(ExceptionMessages.USER_ID_NOT_EXIST);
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
      throw new ForbiddenException(ExceptionMessages.NO_AUTHORITY_FOR_USER);
    }
    if (currentUser.id === validatingUserId || currentUser.role === UserRoleEnum.SUPER_ADMIN) return;
    if (currentUser.role === UserRoleEnum.USER) thr();
    const validatingUser = await this.validateAndGetUser(validatingUserId);
    if (validatingUser.parentId !== currentUser.id) thr();
  }

  async getIdAndManagerIds(id: string, includeDeleted: boolean = false): Promise<string[]> {
    const user = await this.validateAndGetUser(id, includeDeleted);
    const superAdminId = await this.getSuperAdminId();
    if (user.role === UserRoleEnum.SUPER_ADMIN) {
      return [superAdminId];
    }
    if (!user.parentId || user.parentId === superAdminId) {
      return [superAdminId, user.id];
    }
    return [superAdminId, user.parentId, user.id];
  }

  async getDirectChildIds(id: string): Promise<string[]> {
    const users = await this.userRepository
      .createQueryBuilder('u')
      .select('u.id')
      .where('u.parentId = :id', { id })
      .getMany();
    return users.map((u) => u.id);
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
        throw new NotFoundException(ExceptionMessages.USER_NOT_FOUND);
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
