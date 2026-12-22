import { check, sleep } from 'k6';
import exec from 'k6/execution';
import { Counter, Rate, Trend } from 'k6/metrics';
import mqtt from 'k6/x/mqtt';
import { MQTT_BROKER } from '../libs/config.js';

const DEVICE_TOKENS = (__ENV.DEVICE_TOKENS || '').split(',').filter(Boolean);

const DEVICE_COUNT = Number(__ENV.DEVICE_COUNT || DEVICE_TOKENS.length);
const TARGET_RATE = Number(__ENV.TARGET_RATE || 3000);
const DURATION = __ENV.DURATION || '10m';
const CONNECT_RAMP_SECONDS = Number(__ENV.CONNECT_RAMP_SECONDS || 60);
const CONNECT_TIMEOUT_MS = 30000;

const publishDuration = new Trend('mqtt_publish_duration', true);
const publishSuccess = new Rate('mqtt_publish_success');
const publishFailures = new Counter('mqtt_publish_failures');
const connectionErrors = new Counter('mqtt_connection_errors');
const connectedDevices = new Counter('mqtt_connected_devices');
const reconnectCount = new Counter('mqtt_reconnects');

function parseDurationMs(value) {
  const regex = /(\d+(?:\.\d+)?)(ms|s|m|h)/g;
  let match;
  let total = 0;
  let consumed = 0;

  while ((match = regex.exec(value)) !== null) {
    consumed += match[0].length;

    const amount = Number(match[1]);
    const unit = match[2];

    total +=
      amount *
      {
        ms: 1,
        s: 1000,
        m: 60000,
        h: 3600000,
      }[unit];
  }

  if (!total || consumed !== value.length) {
    throw new Error(`Invalid duration: ${value}`);
  }

  return total;
}

const TEST_DURATION_MS = parseDurationMs(DURATION);

// Global target rate distributed evenly across all devices.
const PUBLISH_INTERVAL_MS = (DEVICE_COUNT / TARGET_RATE) * 1000;

// Spread initial connections across the configured ramp period.
const MAX_DURATION_SECONDS = Math.ceil(CONNECT_RAMP_SECONDS + TEST_DURATION_MS / 1000 + CONNECT_TIMEOUT_MS / 1000 + 30);

export const options = {
  scenarios: {
    mqtt_telemetry: {
      executor: 'per-vu-iterations',
      vus: DEVICE_COUNT,
      iterations: 1,
      maxDuration: `${MAX_DURATION_SECONDS}s`,
    },
  },

  thresholds: {
    checks: ['rate>0.99'],
    dropped_iterations: ['count<100'],
    mqtt_publish_duration: ['p(95)<100'],
    mqtt_publish_success: ['rate>0.99'],
    mqtt_publish_failures: ['count<1'],
  },

  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)', 'p(99.9)'],
};

export function setup() {
  if (DEVICE_TOKENS.length === 0) {
    throw new Error('DEVICE_TOKENS is required.');
  }

  if (DEVICE_COUNT > DEVICE_TOKENS.length) {
    throw new Error(`DEVICE_COUNT (${DEVICE_COUNT}) exceeds available tokens (${DEVICE_TOKENS.length}).`);
  }

  if (DEVICE_COUNT <= 0 || TARGET_RATE <= 0) {
    throw new Error('DEVICE_COUNT and TARGET_RATE must be positive.');
  }

  console.log(`
MQTT Persistent Connection Load Test
-------------------------------------
Devices:          ${DEVICE_COUNT}
Target rate:      ${TARGET_RATE} messages/s
Publish interval: ${PUBLISH_INTERVAL_MS.toFixed(0)}ms/device
Connect ramp:     ${CONNECT_RAMP_SECONDS}s
Duration:         ${DURATION}
Broker:           ${MQTT_BROKER}
`);

  return { deviceTokens: DEVICE_TOKENS };
}

function generatePayload() {
  return JSON.stringify({
    temp: +(Math.random() * 100).toFixed(2),
    humidity: +(Math.random() * 100).toFixed(2),
  });
}

export default function (data) {
  const deviceIndex = exec.vu.idInTest - 1;
  const deviceToken = data.deviceTokens[deviceIndex];

  // Stagger connection establishment.
  const connectionDelay = (deviceIndex / Math.max(DEVICE_COUNT - 1, 1)) * CONNECT_RAMP_SECONDS;

  sleep(connectionDelay);

  const client = new mqtt.Client({
    client_id: deviceToken,
    username: deviceToken,
    password: '1',
  });

  let publishTimer;
  let stopTimer;
  let started = false;
  let stopping = false;
  let stopped = false;
  let publishInFlight = false;

  function stopClient() {
    if (stopping || stopped) return;

    stopping = true;

    if (publishTimer) clearTimeout(publishTimer);
    if (stopTimer) clearTimeout(stopTimer);

    if (!publishInFlight) {
      stopped = true;
      client.end();
    }
  }

  async function publishTelemetry() {
    if (stopping || stopped || publishInFlight || !client.connected) return;

    publishInFlight = true;
    const payload = generatePayload();
    const start = Date.now();

    try {
      // QoS 1: wait for broker acknowledgement (PUBACK).
      await client.publishAsync(`v1/devices/${deviceToken}/telemetry`, payload, { qos: 1 });

      const duration = Date.now() - start;

      publishDuration.add(duration);
      publishSuccess.add(true);

      check(duration, {
        'PUBACK < 100ms': (d) => d < 100,
      });
    } catch (error) {
      publishSuccess.add(false);
      publishFailures.add(1);
    } finally {
      publishInFlight = false;
    }

    if (stopping) {
      stopped = true;
      client.end();
      return;
    }

    // Schedule next message only after previous publish completes.
    if (!stopped && client.connected) {
      publishTimer = setTimeout(publishTelemetry, PUBLISH_INTERVAL_MS);
    }
  }

  client.on('connect', () => {
    // Do not create duplicate publishing loops.
    if (started) return;

    started = true;
    connectedDevices.add(1);

    // Keep this connection for the entire test duration.
    stopTimer = setTimeout(stopClient, TEST_DURATION_MS);

    // Spread initial publishes across one global rate interval.
    const initialDelay = deviceIndex * (1000 / TARGET_RATE);

    publishTimer = setTimeout(publishTelemetry, initialDelay);
  });

  client.on('reconnect', () => {
    reconnectCount.add(1);
  });

  client.on('error', (error) => {
    connectionErrors.add(1);

    console.error(`[MQTT ERROR] vu=${exec.vu.idInTest} device=${deviceToken} error=${error.message}`);

    stopClient();
  });

  client.on('end', () => {
    stopped = true;
  });

  if (!deviceToken) {
    throw new Error(`Missing token for VU ${exec.vu.idInTest}`);
  }

  client.connect(`mqtt://${MQTT_BROKER}`, {
    qos: 1,
    keepalive: 60,
    connect_timeout: CONNECT_TIMEOUT_MS,
    clean_session: true,
  });
}
