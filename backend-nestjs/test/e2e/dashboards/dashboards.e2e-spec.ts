import { GetDashboardData } from '@/dashboards/constants/dashboard.data';
import { ExceptionMessages } from '@/shared/data/common.constant';
import { UserRoleEnum } from '@/users/constants/user.data';
import request from 'supertest';
import { createUser, ensureAdminPassword, login } from '../../helpers/auth.helper';
import { closeDatabase, resetDatabase, runSeed } from '../../helpers/db.helper';
import { createRedisClient } from '../../helpers/redis.helper';

const api = () => request('http://api.localhost');

type DashboardResponse = {
  success: boolean;
  data: GetDashboardData;
};

type DashboardListResponse = {
  success: boolean;
  data: Array<Pick<GetDashboardData, 'id' | 'userId' | 'name' | 'isDefault'>>;
  pagination: { hasNextPage: boolean; lastId: string; limit: number };
};

describe('Dashboards (e2e)', () => {
  const adminEmail = process.env.SUPERADMIN_EMAIL;
  const adminPassword = process.env.SUPERADMIN_PASSWORD;
  const adminNewPassword = 'DashboardsAdmin@123';
  const normalPassword = 'DashboardsUser@123';
  const redisClient = createRedisClient();

  let adminAccessToken: string;

  if (!adminEmail) throw new Error('admin email is empty');
  if (!adminPassword) throw new Error('admin password is empty');

  beforeAll(async () => {
    await resetDatabase(false);
    runSeed();
    await ensureAdminPassword(api(), redisClient, adminEmail, adminNewPassword);
    const adminLogin = await login(api(), adminEmail, adminNewPassword);
    adminAccessToken = adminLogin.accessToken;
  });

  beforeEach(async () => {
    await resetDatabase(true);
    await redisClient.flushdb();
  });

  afterAll(async () => {
    await resetDatabase(false);
    await closeDatabase();
    await redisClient.quit();
  });

  async function createDashboardUser(email: string) {
    const user = await createUser(api(), adminAccessToken, {
      email,
      name: 'Dashboards User',
      password: normalPassword,
      role: UserRoleEnum.USER,
    });
    const userLogin = await login(api(), user.email, normalPassword);
    return { user, accessToken: userLogin.accessToken };
  }

  it('creates, lists, retrieves, updates, and deletes a dashboard with custom HTML', async () => {
    // create crud user
    const { user, accessToken } = await createDashboardUser('dashboards-crud@example.com');
    // create custom dashboard
    const createResponse = await api()
      .post('/api/v1/dashboards')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Home dashboard', isCustom: true, isDefault: true, customHtml: '<main>Home</main>' });

    expect(createResponse.statusCode).toBe(201);
    const created = (createResponse.body as DashboardResponse).data;
    expect(created).toEqual({
      id: expect.any(String) as string,
      userId: user.id,
      name: 'Home dashboard',
      isCustom: true,
      isDefault: true,
      createdAt: expect.any(String) as string,
      updatedAt: null,
      deletedAt: null,
    });

    // list dashboard
    const listResponse = await api()
      .get('/api/v1/dashboards')
      .query({ limit: 10, keyword: 'home' })
      .set('Authorization', `Bearer ${accessToken}`);
    expect(listResponse.statusCode).toBe(200);
    expect(listResponse.body as DashboardListResponse).toEqual({
      success: true,
      data: [{ id: created.id, userId: user.id, name: 'Home dashboard', isDefault: true }],
      pagination: { hasNextPage: false, lastId: '0', limit: 10 },
    });

    // get dashboard detail by id
    const getResponse = await api()
      .get(`/api/v1/dashboards/${created.id}`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(getResponse.statusCode).toBe(200);
    expect((getResponse.body as DashboardResponse).data).toEqual({
      id: created.id,
      userId: user.id,
      name: 'Home dashboard',
      isCustom: true,
      isDefault: true,
      user: { id: user.id, name: 'Dashboards User', email: user.email, role: UserRoleEnum.USER },
      presetConfig: null,
      customHtml: '<main>Home</main>',
    });

    // update dashboard
    const updateResponse = await api()
      .put(`/api/v1/dashboards/${created.id}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Updated dashboard', isCustom: true, isDefault: false, customHtml: '<main>Updated</main>' });
    expect(updateResponse.statusCode).toBe(200);
    expect(updateResponse.body).toEqual({ success: true });

    // get updated dashboard
    const updatedResponse = await api()
      .get(`/api/v1/dashboards/${created.id}`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(updatedResponse.statusCode).toBe(200);
    expect((updatedResponse.body as DashboardResponse).data).toEqual({
      id: created.id,
      userId: user.id,
      name: 'Updated dashboard',
      isCustom: true,
      isDefault: false,
      user: { id: user.id, name: 'Dashboards User', email: user.email, role: UserRoleEnum.USER },
      presetConfig: null,
      customHtml: '<main>Updated</main>',
    });

    // delete dashboard
    const deleteResponse = await api()
      .delete(`/api/v1/dashboards/${created.id}`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(deleteResponse.statusCode).toBe(200);
    expect(deleteResponse.body).toEqual({ sucess: true });

    // try to get last deleted dashboard
    const deletedResponse = await api()
      .get(`/api/v1/dashboards/${created.id}`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(deletedResponse.statusCode).toBe(404);
    expect((deletedResponse.body as { message: string }).message).toBe(ExceptionMessages.DASHBOARD_NOT_FOUND);
  });

  it('enforces the normal-user dashboard limit and isolates dashboard ownership', async () => {
    const owner = await createDashboardUser('dashboards-owner@example.com');
    const outsider = await createDashboardUser('dashboards-outsider@example.com');
    // create a dashboard belong to owner user
    const first = await api()
      .post('/api/v1/dashboards')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ name: 'Owner dashboard', isCustom: false, isDefault: false });
    expect(first.statusCode).toBe(201);
    const created = (first.body as DashboardResponse).data;

    // create a second dashboard belong to owner user
    const second = await api()
      .post('/api/v1/dashboards')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ name: 'Second dashboard', isCustom: false, isDefault: false });
    expect(second.statusCode).toBe(201);

    // try to create a third dashboard belong to owner user
    const third = await api()
      .post('/api/v1/dashboards')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ name: 'Third dashboard', isCustom: false, isDefault: false });
    expect(third.statusCode).toBe(400);
    // should be reject
    expect((third.body as { message: string }).message).toBe(ExceptionMessages.MAX_DASHBOARDS_REACHED);

    // should reject all
    for (const method of ['get', 'delete'] as const) {
      const response = await api()
        [method](`/api/v1/dashboards/${created.id}`)
        .set('Authorization', `Bearer ${outsider.accessToken}`);
      expect(response.statusCode).toBe(404);
      expect((response.body as { message: string }).message).toBe(ExceptionMessages.USER_NOT_FOUND);
    }

    const outsiderList = await api().get('/api/v1/dashboards').set('Authorization', `Bearer ${outsider.accessToken}`);
    expect(outsiderList.statusCode).toBe(200);
    expect((outsiderList.body as DashboardListResponse).data).toEqual([]);
  });

  it('keeps only one default dashboard when a dashboard is created or updated as default', async () => {
    const { accessToken } = await createDashboardUser('dashboards-default@example.com');

    const firstResponse = await api()
      .post('/api/v1/dashboards')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'First default dashboard', isCustom: false, isDefault: true });
    expect(firstResponse.statusCode).toBe(201);
    const first = (firstResponse.body as DashboardResponse).data;
    expect(first.isDefault).toBe(true);

    const secondResponse = await api()
      .post('/api/v1/dashboards')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Second default dashboard', isCustom: false, isDefault: true });
    expect(secondResponse.statusCode).toBe(201);
    const second = (secondResponse.body as DashboardResponse).data;
    expect(second.isDefault).toBe(true);

    const afterSecondCreate = await api().get('/api/v1/dashboards').set('Authorization', `Bearer ${accessToken}`);
    expect(afterSecondCreate.statusCode).toBe(200);
    expect((afterSecondCreate.body as DashboardListResponse).data).toEqual([
      { id: first.id, userId: first.userId, name: 'First default dashboard', isDefault: false },
      { id: second.id, userId: second.userId, name: 'Second default dashboard', isDefault: true },
    ]);

    const updateResponse = await api()
      .put(`/api/v1/dashboards/${first.id}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'First dashboard updated', isCustom: false, isDefault: true });
    expect(updateResponse.statusCode).toBe(200);
    expect(updateResponse.body).toEqual({ success: true });

    const afterUpdate = await api().get('/api/v1/dashboards').set('Authorization', `Bearer ${accessToken}`);
    expect(afterUpdate.statusCode).toBe(200);
    expect((afterUpdate.body as DashboardListResponse).data).toEqual([
      { id: first.id, userId: first.userId, name: 'First dashboard updated', isDefault: true },
      { id: second.id, userId: second.userId, name: 'Second default dashboard', isDefault: false },
    ]);
  });

  it('rejects invalid dashboard input and reports missing dashboard IDs', async () => {
    const { accessToken } = await createDashboardUser('dashboards-validation@example.com');
    const invalidCreate = await api()
      .post('/api/v1/dashboards')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: '', isCustom: 'yes', isDefault: false });
    expect(invalidCreate.statusCode).toBe(400);

    const invalidList = await api()
      .get('/api/v1/dashboards')
      .query({ limit: 0 })
      .set('Authorization', `Bearer ${accessToken}`);
    expect(invalidList.statusCode).toBe(400);

    const missingResponse = await api()
      .get('/api/v1/dashboards/999999999999')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(missingResponse.statusCode).toBe(404);
    expect((missingResponse.body as { message: string }).message).toBe(ExceptionMessages.DASHBOARD_NOT_FOUND);
  });
});

jest.setTimeout(60000);
