import { check } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';
import { Counter } from 'k6/metrics';

import { authHeaders, login } from '../libs/auth.js';
import { ADMIN_EMAIL, BASE_URL } from '../libs/config.js';

// ============================================================
// CONFIGURATION
// ============================================================

const DEVICE_IDS = (__ENV.DEVICE_IDS || '').split(',').filter(Boolean);

const TARGET_RATE = Number(__ENV.TARGET_RATE || 2500);
const DURATION = __ENV.DURATION || '10m';

const TELEMETRY_PERCENT = Number(__ENV.TELEMETRY_PERCENT || 90);
const ATTRIBUTE_PERCENT = 100 - TELEMETRY_PERCENT;

const TELEMETRY_METRIC_COUNT = Number(__ENV.TELEMETRY_METRIC_COUNT || 1);
const ATTRIBUTE_METRIC_COUNT = Math.max(1, Number(__ENV.ATTRIBUTE_METRIC_COUNT || 3));

const SCOPE = __ENV.SCOPE || 'SHARED';

// ============================================================
// CUSTOM METRICS
// ============================================================

const telemetryRequests = new Counter('telemetry_requests');
const attributeRequests = new Counter('attribute_requests');

// ============================================================
// VALIDATION
// ============================================================

if (!Number.isInteger(TELEMETRY_PERCENT) || TELEMETRY_PERCENT < 0 || TELEMETRY_PERCENT > 100) {
  throw new Error('TELEMETRY_PERCENT must be an integer between 0 and 100.');
}

if (!Number.isInteger(TARGET_RATE) || TARGET_RATE <= 0) {
  throw new Error('TARGET_RATE must be a positive integer.');
}

// ============================================================
// K6 OPTIONS
// ============================================================

export const options = {
  scenarios: {
    mixed_iot: {
      executor: 'constant-arrival-rate',
      rate: TARGET_RATE,
      timeUnit: '1s',
      duration: DURATION,

      preAllocatedVUs: Math.max(1000, Math.ceil(TARGET_RATE * 0.4)),
      maxVUs: Math.max(4000, Math.ceil(TARGET_RATE * 1.2)),
    },
  },

  thresholds: {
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

  const userEmail = __ENV.K6_USER_EMAIL;
  const password = __ENV.K6_USER_PASSWORD;

  if (!userEmail || !password || !ADMIN_EMAIL) {
    throw new Error('K6 user and admin credentials are required.');
  }

  // Telemetry uses normal K6 user.
  const telemetryToken = login(BASE_URL, userEmail, password);

  // Attribute uses admin, matching rest-attribute-write.js.
  const attributeToken = login(BASE_URL, ADMIN_EMAIL, password);

  console.log(
    `Mixed IoT load: ${TARGET_RATE} RPS for ${DURATION}, ` +
      `Telemetry: ${TELEMETRY_PERCENT}%, ` +
      `Attribute: ${ATTRIBUTE_PERCENT}%, ` +
      `${DEVICE_IDS.length} devices`,
  );

  return {
    telemetryToken,
    attributeToken,
    deviceIds: DEVICE_IDS,
  };
}

// ============================================================
// PAYLOADS
// ============================================================

function buildTelemetryPayload() {
  const data = {};

  for (let i = 0; i < TELEMETRY_METRIC_COUNT; i++) {
    data[`k6-metric-${i}`] = Math.floor(Date.now() / 1000);
  }

  return { data };
}

function buildAttributePayload(iteration) {
  const data = {};

  for (let i = 0; i < ATTRIBUTE_METRIC_COUNT; i++) {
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

  const isTelemetry = iteration % 100 < TELEMETRY_PERCENT;

  let res;

  if (isTelemetry) {
    telemetryRequests.add(1);

    res = http.post(`${BASE_URL}/telemetry/devices/${deviceId}`, JSON.stringify(buildTelemetryPayload()), {
      headers: authHeaders(data.telemetryToken),
      tags: {
        name: 'POST /telemetry',
        workload: 'telemetry',
      },
    });
    if (res.status > 300) console.log(res.body);

    check(res, {
      'telemetry 2xx': (r) => r.status >= 200 && r.status < 300,
    });
  } else {
    attributeRequests.add(1);

    res = http.post(
      `${BASE_URL}/attributes/${SCOPE}/devices/${deviceId}`,
      JSON.stringify(buildAttributePayload(iteration)),
      {
        headers: authHeaders(data.attributeToken),
        tags: {
          name: 'POST /attributes',
          workload: 'attribute',
        },
      },
    );
    if (res.status > 300) console.log(res.body);
    check(res, {
      'attribute 2xx': (r) => r.status >= 200 && r.status < 300,
    });
  }

  // Avoid flooding the console when the system is overloaded.
  if (res.status >= 300 && iteration < 20) {
    console.error(`workload=${isTelemetry ? 'telemetry' : 'attribute'} ` + `status=${res.status} body=${res.body}`);
  }
}
