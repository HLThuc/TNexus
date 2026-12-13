import request from 'supertest';
import { closeDatabase, resetDatabase } from '../../helpers/db.helper';

const api = () => request('http://api.localhost');

describe('Health & API E2E', () => {
  beforeEach(async () => {
    await resetDatabase(true);
  });

  afterAll(async () => {
    await closeDatabase();
  });

  it('GET /health should return 404', async () => {
    await api().get('/internal/health/ready').expect(404);
    await api().get('/internal/health/live').expect(404);
  });
});
