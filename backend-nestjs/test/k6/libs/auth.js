import http from 'k6/http';

export function login(baseUrl, email, password) {
  const res = http.post(`${baseUrl}/auth/login`, JSON.stringify({ email, password }), {
    headers: { 'Content-Type': 'application/json' },
    tags: { name: 'login' },
  });

  // Accept any 2xx (NestJS returns 201 for POST by default)
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Login failed: ${res.status} ${res.body}`);
  }

  return res.json('accessToken');
}

export function authHeaders(token) {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}
