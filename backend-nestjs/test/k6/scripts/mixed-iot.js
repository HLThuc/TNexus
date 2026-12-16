import { check } from 'k6';
import http from 'k6/http';
import { authHeaders, login } from '../libs/auth.js';
import { BASE_URL, K6_USER_EMAIL, K6_USER_PASSWORD, THRESHOLDS } from '../libs/config.js';

const DEVICE_IDS = (__ENV.DEVICE_IDS || '1,2,3,4,5,6,7,8,9,10').split(',');

export const options = {
  scenarios: {
    // 80% VUs: telemetry writes (heavy write path)
    telemetry: {
      executor: 'constant-vus',
      vus: 80,
      duration: '2m',
      exec: 'writeTelemetry',
    },
    // 15% VUs: attribute writes
    attributes: {
      executor: 'constant-vus',
      vus: 15,
      duration: '2m',
      exec: 'writeAttribute',
    },
    // 5% VUs: dashboard reads (light read)
    dashboard_read: {
      executor: 'constant-vus',
      vus: 5,
      duration: '2m',
      exec: 'readDashboard',
    },
  },
  thresholds: {
    ...THRESHOLDS.mixed,
    'http_req_duration{scenario:telemetry}': ['p(95)<800'],
    'http_req_duration{scenario:attributes}': ['p(95)<500'],
    'http_req_duration{scenario:dashboard_read}': ['p(95)<300'],
  },
};

export function setup() {
  const token = login(BASE_URL, K6_USER_EMAIL, K6_USER_PASSWORD);
  return { token };
}

function getDeviceId() {
  return DEVICE_IDS[__VU % DEVICE_IDS.length];
}

export function writeTelemetry(data) {
  const headers = authHeaders(data.token);
  const res = http.post(
    `${BASE_URL}/telemetry/devices/${getDeviceId()}`,
    JSON.stringify({
      data: {
        temp: +(Math.random() * 100).toFixed(2),
        humidity: +(Math.random() * 100).toFixed(2),
        pressure: +(Math.random() * 1000).toFixed(2),
      },
    }),
    { headers, tags: { scenario: 'telemetry' } },
  );
  check(res, { 'telemetry 2xx': (r) => r.status < 300 });
}

export function writeAttribute(data) {
  const headers = authHeaders(data.token);
  const res = http.post(
    `${BASE_URL}/attributes/SHARED/devices/${getDeviceId()}`,
    JSON.stringify({
      data: {
        status: 'online',
        uptime: Math.floor(Date.now() / 1000),
      },
    }),
    { headers, tags: { scenario: 'attributes' } },
  );
  check(res, { 'attribute 2xx': (r) => r.status < 300 });
}

export function readDashboard(data) {
  const headers = authHeaders(data.token);
  const res = http.get(`${BASE_URL}/telemetry/devices/${getDeviceId()}/latest`, {
    headers,
    tags: { scenario: 'dashboard_read' },
  });
  check(res, { 'read 200': (r) => r.status === 200 });
}
