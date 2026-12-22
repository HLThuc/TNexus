import { JwtPayload } from '@/auth/constants/auth.data';
import { EventStatusEnum, EventTypeEnum } from '@/events/constants/event.data';
import { CacheService } from '@/local-cache/local-cache.service';
import { RedisSubscription } from '@/redis/constants/redis.data';
import { RedisService } from '@/redis/redis.service';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { CursorBasedPagiResponse, PaginationResponse } from '@/shared/dto/pagination.dto';
import { singleFlightLock, SingleFliKeys } from '@/shared/utils/distributed-lock.util';
import { EventUtil } from '@/shared/utils/event.util';
import { LocalCacheKey } from '@/shared/utils/local-cache-key.util';
import { RedisChannel, RedisKey } from '@/shared/utils/redis-key.util';
import { deleteWeboskcetTopic } from '@/shared/utils/websocket.ultil';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { Repository } from 'typeorm';
import { CreateUserData, SafeUser, UserRoleEnum, UserRoleMap } from './constants/user.data';
import { User } from './entities/user.entity';

@Injectable()
export class UserService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(UserService.name);
  private superAdminId: string | null = null;
  private sadminTokenResetPasswordTtl: number = 0;
  private frontEndUrl: string = '';
  private subScriptions: RedisSubscription[] = [];

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly cache: CacheService,
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async onApplicationBootstrap() {
    this.frontEndUrl = this.configService.getOrThrow<string>('FRONTEND_URL');
    if (this.frontEndUrl[this.frontEndUrl.length - 1] !== '/') this.frontEndUrl += '/';
    this.sadminTokenResetPasswordTtl = +this.configService.get<number>('SADMIN_TOKEN_RESET_PASSWORD_TTL', 900);
    this.subScriptions.push(
      await this.redisService.subscribe(RedisChannel.USER_UPDATE_DEL, async (_channel, message) => {
        if (!message) return;
        await this.cache.del(LocalCacheKey.userDeleted(message));
        await this.cache.del(LocalCacheKey.validateAndGetUser(message, false));
        await this.cache.del(LocalCacheKey.validateAndGetUser(message, true));
      }),
    );
  }

  async onApplicationShutdown() {
    for (const sub of this.subScriptions) {
      await sub.unsubscribe();
    }
  }

  /**
   * Retrieves a list of users with pagination based on offset.
   * @param {JwtPayload} currentUser - The current authenticated user context.
   * @param {number} page - Page number for pagination (1-based).
   * @param {number} limit - Number of items per page.
   * @param {string | undefined} keyword - Optional search keyword to filter by email or name.
   * @param {UserRoleEnum | undefined} role - Optional role filter.
   * @returns {Promise<{ data: SafeUser[]; pagination: PaginationResponse }>} Paginated list of users and pagination info.
   */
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
    // If the current user is not a super admin, filter by their ID or parent ID.
    if (currentUser.role !== UserRoleEnum.SUPER_ADMIN) {
      query.where('u.id = :currentUserId', { currentUserId: currentUser.id }).orWhere('u.parent_id = :currentUserId', {
        currentUserId: currentUser.id,
      });
    }
    // Apply role filter if provided.
    if (role) {
      query.andWhere('u.role = :role', { role });
    }
    // Search keyword for email or name matching.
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

  /**
   * Retrieves a list of users with cursor-based pagination.
   * @param {JwtPayload} currentUser - The current authenticated user context.
   * @param {string} lastId - ID of the last item from previous page to start next query.
   * @param {number} limit - Number of items per page.
   * @param {string | undefined} keyword - Optional search keyword to filter by email or name.
   * @param {UserRoleEnum | undefined} role - Optional role filter.
   * @returns {Promise<{ data: SafeUser[]; pagination: CursorBasedPagiResponse }>} Paginated list of users and cursor info.
   */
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

    // Apply filtering based on user role (super admin can see all, others only their own or children)
    if (currentUser.role !== UserRoleEnum.SUPER_ADMIN) {
      query.andWhere('u.parent_id = :currentUserId OR u.id = :currentUserId', { currentUserId: currentUser.id });
    }

    // Apply role filter if provided.
    if (role) {
      query.andWhere('u.role = :role', { role });
    }
    // Search keyword for email or name matching.
    if (keyword) {
      query.andWhere('(u.email ILIKE :keyword OR u.name ILIKE :keyword)', {
        keyword: `%${keyword}%`,
      });
    }

    const users = await query
      .take(limit + 1)
      .orderBy('u.id', 'ASC')
      .getMany();

    // Handle pagination cursor logic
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

  /**
   * Retrieves the ID of the super admin user.
   * @returns {Promise<string>} The ID of the super admin user.
   */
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

  /**
   * Finds a user by email address.
   * @param {string} email - The email to search for.
   * @returns {Promise<User | null>} The found user or null if not found.
   */
  async findByEmail(email: string): Promise<User | null> {
    return this.userRepository.findOne({ where: { email } });
  }

  /**
   * Creates a new user with the provided data.
   * @param {CreateUserData} payload - Data for creating the new user.
   * @param {JwtPayload | null} currentUser - The current authenticated user, if any.
   * @returns {Promise<SafeUser>} The created user's safe representation.
   */
  async createUser(payload: CreateUserData, currentUser: JwtPayload | null): Promise<SafeUser> {
    if (!payload.role) payload.role = UserRoleEnum.USER;
    if (currentUser && UserRoleMap[currentUser.role] >= UserRoleMap[payload.role]) {
      throw new ForbiddenException(ExceptionMessages.NO_PERMISSION);
    }
    const { email, name, password, role } = payload;
    const parentId = currentUser ? currentUser.id : null;
    const usedEmailUser = await this.userRepository.exists({ where: { email } });
    if (usedEmailUser) {
      throw new ForbiddenException(ExceptionMessages.EMAIL_ALREADY_USED);
    }
    const salt = await bcrypt.genSalt(10);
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
      createdAt: newUser.createdAt,
    };
  }

  /**
   * Finds a user by ID.
   * @param {string} id - The ID of the user to find.
   * @returns {Promise<SafeUser | null>} The found user or null if not found.
   */
  async findById(id: string): Promise<SafeUser | null> {
    return await this.userRepository
      .createQueryBuilder('u')
      .select(['u.id', 'u.email', 'u.name', 'u.role', 'u.status', 'u.parentId', 'u.createdAt'])
      .where('id = :id', { id })
      .getOne();
  }

  /**
   * Renames a user.
   * @param {string} id - The ID of the user to rename.
   * @param {string} newName - The new name for the user.
   * @param {UserRoleEnum} currentRole - The role of the current user performing the action.
   * @returns {Promise<SafeUser>} The updated user's safe representation.
   */
  async rename(id: string, newName: string, currentUser: JwtPayload): Promise<SafeUser> {
    const user = await this.validateManagerAndGet(currentUser, id);
    const res = await this.userRepository.update(id, { name: newName });
    if (res.affected === 0) {
      throw new BadRequestException(ExceptionMessages.UPDATE_USER_NAME_FAILED);
    }
    user.name = newName;
    try {
      await this.redisService.publish(RedisChannel.USER_UPDATE_DEL, id);
    } catch (err) {
      this.logger.error(`error while processing the user rename operation: ${err}`);
    }
    return user;
  }

  /**
   * Gets detailed information about a user.
   * @param {string} id - The ID of the user to retrieve info for.
   * @param {JwtPayload | undefined} currentUser - Optional current authenticated user context.
   * @returns {Promise<SafeUser>} The safe representation of the user's information.
   */
  async getUserInfo(id: string, currentUser: JwtPayload): Promise<SafeUser> {
    return await this.validateManagerAndGet(currentUser, id);
  }

  /**
   * Gets a list of users, either using offset-based or cursor-based pagination.
   * @param {JwtPayload} currentUser - The current authenticated user context.
   * @param {number | undefined} page - Page number for offset-based pagination (1-based).
   * @param {string | undefined} lastId - ID to start from for cursor-based pagination.
   * @param {number} limit - Number of items per page.
   * @param {string | undefined} keyword - Optional search keyword to filter by email or name.
   * @param {UserRoleEnum | undefined} role - Optional role filter.
   * @returns {Promise<{ data: SafeUser[]; pagination: PaginationResponse | CursorBasedPagiResponse }>} Paginated list of users and pagination info.
   */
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

  /**
   * Deletes a user by ID.
   * @param {string} id - The ID of the user to delete.
   * @param {JwtPayload} currentUser - The current authenticated user context.
   * @returns {Promise<boolean>} True if deletion was successful.
   */
  async deleteUser(id: string, currentUser: JwtPayload): Promise<boolean> {
    const deletingUser = await this.validateManagerAndGet(currentUser, id);

    const res = await this.userRepository.softDelete(id);
    if (res.affected === 0) {
      throw new BadRequestException(ExceptionMessages.DELETE_USER_FAILED);
    }

    // Clean up related data
    try {
      await this.redisService.del(RedisKey.userDeleted(id));
      await this.redisService.publish(RedisChannel.USER_UPDATE_DEL, id);
    } catch (err) {
      this.logger.error(`error while processing the user delete operation: ${err}`);
    }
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

  /**
   * Changes the password for a specified user.
   * @param {string} id - The ID of the user whose password is to be changed.
   * @param {string} oldPassword - The current password of the user.
   * @param {string} newPassword - The new password to set.
   * @returns {Promise<boolean>} True if the password change was successful.
   */
  async changePassword(id: string, oldPassword: string, newPassword: string): Promise<boolean> {
    const user = await this.userRepository
      .createQueryBuilder('u')
      .select(['u.id', 'u.passwordHash'])
      .where('id = :id', { id })
      .getOne();
    if (!user) {
      throw new NotFoundException(ExceptionMessages.USER_NOT_FOUND);
    }
    if (oldPassword === newPassword) {
      throw new ForbiddenException(ExceptionMessages.PASSWORD_MUST_DIFFER);
    }
    if (!bcrypt.compareSync(oldPassword, user.passwordHash)) {
      throw new ForbiddenException(ExceptionMessages.WRONG_OLD_PASSWORD);
    }
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);
    user.passwordHash = hashedPassword;
    await this.userRepository.save(user);
    return true;
  }

  /**
   * Saves an updated User entity to the database.
   * @param {User} user - The User entity with updates to be saved.
   * @returns {Promise<User>} The saved User entity.
   */
  async saveUpdatedUser(user: User): Promise<User> {
    await this.redisService.publish(RedisChannel.USER_UPDATE_DEL, user.id);
    return await this.userRepository.save(user);
  }

  /**
   * Generates a URL for resetting the password of a user.
   * @param {string} id - The ID of the user whose password is to be reset.
   * @returns {Promise<string>} A URL that includes a token and email for password reset.
   */
  async generateResetPasswordUrl(id: string): Promise<string> {
    const user = await this.validateAndGetUser(id);
    if (!user) {
      throw new NotFoundException(ExceptionMessages.EMAIL_NOT_FOUND);
    }
    const redisKey = RedisKey.forgotPasswordToken(user.email);
    const token = randomBytes(32).toString('hex');
    await this.redisService.set(redisKey, token, this.sadminTokenResetPasswordTtl);
    return `${this.frontEndUrl}reset-password?token=${token}&email=${user.email}`;
  }

  /**
   * Validates and retrieves a user by ID.
   * @param {string} id - The ID of the user to retrieve.
   * @param {boolean} includeDeleted - Whether to include soft-deleted users in the result.
   * @returns {Promise<SafeUser>} The retrieved SafeUser object.
   */
  async validateAndGetUser(id: string, includeDeleted: boolean = false): Promise<SafeUser> {
    let user: SafeUser | null | undefined = await this.cache.get<SafeUser>(
      LocalCacheKey.validateAndGetUser(id, includeDeleted),
    );
    if (!user) {
      const singleFliKey = SingleFliKeys.validateAndGetUser(id);
      const res = await singleFlightLock(this.redisService, singleFliKey, async () => {
        const query = this.userRepository
          .createQueryBuilder('u')
          .select(['u.id', 'u.email', 'u.name', 'u.role', 'u.status', 'u.parentId', 'u.createdAt'])
          .where('u.id = :id', { id });
        if (includeDeleted) query.withDeleted();
        const user = await query.getOne();
        if (user) await this.cache.set(LocalCacheKey.validateAndGetUser(id, includeDeleted), user, 30_000);
        return user;
      });
      if (res.status === 'ok' && res.data) user = res.data;
    }
    if (!user) {
      throw new NotFoundException(ExceptionMessages.USER_NOT_FOUND);
    }
    return user;
  }

  /**
   * Validates that the current user has authority to manage a specific user.
   * @param {JwtPayload} currentUser - The current authenticated user context.
   * @param {string} validatingUserId - The ID of the user being validated for management rights.
   * @returns {Promise<void>} Throws an exception if validation fails, otherwise returns nothing.
   */
  async validateUserManager(currentUser: JwtPayload, validatingUserId: string, err?: Error): Promise<void> {
    function thr() {
      throw err || new NotFoundException(ExceptionMessages.USER_NOT_FOUND);
    }
    // Allow super admin or self
    if (currentUser.id === validatingUserId || currentUser.role === UserRoleEnum.SUPER_ADMIN) return;
    // User role is not allowed to manage other users
    if (currentUser.role === UserRoleEnum.USER) thr();
    const validatingUser = await this.validateAndGetUser(validatingUserId);
    // Check if the current user has permission via parent ID relationship
    if (validatingUser.parentId !== currentUser.id) thr();
  }

  /**
   * Validates that the current user has authority to manage a specific user and return validating user.
   * @param {JwtPayload} currentUser - The current authenticated user context.
   * @param {string} validatingUserId - The ID of the user being validated for management rights.
   * @returns {Promise<void>} Throws an exception if validation fails, otherwise returns validating user.
   */
  async validateManagerAndGet(currentUser: JwtPayload, validatingUserId: string, err?: Error): Promise<SafeUser> {
    function thr() {
      throw err || new NotFoundException(ExceptionMessages.USER_NOT_FOUND);
    }
    const validatingUser = await this.validateAndGetUser(validatingUserId);
    // Allow super admin or self
    if (currentUser.id === validatingUserId || currentUser.role === UserRoleEnum.SUPER_ADMIN) {
      return validatingUser;
    }
    // User role is not allowed to manage other users
    if (currentUser.role === UserRoleEnum.USER) thr();
    // Check if the current user has permission via parent ID relationship
    if (validatingUser.parentId !== currentUser.id) thr();
    return validatingUser;
  }

  /**
   * Retrieves a list of IDs for a given user and its managers.
   * @param {string} id - The ID of the user to get manager IDs for.
   * @param {boolean} includeDeleted - Whether to include soft-deleted users in the result.
   * @returns {Promise<string[]>} A list of IDs including super admin, parent (if applicable), and self.
   */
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

  /**
   * Gets the IDs of direct child users for a given parent ID.
   * @param {string} id - The ID of the parent user to find children for.
   * @returns {Promise<string[]>} A list of IDs representing direct child users.
   */
  async getDirectChildIds(id: string): Promise<string[]> {
    const users = await this.userRepository
      .createQueryBuilder('u')
      .select('u.id')
      .where('u.parentId = :id', { id })
      .getMany();
    return users.map((u) => u.id);
  }

  /**
   * Checks if a user with the given ID is soft-deleted.
   * @param {string} id - The ID of the user to check for deletion status.
   * @returns {Promise<boolean>} True if the user is deleted, false otherwise.
   */
  async isDeleted(id: string): Promise<boolean> {
    const lcIsDel = await this.cache.get<string>(LocalCacheKey.userDeleted(id));
    if (lcIsDel !== undefined) return typeof lcIsDel === 'string' && lcIsDel !== '0';
    const redisKey = RedisKey.userDeleted(id);
    const ttl = 3 * 60 * 60;
    let deletedAt = await this.redisService.redisClient.getex(redisKey, 'EX', ttl);
    if (deletedAt === null) {
      const singleFliKey = SingleFliKeys.isUserDeleted(id);
      const res = await singleFlightLock(this.redisService, singleFliKey, async () => {
        return await this.userRepository
          .createQueryBuilder('u')
          .select('u.deleted_at', 'deletedAt')
          .where('u.id = :id', { id })
          .withDeleted()
          .getRawOne<{ deletedAt: string }>();
      });
      if (res.status === 'err' || !res.data) {
        throw new NotFoundException(ExceptionMessages.USER_NOT_FOUND);
      }
      deletedAt = res.data.deletedAt;
      if (deletedAt) {
        const res = await this.redisService.redisClient.setNewerDatetime(redisKey, deletedAt, ttl);
        if (!Number(res)) throw new ConflictException(ExceptionMessages.USER_DATA_HAS_CHANGED);
      } else {
        deletedAt = '0';
        await this.redisService.set(redisKey, deletedAt, ttl);
      }
    }
    await this.cache.set(LocalCacheKey.userDeleted(id), deletedAt, 30_000);
    return typeof deletedAt === 'string' && deletedAt !== '0';
  }
}
