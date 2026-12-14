import { ExceptionMessages } from '@/shared/data/common.constant';
import { RedisKey } from '@/shared/utils/redis-key.util';
import { SafeUser, UserRoleEnum, UserStatusEnum } from '@/users/constants/user.data';
import request from 'supertest';
import { createUser, ensureAdminPassword, login } from '../../helpers/auth.helper';
import { closeDatabase, resetDatabase, runSeed } from '../../helpers/db.helper';
import { createRedisClient } from '../../helpers/redis.helper';

const api = () => request('http://api.localhost');

type UserResponse = {
  success: boolean;
  data: SafeUser;
};

type UserListResponse = {
  success: boolean;
  data: SafeUser[];
  pagination:
    | {
        page: number;
        limit: number;
        totalPage: number;
        totalItem: number;
        canNext: boolean;
        canPrev: boolean;
      }
    | {
        limit: number;
        lastId: string;
        hasNextPage: boolean;
      };
};

describe('Users (e2e)', () => {
  const adminEmail = process.env.SUPERADMIN_EMAIL;
  const adminPassword = process.env.SUPERADMIN_PASSWORD;
  const adminNewPassword = 'UsersAdmin@123';
  const normalPassword = 'UsersPassword@123';
  const redisClient = createRedisClient();

  let adminAccessToken: string;
  let adminId: string;

  if (!adminEmail) throw new Error('admin email is empty');
  if (!adminPassword) throw new Error('admin password is empty');

  beforeAll(async () => {
    await resetDatabase(false);
    runSeed();
    await ensureAdminPassword(api(), redisClient, adminEmail, adminNewPassword);
    const adminLogin = await login(api(), adminEmail, adminNewPassword);
    adminAccessToken = adminLogin.accessToken;
    adminId = adminLogin.user.id;
  });

  afterAll(async () => {
    await resetDatabase(false);
    await closeDatabase();
    await redisClient.quit();
  });

  it('creates, lists, retrieves, renames, resets, and soft-deletes a user', async () => {
    const email = 'users-crud@example.com';
    const user = await createUser(api(), adminAccessToken, {
      email,
      name: 'Users CRUD',
      password: normalPassword,
      role: UserRoleEnum.USER,
    });

    expect(user).toEqual({
      id: expect.any(String) as string,
      email,
      name: 'Users CRUD',
      parentId: adminId,
      role: UserRoleEnum.USER,
      status: UserStatusEnum.ACTIVE,
      createdAt: expect.any(String) as string,
    });
    const createdUser = { ...user, createdAt: expect.any(String) as string };

    const meResponse = await api().get('/api/v1/users/me').set('Authorization', `Bearer ${adminAccessToken}`);
    expect(meResponse.statusCode).toBe(200);
    expect((JSON.parse(meResponse.text) as UserResponse).data).toEqual({
      id: adminId,
      email: adminEmail,
      name: 'Super Admin',
      parentId: null,
      role: UserRoleEnum.SUPER_ADMIN,
      status: UserStatusEnum.ACTIVE,
      createdAt: expect.any(String) as string,
    });

    const getResponse = await api().get(`/api/v1/users/${user.id}`).set('Authorization', `Bearer ${adminAccessToken}`);
    expect(getResponse.statusCode).toBe(200);
    expect((JSON.parse(getResponse.text) as UserResponse).data).toEqual(createdUser);

    const listResponse = await api()
      .get('/api/v1/users')
      .query({ page: 1, limit: 10, keyword: 'users-crud', role: UserRoleEnum.USER })
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(listResponse.statusCode).toBe(200);
    const listed = JSON.parse(listResponse.text) as UserListResponse;
    expect(listed.success).toBe(true);
    expect(listed.data).toEqual([createdUser]);
    expect(listed.pagination).toEqual({
      page: 1,
      limit: 10,
      totalPage: 1,
      totalItem: 1,
      canNext: false,
      canPrev: false,
    });

    const renameResponse = await api()
      .patch(`/api/v1/users/${user.id}/rename`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ name: 'Users CRUD Renamed' });
    expect(renameResponse.statusCode).toBe(200);
    expect((JSON.parse(renameResponse.text) as UserResponse).data).toEqual({
      ...createdUser,
      name: 'Users CRUD Renamed',
    });

    await redisClient.del(RedisKey.forgotPasswordToken(email));
    const resetUrlResponse = await api()
      .get(`/api/v1/users/${user.id}/set-password-url`)
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(resetUrlResponse.statusCode).toBe(200);
    const resetUrl = (JSON.parse(resetUrlResponse.text) as { data: { url: string } }).data.url;
    const parsedResetUrl = new URL(resetUrl);
    const token = parsedResetUrl.searchParams.get('token');
    expect(token).toBeTruthy();
    expect(parsedResetUrl.searchParams.get('email')).toBe(email);
    expect(await redisClient.get(RedisKey.forgotPasswordToken(email))).toBe(token);

    const deleteResponse = await api()
      .delete(`/api/v1/users/${user.id}`)
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(deleteResponse.statusCode).toBe(200);
    expect(JSON.parse(deleteResponse.text)).toEqual({ success: true });

    const deletedGetResponse = await api()
      .get(`/api/v1/users/${user.id}`)
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(deletedGetResponse.statusCode).toBe(404);
    expect((JSON.parse(deletedGetResponse.text) as { message: string }).message).toBe(
      ExceptionMessages.USER_ID_NOT_EXIST,
    );

    const deletedLoginResponse = await api().post('/api/v1/auth/login').send({
      email,
      password: normalPassword,
    });
    expect(deletedLoginResponse.statusCode).toBe(401);
    expect((JSON.parse(deletedLoginResponse.text) as { message: string }).message).toBe(
      ExceptionMessages.WRONG_EMAIL_PASSWORD,
    );
  });

  it('changes a user password only when the old password is correct and different', async () => {
    const email = 'users-password@example.com';
    const user = await createUser(api(), adminAccessToken, {
      email,
      name: 'Users Password',
      password: normalPassword,
      role: UserRoleEnum.USER,
    });
    const userLogin = await login(api(), email, normalPassword);

    const samePasswordResponse = await api()
      .patch('/api/v1/users/change-password')
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({ oldPassword: normalPassword, newPassword: normalPassword });
    expect(samePasswordResponse.statusCode).toBe(403);
    expect((JSON.parse(samePasswordResponse.text) as { message: string }).message).toBe(
      ExceptionMessages.PASSWORD_MUST_DIFFER,
    );

    const wrongPasswordResponse = await api()
      .patch('/api/v1/users/change-password')
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({ oldPassword: 'WrongPassword@123', newPassword: 'UsersNewPassword@123' });
    expect(wrongPasswordResponse.statusCode).toBe(403);
    expect((JSON.parse(wrongPasswordResponse.text) as { message: string }).message).toBe(
      ExceptionMessages.WRONG_OLD_PASSWORD,
    );

    const changeResponse = await api()
      .patch('/api/v1/users/change-password')
      .set('Authorization', `Bearer ${userLogin.accessToken}`)
      .send({ oldPassword: normalPassword, newPassword: 'UsersNewPassword@123' });
    expect(changeResponse.statusCode).toBe(200);
    expect(JSON.parse(changeResponse.text)).toEqual({ success: true });

    const oldLoginResponse = await api().post('/api/v1/auth/login').send({
      email,
      password: normalPassword,
    });
    expect(oldLoginResponse.statusCode).toBe(401);
    expect((JSON.parse(oldLoginResponse.text) as { message: string }).message).toBe(
      ExceptionMessages.WRONG_EMAIL_PASSWORD,
    );

    const newLogin = await login(api(), email, 'UsersNewPassword@123');
    expect(newLogin.user).toEqual({
      id: user.id,
      email,
      name: 'Users Password',
      parentId: adminId,
      role: UserRoleEnum.USER,
      status: UserStatusEnum.ACTIVE,
      createdAt: expect.any(String) as string,
    });
  });

  it('enforces role hierarchy and direct-child hierarchy rules', async () => {
    const adminEmailForChild = 'users-child-admin@example.com';
    const childAdmin = await createUser(api(), adminAccessToken, {
      email: adminEmailForChild,
      name: 'Users Child Admin',
      password: normalPassword,
      role: UserRoleEnum.ADMIN,
    });
    expect(childAdmin.parentId).toBe(adminId);
    expect(childAdmin.role).toBe(UserRoleEnum.ADMIN);

    const childAdminLogin = await login(api(), adminEmailForChild, normalPassword);
    const directUser = await createUser(api(), childAdminLogin.accessToken, {
      email: 'users-direct-child@example.com',
      name: 'Users Direct Child',
      password: normalPassword,
      role: UserRoleEnum.USER,
    });
    expect(directUser.parentId).toBe(childAdmin.id);

    const adminCannotCreateAdmin = await api()
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${childAdminLogin.accessToken}`)
      .send({
        email: 'users-equal-role@example.com',
        name: 'Users Equal Role',
        password: normalPassword,
        role: UserRoleEnum.ADMIN,
      });
    expect(adminCannotCreateAdmin.statusCode).toBe(403);
    expect((JSON.parse(adminCannotCreateAdmin.text) as { message: string }).message).toBe(
      ExceptionMessages.NO_PERMISSION,
    );

    const superAdminCannotCreateSuperAdmin = await api()
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        email: 'users-equal-super-admin@example.com',
        name: 'Users Equal Super Admin',
        password: normalPassword,
        role: UserRoleEnum.SUPER_ADMIN,
      });
    expect(superAdminCannotCreateSuperAdmin.statusCode).toBe(403);
    expect((JSON.parse(superAdminCannotCreateSuperAdmin.text) as { message: string }).message).toBe(
      ExceptionMessages.NO_PERMISSION,
    );

    const directUserLogin = await login(api(), directUser.email, normalPassword);
    const normalUserCreate = await api()
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${directUserLogin.accessToken}`)
      .send({
        email: 'users-normal-create@example.com',
        name: 'Users Normal Create',
        password: normalPassword,
        role: UserRoleEnum.USER,
      });
    expect(normalUserCreate.statusCode).toBe(403);
    expect((JSON.parse(normalUserCreate.text) as { message: string }).message).toBe(ExceptionMessages.NO_AUTHORITY);

    const normalCannotRenameAdmin = await api()
      .patch(`/api/v1/users/${childAdmin.id}/rename`)
      .set('Authorization', `Bearer ${directUserLogin.accessToken}`)
      .send({ name: 'Unauthorized Rename' });
    expect(normalCannotRenameAdmin.statusCode).toBe(403);
    expect((JSON.parse(normalCannotRenameAdmin.text) as { message: string }).message).toBe(
      ExceptionMessages.NO_AUTHORITY_FOR_USER,
    );

    const adminRenameResponse = await api()
      .patch(`/api/v1/users/${directUser.id}/rename`)
      .set('Authorization', `Bearer ${childAdminLogin.accessToken}`)
      .send({ name: 'Users Direct Child Renamed' });
    expect(adminRenameResponse.statusCode).toBe(200);
    expect((JSON.parse(adminRenameResponse.text) as UserResponse).data.name).toBe('Users Direct Child Renamed');
  });

  it('rejects duplicate emails and restricts reset-password URLs to super admins', async () => {
    const email = 'users-duplicate@example.com';
    await createUser(api(), adminAccessToken, {
      email,
      name: 'Users Duplicate One',
      password: normalPassword,
      role: UserRoleEnum.USER,
    });

    const duplicateResponse = await api()
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        email,
        name: 'Users Duplicate Two',
        password: normalPassword,
        role: UserRoleEnum.USER,
      });
    expect(duplicateResponse.statusCode).toBe(403);
    expect((JSON.parse(duplicateResponse.text) as { message: string }).message).toBe(
      ExceptionMessages.EMAIL_ALREADY_USED,
    );

    const childAdmin = await createUser(api(), adminAccessToken, {
      email: 'users-reset-admin@example.com',
      name: 'Users Reset Admin',
      password: normalPassword,
      role: UserRoleEnum.ADMIN,
    });
    const childAdminLogin = await login(api(), childAdmin.email, normalPassword);

    const resetResponse = await api()
      .get(`/api/v1/users/${childAdmin.id}/set-password-url`)
      .set('Authorization', `Bearer ${childAdminLogin.accessToken}`);
    expect(resetResponse.statusCode).toBe(403);
    expect((JSON.parse(resetResponse.text) as { message: string }).message).toBe(ExceptionMessages.NO_AUTHORITY);
  });
});
