const { execFileSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const dotenv = require('dotenv');
const { DataSource } = require('typeorm');
const Redis = require('ioredis');

const backendRoot = path.resolve(__dirname, '../../..');
const projectRoot = path.resolve(backendRoot, '..');

function loadTestConfig() {
  const backendEnvPath = path.resolve(backendRoot, '.env.test');
  const rootEnvPath = path.resolve(projectRoot, '.env.test');
  const backendConfig = fs.existsSync(backendEnvPath) ? dotenv.parse(fs.readFileSync(backendEnvPath)) : {};
  const rootConfig = fs.existsSync(rootEnvPath) ? dotenv.parse(fs.readFileSync(rootEnvPath)) : {};
  return { ...backendConfig, ...rootConfig };
}

function createDataSource(config) {
  if (!config) throw new Error('Test database configuration is required.');
  return new DataSource({
    type: 'postgres',
    host: 'localhost',
    port: Number.parseInt(config.DB_PORT || '5432', 10),
    username: config.DB_USER,
    password: config.DB_PASSWORD,
    database: config.DB_NAME,
    entities: [path.join(backendRoot, 'dist/**/*.entity.js')],
    migrations: [path.join(backendRoot, 'dist/database/migrations/*.js')],
    synchronize: false,
  });
}

function composeArgs() {
  return [
    'compose',
    '--project-directory',
    projectRoot,
    '--env-file',
    path.resolve(projectRoot, '.env.test'),
    '-f',
    path.resolve(projectRoot, 'docker-compose.test.yml'),
  ];
}

function ensureDatabase() {
  const createDbScript = `
    set -e
    export PGPASSWORD="$POSTGRES_PASSWORD"
    EXISTS=$(psql -h 127.0.0.1 -U "$POSTGRES_USER" -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$POSTGRES_DB'")
    if [ "$EXISTS" != "1" ]; then
      psql -h 127.0.0.1 -U "$POSTGRES_USER" -d postgres -c "CREATE DATABASE \\"$POSTGRES_DB\\";"
    fi
  `;

  execFileSync('docker', [...composeArgs(), 'exec', '-T', 'postgres', 'sh', '-c', createDbScript], {
    stdio: 'inherit',
    cwd: projectRoot,
  });
}

function runMigration() {
  execFileSync('docker', [...composeArgs(), 'exec', '-T', 'worker', 'sh', '-c', 'yarn migration:run:prod'], {
    stdio: 'inherit',
    cwd: projectRoot,
  });
}

async function resetDatabase(dataSource) {
  if (!dataSource.isInitialized) await dataSource.initialize();
  const tables = dataSource.entityMetadatas
    .map((entity) => `"${entity.schema || 'public'}"."${entity.tableName}"`)
    .filter((table, index, list) => list.indexOf(table) === index);
  if (tables.length > 0) {
    await dataSource.query(`TRUNCATE TABLE ${tables.join(', ')} RESTART IDENTITY CASCADE`);
  }
}

function runSuperadminSeed() {
  execFileSync('docker', [...composeArgs(), 'exec', '-T', 'worker', 'sh', '-c', 'yarn seed:superadmin:prod'], {
    stdio: 'inherit',
    cwd: projectRoot,
  });
}

function createRedisClient(config) {
  if (!config) throw new Error('Test Redis configuration is required.');
  const password = config.REDIS_PASSWORD;
  if (!password) throw new Error('REDIS_PASSWORD is not set.');
  const client = new Redis({
    host: 'localhost',
    port: Number(config.REDIS_PORT || 6379),
    password,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 200, 2000),
  });
  client.on('error', (error) => console.error('[redis]', error.message));
  return client;
}

async function closeDataSource(dataSource) {
  if (dataSource.isInitialized) await dataSource.destroy();
}

module.exports = {
  backendRoot,
  closeDataSource,
  createDataSource,
  createRedisClient,
  ensureDatabase,
  loadTestConfig,
  projectRoot,
  resetDatabase,
  runMigration,
  runSuperadminSeed,
};
