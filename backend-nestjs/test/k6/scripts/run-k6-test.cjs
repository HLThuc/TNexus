const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { prepareK6Data, RESET_CONFIRMATION } = require('../libs/k6-data.cjs');

require('dotenv').config({
  path: require('path').resolve(__dirname, '../../../../.env.test'),
});

async function main() {
  const scriptName = process.argv[2];
  const deviceCountArg = process.argv[3];

  if (!scriptName) {
    console.error('Usage: node run-k6-test.cjs <script-name> [device-count]');
    console.error('Example: node run-k6-test.cjs stress-breaking-point.js 2000');
    process.exitCode = 1;
    return;
  }

  const deviceCount = deviceCountArg ? Number(deviceCountArg) : 2000;
  const disablePrepare = process.env.PREPARE === 'false';

  if (!Number.isInteger(deviceCount) || deviceCount <= 0) {
    console.error(`Invalid device count: ${deviceCountArg}`);
    process.exitCode = 1;
    return;
  }

  const scriptPath = path.resolve(__dirname, scriptName);

  const password = process.env.K6_USER_PASSWORD || 'password1234';

  console.log(`Preparing k6 test environment for ${scriptName} (${deviceCount} devices)...`);

  if (!disablePrepare) {
    const result = await prepareK6Data({
      confirmation: RESET_CONFIRMATION,
      newPassword: password,
      userEmail: process.env.K6_USER_EMAIL || 'k6-user@example.com',
      userName: 'k6 load user',
      deviceCount,
      devicePrefix: 'k6-device',
      baseUrl: process.env.BASE_URL || 'http://api.localhost/api/v1',
    });
    console.log(`Created user: ${result.user.email}`);
    console.log(`Created devices: ${result.deviceIds.length}`);

    console.log(`Starting k6 test: ${scriptName}...`);
    execFileSync('k6', ['run', scriptPath], {
      stdio: 'inherit',
      env: {
        ...process.env,
        DEVICE_IDS: result.deviceIds.join(','),
        DEVICE_TOKENS: result.deviceTokens.join(','),
        K6_USER_EMAIL: result.user.email,
        K6_USER_PASSWORD: password,
      },
    });
  } else {
    execFileSync('k6', ['run', scriptPath], {
      stdio: 'inherit',
      env: process.env,
    });
  }
}

main().catch((error) => {
  console.error('k6 test failed:', error);
  process.exitCode = 1;
});
