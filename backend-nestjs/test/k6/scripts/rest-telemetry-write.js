import { check } from 'k6';
import http from 'k6/http';
import { authHeaders, login } from '../libs/auth.js';
import { BASE_URL, K6_USER_EMAIL, K6_USER_PASSWORD, THRESHOLDS } from '../libs/config.js';

// Comma-separated device IDs (create manually before running)
const DEVICE_IDS = (__ENV.DEVICE_IDS || '1,2,3,4,5,6,7,8,9,10').split(',');

export const options = {
  scenarios: {
    telemetry_write: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 50 },
        { duration: '1m', target: 100 },
        { duration: '30s', target: 200 },
        { duration: '30s', target: 0 },
      ],
    },
  },
  thresholds: THRESHOLDS.write,
};

export function setup() {
  const token = login(BASE_URL, K6_USER_EMAIL, K6_USER_PASSWORD);
  console.log(`Using ${DEVICE_IDS.length} devices: ${DEVICE_IDS.join(',')}`);
  return { token };
}

export default function (data) {
  const headers = authHeaders(data.token);

  // Rotate device by VU index to avoid same-ms collisions on a single device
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
  if (res.status >= 300 && __ITER % 1000 === 0) {
    console.log(`[${res.status}] ${res.body.substring(0, 300)}`);
  }

  check(res, {
    'telemetry 2xx': (r) => r.status >= 200 && r.status < 300,
  });
}
