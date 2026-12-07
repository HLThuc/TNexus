import { check } from 'k6';
import mqtt from 'k6/x/mqtt';
import { DEVICE_TOKEN, MQTT_BROKER } from '../libs/config.js';

export const options = {
  scenarios: {
    mqtt_telemetry: {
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
  thresholds: {
    mqtt_publish_duration: ['p(95)<100'],
  },
};

export default function () {
  const client = new mqtt.Client({
    brokers: [MQTT_BROKER],
    clientId: `k6-device-${__VU}-${__ITER}`,
    username: DEVICE_TOKEN,
    password: '1',
    qos: 1,
  });

  const topic = `v1/devices/${DEVICE_TOKEN}/telemetry`;
  const payload = JSON.stringify({
    temp: +(Math.random() * 100).toFixed(2),
    humidity: +(Math.random() * 100).toFixed(2),
    pressure: +(Math.random() * 1000).toFixed(2),
  });

  const start = Date.now();
  client.publish(topic, payload);
  const duration = Date.now() - start;

  check(duration, { 'publish < 100ms': (d) => d < 100 });

  client.end();
}
