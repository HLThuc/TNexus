import { check, sleep } from 'k6';
import http from 'k6/http';
import { authHeaders, login } from '../libs/auth.js';
import { BASE_URL, K6_USER_EMAIL, K6_USER_PASSWORD, THRESHOLDS } from '../libs/config.js';

export const options = {
  vus: 1,
  duration: '10s',
  thresholds: THRESHOLDS.smoke,
};

export function setup() {
  const token = login(BASE_URL, K6_USER_EMAIL, K6_USER_PASSWORD);
  return { token };
}

export default function (data) {
  const headers = authHeaders(data.token);

  const meRes = http.get(`${BASE_URL}/users/me`, { headers, tags: { name: 'GET /users/me' } });
  check(meRes, { 'me 2xx': (r) => r.status >= 200 && r.status < 300 });

  const devicesRes = http.get(`${BASE_URL}/devices`, { headers, tags: { name: 'GET /devices' } });
  check(devicesRes, { 'devices 2xx': (r) => r.status >= 200 && r.status < 300 });

  sleep(1);
}
