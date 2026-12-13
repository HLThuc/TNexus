import { execFileSync } from 'child_process';
import * as path from 'path';
import 'tsconfig-paths/register';
import { setupRootEnv } from './setup-env';

function ensureDatabase(): void {
  const projectRoot = path.resolve(process.cwd(), '..');
  const envFile = path.resolve(projectRoot, '.env.test');

  const composeArgs = [
    'compose',
    '--project-directory',
    projectRoot,
    '--env-file',
    envFile,
    '-f',
    path.join(projectRoot, 'docker-compose.test.yml'),
  ];

  const createDbScript = `
    set -e
    DB_USER="$POSTGRES_USER"
    DB_PASSWORD="$POSTGRES_PASSWORD"
    DB_NAME="$POSTGRES_DB"
    export PGPASSWORD="$DB_PASSWORD"

    EXISTS=$(psql -h 127.0.0.1 -U "$POSTGRES_USER" -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$POSTGRES_DB'")
    if [ "$EXISTS" != "1" ]; then
      psql -h 127.0.0.1 -U "$POSTGRES_USER" -d postgres -c "CREATE DATABASE \\"$POSTGRES_DB\\";"
    fi
  `;

  execFileSync('docker', [...composeArgs, 'exec', '-T', 'postgres', 'sh', '-c', createDbScript], {
    stdio: 'inherit',
    cwd: projectRoot,
  });
}

function runInWorker(command: string) {
  const projectRoot = path.resolve(process.cwd(), '..');

  execFileSync('docker', ['compose', '-f', 'docker-compose.test.yml', 'exec', '-T', 'worker', 'sh', '-c', command], {
    stdio: 'inherit',
    cwd: projectRoot,
  });
}

function runMigration() {
  runInWorker('yarn migration:run:prod');
}

function runSeed() {
  runInWorker('yarn seed:superadmin:prod');
}

export default async function globalSetup(): Promise<void> {
  setupRootEnv();
  const baseUrl = 'http://api.localhost';
  const healthUrl = `${baseUrl}/internal/health/ready`;
  const timeoutAt = Date.now() + 15000;
  let ready = false;
  while (Date.now() < timeoutAt) {
    try {
      const res = await fetch(healthUrl);
      if (res.status < 500) {
        ensureDatabase();
        runMigration();
        ready = true;
        break;
      }
    } catch {
      // Wait for the API service to become ready
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  runSeed();
  if (!ready) throw new Error(`Unable to connect to ${healthUrl} within 15000ms`);
}
