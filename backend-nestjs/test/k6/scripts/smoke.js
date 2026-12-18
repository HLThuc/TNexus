import { check } from 'k6';
import http from 'k6/http';

import { authHeaders, login } from '../libs/auth.js';
import { BASE_URL, K6_USER_EMAIL, K6_USER_PASSWORD, THRESHOLDS } from '../libs/config.js';

// ============================================================
// CONFIGURATION
// ============================================================

const DEVICE_IDS = (__ENV.DEVICE_IDS || '').split(',').filter(Boolean);
const SCOPE = __ENV.SCOPE || 'SHARED';

// ============================================================
// K6 OPTIONS
// ============================================================

export const options = {
  vus: 1,
  iterations: 1,

  thresholds: {
    ...THRESHOLDS.smoke,
    checks: ['rate>0.99'],
  },

  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
};

// ============================================================
// SETUP
// ============================================================

export function setup() {
  if (DEVICE_IDS.length === 0) {
    throw new Error('DEVICE_IDS is required. Run through run-k6-test.cjs.');
  }

  if (!K6_USER_EMAIL || !K6_USER_PASSWORD) {
    throw new Error('K6_USER_EMAIL and K6_USER_PASSWORD are required.');
  }

  const token = login(BASE_URL, K6_USER_EMAIL, K6_USER_PASSWORD);

  console.log(`Smoke test: 1 VU, 1 iteration, ${DEVICE_IDS.length} devices, user: ${K6_USER_EMAIL}`);

  return {
    token,
    deviceId: DEVICE_IDS[0],
  };
}

// ============================================================
// PAYLOADS
// ============================================================

function buildAttributePayload() {
  return {
    data: {
      'k6-smoke': {
        status: 'online',
        uptime: Math.floor(Date.now() / 1000),
        firmware: 'smoke-test',
      },
    },
  };
}

function buildTelemetryPayload() {
  return {
    data: {
      'k6-smoke': Math.floor(Date.now() / 1000),
    },
  };
}

// ============================================================
// MAIN TEST
// ============================================================

export default function (data) {
  const headers = authHeaders(data.token);
  const deviceId = data.deviceId;

  // ----------------------------------------------------------
  // ATTRIBUTE WRITE
  // ----------------------------------------------------------

  const attributeRes = http.post(
    `${BASE_URL}/attributes/${SCOPE}/devices/${deviceId}`,
    JSON.stringify(buildAttributePayload()),
    {
      headers,
      tags: {
        name: 'POST /attributes',
      },
    },
  );

  if (attributeRes.status >= 300) {
    console.error(`Attribute write failed: status=${attributeRes.status} body=${attributeRes.body}`);
  }

  check(attributeRes, {
    'attribute write 2xx': (r) => r.status >= 200 && r.status < 300,
  });

  // ----------------------------------------------------------
  // TELEMETRY WRITE
  // ----------------------------------------------------------

  const telemetryRes = http.post(`${BASE_URL}/telemetry/devices/${deviceId}`, JSON.stringify(buildTelemetryPayload()), {
    headers,
    tags: {
      name: 'POST /telemetry',
    },
  });

  if (telemetryRes.status >= 300) {
    console.error(`Telemetry write failed: status=${telemetryRes.status} body=${telemetryRes.body}`);
  }

  check(telemetryRes, {
    'telemetry write 2xx': (r) => r.status >= 200 && r.status < 300,
  });
}
