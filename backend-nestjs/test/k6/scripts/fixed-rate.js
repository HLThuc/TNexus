import { check } from 'k6';
import http from 'k6/http';
import { authHeaders, login } from '../libs/auth.js';
import { BASE_URL, K6_USER_EMAIL, K6_USER_PASSWORD } from '../libs/config.js';

const RATE = +(__ENV.RATE || 500);
const DEVICE_IDS = (__ENV.DEVICE_IDS || '1,2,3,4,5,6,7,8,9,10').split(',');

export const options = {
  scenarios: {
    fixed: {
      // constant-arrival-rate: exact RPS for a fixed duration
      executor: 'constant-arrival-rate',
      rate: RATE,
      timeUnit: '1s',
      duration: '1m',
      preAllocatedVUs: 100,
      maxVUs: 2000,
    },
  },
  thresholds: { http_req_failed: ['rate<0.01'] },
};

export function setup() {
  return { token: login(BASE_URL, K6_USER_EMAIL, K6_USER_PASSWORD) };
}

export default function (data) {
  const headers = authHeaders(data.token);
  const deviceId = DEVICE_IDS[__VU % DEVICE_IDS.length];

  const res = http.post(
    `${BASE_URL}/telemetry/devices/${deviceId}`,
    JSON.stringify({ data: { temp: 25, humidity: 60, pressure: 1000, voltage: 220, current: 5 } }),
    { headers },
  );

  check(res, { '2xx': (r) => r.status >= 200 && r.status < 300 });
}
