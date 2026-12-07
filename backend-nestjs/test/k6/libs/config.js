export const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000/api/v1';

// MQTT config (dùng cho mqtt-telemetry.js)
export const MQTT_BROKER = __ENV.MQTT_BROKER || 'localhost:1883';
export const DEVICE_TOKEN = __ENV.DEVICE_TOKEN || '';

// Auth
export const ADMIN_EMAIL = __ENV.ADMIN_EMAIL || 'admin@example.com';
export const ADMIN_PASSWORD = __ENV.ADMIN_PASSWORD || 'admin1234';

// Shared thresholds
export const THRESHOLDS = {
  smoke: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.01'],
  },
  write: {
    http_req_duration: ['p(95)<800', 'p(99)<1500'],
    http_req_failed: ['rate<0.02'],
  },
  mixed: {
    http_req_duration: ['p(95)<1000'],
    http_req_failed: ['rate<0.02'],
  },
};
