import { execFileSync } from 'child_process';
import { DataSource } from 'typeorm';
import { projectRoot } from '../setup/global-setup';

export const AppDataSource = new DataSource({
  type: 'postgres',
  host: 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  username: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  entities: ['dist/**/*.entity.js'],
  migrations: ['dist/database/migrations/*.js'],
  synchronize: false, // must false when using Migration
});

export async function initDatabase(): Promise<void> {
  if (!AppDataSource.isInitialized) {
    await AppDataSource.initialize();
  }
}

function runInWorker(command: string) {
  execFileSync('docker', ['compose', '-f', 'docker-compose.test.yml', 'exec', '-T', 'worker', 'sh', '-c', command], {
    stdio: 'inherit',
    cwd: projectRoot,
  });
}

export function runMigration() {
  runInWorker('yarn migration:run:prod');
}

export function runSeed() {
  runInWorker('yarn seed:superadmin:prod');
}

export async function resetDatabase(keepUser: boolean): Promise<void> {
  await initDatabase();
  const EXCLUDED_TABLES = new Set(keepUser ? ['users'] : []);
  const tables = AppDataSource.entityMetadatas
    .filter((entity) => !EXCLUDED_TABLES.has(entity.tableName))
    .map((entity) => `"${entity.schema || 'public'}"."${entity.tableName}"`)
    .filter((value, index, self) => self.indexOf(value) === index);

  if (tables.length === 0) return;

  await AppDataSource.query(`TRUNCATE TABLE ${tables.join(', ')} RESTART IDENTITY CASCADE`);
}

export async function closeDatabase(): Promise<void> {
  if (AppDataSource.isInitialized) {
    await AppDataSource.destroy();
  }
}

export async function waitForDatabaseRows<T = Record<string, unknown>>(
  query: string,
  parameters: unknown[] = [],
  timeoutMs: number = 15000,
  intervalMs: number = 200,
): Promise<T[]> {
  const startedAt = Date.now();

  while (true) {
    await initDatabase();
    const rows: T[] = await AppDataSource.query(query, parameters);
    if (rows.length > 0) return rows;

    if (Date.now() - startedAt >= timeoutMs) {
      throw new Error(`Timed out waiting for database rows: ${query}`);
    }

    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}
