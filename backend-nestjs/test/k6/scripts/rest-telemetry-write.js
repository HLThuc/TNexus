import { check } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';

import { authHeaders, login } from '../libs/auth.js';
import { BASE_URL } from '../libs/config.js';

const DEVICE_IDS = (__ENV.DEVICE_IDS || '').split(',').filter(Boolean);

// ============================================================
// CONFIGURATION
// ============================================================

// Safe load levels from the breaking-point report:
// 5 backends + 1 record/save  -> 5000 RPS, 0 failures
// 2 backends + 1 record/save  -> 3000 RPS, 1.01% failure (at threshold)
// 2 backends + 5 records/save -> 1700 RPS, 0 failures
const TARGET_RATE = Number(__ENV.TARGET_RATE || 5000);
const DURATION = __ENV.DURATION || '10m';
const METRIC_COUNT = Number(__ENV.METRIC_COUNT || 1);
const RUN_MODE = __ENV.RUN_MODE || 'main';
const WARMUP_RATE = Math.ceil(TARGET_RATE * 0.5);

// ============================================================
// K6 OPTIONS
// ============================================================

const warmupMode = RUN_MODE === 'warmup';

export const options = {
  scenarios: {
    telemetry_write: warmupMode
      ? {
          executor: 'ramping-arrival-rate',
          startRate: 0,
          timeUnit: '1s',
          stages: [
            { target: Math.ceil(TARGET_RATE * 0.1), duration: '10s' },
            { target: Math.ceil(TARGET_RATE * 0.3), duration: '20s' },
            { target: WARMUP_RATE, duration: '30s' },
          ],
          preAllocatedVUs: Math.max(1000, Math.ceil(WARMUP_RATE * 0.3)),
          maxVUs: Math.max(4000, Math.ceil(WARMUP_RATE * 0.6)),
        }
      : {
          executor: 'constant-arrival-rate',
          rate: TARGET_RATE,
          timeUnit: '1s',
          duration: DURATION,
          preAllocatedVUs: Math.max(1000, Math.ceil(TARGET_RATE * 0.3)),
          maxVUs: Math.max(4000, Math.ceil(TARGET_RATE * 0.6)),
        },
  },

  thresholds: warmupMode
    ? {}
    : {
        // Purpose of this file: confirm the system holds steady at a known-safe load.
        // Exceeding 1% failure means this load level is no longer safe and needs investigation.
        http_req_failed: ['rate<0.01'],
        checks: ['rate>0.99'],
        dropped_iterations: ['count<100'],
      },

  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)', 'p(99.9)'],
};

// ============================================================
// SETUP
// ============================================================

export function setup() {
  if (DEVICE_IDS.length === 0) {
    throw new Error('DEVICE_IDS is required. Run through run-k6-test.cjs.');
  }

  const email = __ENV.K6_USER_EMAIL;
  const password = __ENV.K6_USER_PASSWORD;

  if (!email || !password) {
    throw new Error('Normal user credentials are required.');
  }

  const token = login(BASE_URL, email, password);

  console.log(
    `${warmupMode ? 'Telemetry warm-up' : 'Telemetry sustained load'}: ${TARGET_RATE} RPS, ` +
      `${warmupMode ? '60s ramp' : DURATION}, ${DEVICE_IDS.length} devices, user: ${email}`,
  );

  return { token, deviceIds: DEVICE_IDS };
}

// ============================================================
// PAYLOAD
// ============================================================

function buildPayload() {
  const data = {};

  for (let i = 0; i < METRIC_COUNT; i++) {
    data[`k6-metric-${i}`] = Math.floor(Date.now() / 1000);
  }

  return { data };
}

// ============================================================
// TEST
// ============================================================

export default function (data) {
  const headers = authHeaders(data.token);

  const iteration = exec.scenario.iterationInTest;

  const deviceIndex = iteration % data.deviceIds.length;
  const deviceId = data.deviceIds[deviceIndex];

  const payload = buildPayload();

  const res = http.post(`${BASE_URL}/telemetry/devices/${deviceId}`, JSON.stringify(payload), {
    headers,
    tags: {
      name: 'POST /telemetry',
    },
  });

  if (res.status >= 300) {
    console.log(`status=${res.status} body=${res.body}`);
  }

  check(res, {
    'telemetry 2xx': (r) => r.status >= 200 && r.status < 300,

    'not 429': (r) => r.status !== 429,

    'not 500': (r) => r.status < 500,
  });
}
