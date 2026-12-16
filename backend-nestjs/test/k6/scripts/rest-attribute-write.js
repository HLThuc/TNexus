import { check } from 'k6';
import http from 'k6/http';
import { authHeaders, login } from '../libs/auth.js';
import { BASE_URL, K6_USER_EMAIL, K6_USER_PASSWORD, THRESHOLDS } from '../libs/config.js';

export const options = {
  vus: 50,
  duration: '1m',
  thresholds: THRESHOLDS.write,
};

export function setup() {
  const token = login(BASE_URL, K6_USER_EMAIL, K6_USER_PASSWORD);
  return { token, deviceId: __ENV.DEVICE_ID || '1' };
}

export default function (data) {
  const headers = authHeaders(data.token);

  const payload = {
    data: {
      status: 'online',
      uptime: Math.floor(Date.now() / 1000),
      firmware: '1.2.3',
    },
  };

  const res = http.post(`${BASE_URL}/attributes/SHARED/devices/${data.deviceId}`, JSON.stringify(payload), {
    headers,
    tags: { name: 'POST /attributes/SHARED' },
  });

  check(res, {
    'attribute 2xx': (r) => r.status >= 200 && r.status < 300,
  });
}
