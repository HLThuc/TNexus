import * as dotenv from 'dotenv';
import * as path from 'path';

export function setupRootEnv() {
  const root = path.resolve(process.cwd(), '..');
  const backend = process.cwd();

  dotenv.config({ path: path.resolve(backend, '.env') });

  dotenv.config({
    path: path.resolve(root, '.env.test'),
    override: true,
  });
}
