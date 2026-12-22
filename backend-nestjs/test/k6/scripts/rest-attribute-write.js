import { check } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';

import { authHeaders, login } from '../libs/auth.js';
import { ADMIN_EMAIL, BASE_URL } from '../libs/config.js';

// ============================================================
// CONFIGURATION
// ============================================================

const DEVICE_IDS = (__ENV.DEVICE_IDS || '').split(',').filter(Boolean);

const TARGET_RATE = Number(__ENV.TARGET_RATE || 700);
const DURATION = __ENV.DURATION || '10m';

const SCOPE = __ENV.SCOPE || 'SHARED';
const METRIC_COUNT = Math.max(1, Number(__ENV.METRIC_COUNT || 3));

const RATE_LIMIT_MODE = (__ENV.RATE_LIMIT_MODE || 'disabled').toLowerCase();

if (!['enabled', 'disabled'].includes(RATE_LIMIT_MODE)) {
  throw new Error('RATE_LIMIT_MODE must be enabled or disabled.');
}

const RATE_LIMIT_ENABLED = RATE_LIMIT_MODE === 'enabled';

// ============================================================
// K6 OPTIONS
// ============================================================

http.setResponseCallback(http.expectedStatuses(200, 201, 202, 204, ...(RATE_LIMIT_ENABLED ? [429] : [])));

export const options = {
  scenarios: {
    attribute_write: {
      executor: 'constant-arrival-rate',
      rate: TARGET_RATE,
      timeUnit: '1s',
      duration: DURATION,

      preAllocatedVUs: Math.max(200, Math.ceil(TARGET_RATE * 0.4)),
      maxVUs: Math.max(1000, Math.ceil(TARGET_RATE * 1.2)),
    },
  },

  thresholds: {
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
    // dropped_iterations: ['count<100'],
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

  const email = RATE_LIMIT_ENABLED ? __ENV.K6_USER_EMAIL : ADMIN_EMAIL;
  const password = __ENV.K6_USER_PASSWORD;

  if (!email || !password) {
    throw new Error('Normal user credentials are required.');
  }

  const token = login(BASE_URL, email, password);

  console.log(
    `Attribute sustained load: ${TARGET_RATE} RPS for ${DURATION}, ` +
      `${DEVICE_IDS.length} devices, ${METRIC_COUNT} metrics, ` +
      `scope: ${SCOPE}, ratelimit: ${RATE_LIMIT_MODE}, user: ${email}`,
  );

  return {
    token,
    deviceIds: DEVICE_IDS,
  };
}

// ============================================================
// PAYLOAD
// ============================================================

function buildPayload(iteration) {
  const data = {};

  for (let i = 0; i < METRIC_COUNT; i++) {
    data[`k6-metric-${i}`] = {
      status: iteration % 2 === 0 ? 'online' : 'offline',
      uptime: Math.floor(Date.now() / 1000),
      firmware: '1.2.3',
    };
  }

  return { data };
}

// ============================================================
// MAIN TEST
// ============================================================

export default function (data) {
  const iteration = exec.scenario.iterationInTest;

  const deviceIndex = iteration % data.deviceIds.length;
  const deviceId = data.deviceIds[deviceIndex];

  const headers = authHeaders(data.token);
  const payload = buildPayload(iteration);

  const res = http.post(`${BASE_URL}/attributes/${SCOPE}/devices/${deviceId}`, JSON.stringify(payload), {
    headers,
    tags: {
      name: 'POST /attributes',
    },
  });

  if (res.status >= 300) {
    console.log(`status=${res.status} body=${res.body}`);
  }

  if (RATE_LIMIT_ENABLED) {
    check(res, {
      'attribute accepted or rate limited': (r) => (r.status >= 200 && r.status < 300) || r.status === 429,
    });

    check(res, {
      'not server error': (r) => r.status < 500,
    });

    check(
      res,
      {
        'rate limited': (r) => r.status === 429,
      },
      {
        type: 'rate_limit',
      },
    );
  } else {
    check(res, {
      'attribute 2xx': (r) => r.status >= 200 && r.status < 300,
      'not 429': (r) => r.status !== 429,
      'not 500': (r) => r.status < 500,
    });
  }
}
