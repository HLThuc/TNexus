import { check } from 'k6';
import http from 'k6/http';
import { authHeaders, login } from '../libs/auth.js';
import { ADMIN_EMAIL, ADMIN_PASSWORD, BASE_URL } from '../libs/config.js';

const DEVICE_IDS = (__ENV.DEVICE_IDS || '1,2,3,4,5,6,7,8,9,10').split(',');

export const options = {
  scenarios: {
    breaking_point: {
      // rate-based executor to control exact RPS regardless of latency
      executor: 'ramping-arrival-rate',
      startRate: 100, // start at 100 req/s
      timeUnit: '1s',
      preAllocatedVUs: 100,
      maxVUs: 2000,
      stages: [
        { duration: '1m', target: 500 }, // 100 -> 500 req/s
        { duration: '1m', target: 1000 }, // 500 -> 1000 req/s
        { duration: '1m', target: 2000 }, // 1000 -> 2000 req/s
        { duration: '1m', target: 3000 }, // 2000 -> 3000 req/s
        { duration: '1m', target: 5000 }, // 3000 -> 5000 req/s
        { duration: '1m', target: 5000 }, // hold 5000 req/s
        { duration: '30s', target: 0 }, // ramp down
      ],
    },
  },
  thresholds: {
    // Do not fail the test on errors; only log metrics to find breaking point
    http_req_failed: ['rate<1'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)', 'p(99.9)'],
};

export function setup() {
  const token = login(BASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD);
  console.log(`Breaking point test: ${DEVICE_IDS.length} devices, ramp 100 -> 5000 req/s`);
  return { token };
}

export default function (data) {
  const headers = authHeaders(data.token);
  const deviceId = DEVICE_IDS[__VU % DEVICE_IDS.length];

  const payload = {
    data: {
      temp: +(Math.random() * 100).toFixed(2),
      humidity: +(Math.random() * 100).toFixed(2),
      pressure: +(Math.random() * 1000).toFixed(2),
      voltage: +(220 + Math.random() * 10).toFixed(2),
      current: +(Math.random() * 10).toFixed(2),
    },
  };

  const res = http.post(`${BASE_URL}/telemetry/devices/${deviceId}`, JSON.stringify(payload), {
    headers,
    tags: { name: 'POST /telemetry' },
  });

  check(res, {
    'telemetry 2xx': (r) => r.status >= 200 && r.status < 300,
    'not 429': (r) => r.status !== 429,
    'not 500': (r) => r.status < 500,
  });

  // Log non-2xx responses to see rejection reason
  if (res.status >= 300) {
    console.log(`[${res.status}] ${res.body.substring(0, 200)}`);
  }
}
