import { check } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';
import { Counter } from 'k6/metrics';

import { authHeaders, login } from '../libs/auth.js';
import { ADMIN_EMAIL, BASE_URL } from '../libs/config.js';

const DEVICE_IDS = (__ENV.DEVICE_IDS || '').split(',').filter(Boolean);

// ============================================================
// CONFIGURATION
// ============================================================

const FAILURE_THRESHOLD = 0.01; // 1%

const targetTest = {
  singleRecord: {
    startRate: 3000,
    STAGE_BOUNDS: [
      { name: '3000', start: 0, end: 45, target: 3000 },
      { name: '4000', start: 45, end: 90, target: 4000 },
      { name: '4500', start: 90, end: 135, target: 4500 },
      { name: '5000', start: 135, end: 180, target: 5000 },
      { name: '5500', start: 180, end: 225, target: 5500 },
      { name: '6000', start: 225, end: 270, target: 6000 },
      { name: '6500', start: 270, end: 315, target: 6500 },
      { name: '7000', start: 315, end: 360, target: 7000 },
      { name: 'rampdown', start: 360, end: 390, target: 0 },
    ],
    stages: [
      { duration: '45s', target: 3000 },
      { duration: '45s', target: 4000 },
      { duration: '45s', target: 4500 },
      { duration: '45s', target: 5000 },
      { duration: '45s', target: 5500 },
      { duration: '45s', target: 6000 },
      { duration: '45s', target: 6500 },
      { duration: '45s', target: 7000 },
      { duration: '30s', target: 0 },
    ],
  },
  multiRecord: {
    startRate: 1500,
    STAGE_BOUNDS: [
      { name: 'warmup', start: 0, end: 30, target: 1500 },
      { name: '1600', start: 30, end: 150, target: 1600 },
      { name: '1700', start: 150, end: 270, target: 1700 },
      { name: '1800', start: 270, end: 390, target: 1800 },
      { name: '2000', start: 390, end: 420, target: 2000 },
      { name: 'rampdown', start: 420, end: 450, target: 0 },
    ],
    stages: [
      { duration: '30s', target: 1500 },
      { duration: '2m', target: 1600 },
      { duration: '2m', target: 1700 },
      { duration: '2m', target: 1800 },
      { duration: '30s', target: 2000 },
      { duration: '30s', target: 0 },
    ],
  },
};

const TestStage = targetTest['multiRecord'];

const STAGE_BOUNDS = TestStage.STAGE_BOUNDS;

const STATUS_CODES = [
  200, 201, 202, 204, 301, 302, 304, 400, 401, 403, 404, 405, 409, 422, 429, 500, 501, 502, 503, 504,
];

// ============================================================
// CUSTOM METRICS
// ============================================================

// Separate metrics for each stage.
// Avoid parsing tagged metric names in handleSummary().

const stageMetrics = {};

for (const stage of STAGE_BOUNDS) {
  const metrics = {
    total: new Counter(`stage_${stage.name}_total`),
    failed: new Counter(`stage_${stage.name}_failed`),
    status: {},
  };

  for (const status of STATUS_CODES) {
    metrics.status[status] = new Counter(`stage_${stage.name}_status_${status}`);
  }

  metrics.status.other = new Counter(`stage_${stage.name}_status_other`);

  stageMetrics[stage.name] = metrics;
}

// ============================================================
// K6 OPTIONS
// ============================================================

export const options = {
  scenarios: {
    breaking_point: {
      executor: 'ramping-arrival-rate',

      startRate: TestStage.startRate,
      timeUnit: '1s',

      preAllocatedVUs: 2000,
      maxVUs: 10000,

      stages: TestStage.stages,
    },
  },

  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)', 'p(99.9)'],
};

// ============================================================
// SETUP
// ============================================================

export function setup() {
  if (DEVICE_IDS.length === 0) {
    throw new Error('DEVICE_IDS is required. Run through run-breaking-point.cjs.');
  }

  const email = ADMIN_EMAIL; //__ENV.K6_USER_EMAIL;
  const password = __ENV.K6_USER_PASSWORD;

  if (!email || !password) {
    throw new Error('Normal user credentials are required.');
  }

  const token = login(BASE_URL, email, password);

  console.log(`Breaking point test: ${DEVICE_IDS.length} devices, user: ${email}`);

  return {
    token,
    deviceIds: DEVICE_IDS,
    startTime: Date.now(),
  };
}

// ============================================================
// STAGE DETECTION
// ============================================================

function getStage(startTime) {
  const elapsed = (Date.now() - startTime) / 1000;

  const stage = STAGE_BOUNDS.find((bound) => elapsed >= bound.start && elapsed < bound.end);

  return stage ? stage.name : null;
}

// ============================================================
// MAIN TEST
// ============================================================

export default function (data) {
  // Select stage BEFORE sending the request.
  // This prevents slow responses from being assigned
  // to the next stage.

  const stage = getStage(data.startTime);

  if (!stage) {
    return;
  }

  const headers = authHeaders(data.token);

  const iteration = exec.scenario.iterationInTest;

  const deviceIndex = iteration % data.deviceIds.length;
  const deviceId = data.deviceIds[deviceIndex];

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
    tags: {
      name: 'POST /telemetry',
    },
  });

  // ----------------------------------------------------------
  // STAGE METRICS
  // ----------------------------------------------------------

  const metrics = stageMetrics[stage];

  metrics.total.add(1);

  const status = res.status;

  if (status < 200 || status >= 300) {
    metrics.failed.add(1);
  }

  if (metrics.status[status]) {
    metrics.status[status].add(1);
  } else {
    metrics.status.other.add(1);
  }

  // ----------------------------------------------------------
  // CHECKS
  // ----------------------------------------------------------

  check(res, {
    'telemetry 2xx': (r) => r.status >= 200 && r.status < 300,

    'not 429': (r) => r.status !== 429,

    'not 500': (r) => r.status < 500,
  });
}

// ============================================================
// SUMMARY HELPERS
// ============================================================

function getMetricCount(data, name) {
  const metric = data.metrics[name];

  if (!metric || !metric.values) {
    return 0;
  }

  return metric.values.count || 0;
}

function formatNumber(value) {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function formatPercent(value) {
  return `${(value * 100).toFixed(2)}%`;
}

// ============================================================
// BREAKING POINT ANALYSIS
// ============================================================

export function handleSummary(data) {
  const lines = [];

  const push = (line = '') => lines.push(line);

  push('');
  push('==============================================================');
  push('                  BREAKING POINT ANALYSIS');
  push('==============================================================');
  push('');

  push(
    'Stage'.padEnd(12) +
      'Target RPS'.padEnd(13) +
      'Requests'.padEnd(13) +
      'Actual RPS'.padEnd(13) +
      'Failed'.padEnd(11) +
      'Fail %',
  );

  push('-'.repeat(75));

  let breakingPoint = null;
  let hasData = false;

  const stageResults = [];

  for (const bound of STAGE_BOUNDS) {
    const metrics = stageMetrics[bound.name];

    const total = getMetricCount(data, `stage_${bound.name}_total`);

    const failed = getMetricCount(data, `stage_${bound.name}_failed`);

    if (total === 0) {
      stageResults.push({
        bound,
        total: 0,
        failed: 0,
        failRate: 0,
        actualRps: 0,
        statuses: {},
      });

      push(
        bound.name.padEnd(12) +
          formatNumber(bound.target).padEnd(13) +
          '0'.padEnd(13) +
          '0'.padEnd(13) +
          '0'.padEnd(11) +
          'N/A',
      );

      continue;
    }

    hasData = true;

    const duration = bound.end - bound.start;
    const actualRps = total / duration;
    const failRate = failed / total;

    const statuses = {};

    for (const status of STATUS_CODES) {
      const count = getMetricCount(data, `stage_${bound.name}_status_${status}`);

      if (count > 0) {
        statuses[status] = count;
      }
    }

    const other = getMetricCount(data, `stage_${bound.name}_status_other`);

    if (other > 0) {
      statuses.other = other;
    }

    stageResults.push({
      bound,
      total,
      failed,
      failRate,
      actualRps,
      statuses,
    });

    push(
      bound.name.padEnd(12) +
        formatNumber(bound.target).padEnd(13) +
        formatNumber(total).padEnd(13) +
        formatNumber(actualRps).padEnd(13) +
        formatNumber(failed).padEnd(11) +
        formatPercent(failRate),
    );

    // Breaking point:
    // First non-rampdown stage exceeding failure threshold.

    if (!breakingPoint && bound.name !== 'rampdown' && failRate > FAILURE_THRESHOLD) {
      breakingPoint = {
        stage: bound.name,
        target: bound.target,
        actualRps,
        failRate,
        total,
        failed,
      };
    }
  }

  push('');
  push('--------------------------------------------------------------');
  push('HTTP STATUS DISTRIBUTION');
  push('--------------------------------------------------------------');

  for (const result of stageResults) {
    if (result.total === 0) {
      continue;
    }

    const statusText = Object.entries(result.statuses)
      .sort((a, b) => b[1] - a[1])
      .map(([status, count]) => `${status}: ${formatNumber(count)}`)
      .join(' | ');

    push(`${result.bound.name.padEnd(12)} ${statusText}`);
  }

  // ----------------------------------------------------------
  // LOAD GENERATOR ANALYSIS
  // ----------------------------------------------------------

  push('');
  push('--------------------------------------------------------------');
  push('LOAD GENERATOR ANALYSIS');
  push('--------------------------------------------------------------');

  const droppedIterations = getMetricCount(data, 'dropped_iterations');

  const iterations = getMetricCount(data, 'iterations');

  const httpRequests = getMetricCount(data, 'http_reqs');

  const maxVUs = getMetricCount(data, 'vus_max');

  push(`Total HTTP requests       : ${formatNumber(httpRequests)}`);
  push(`Total iterations          : ${formatNumber(iterations)}`);
  push(`Dropped iterations        : ${formatNumber(droppedIterations)}`);
  push(`Maximum VUs reached       : ${formatNumber(maxVUs)}`);

  if (droppedIterations > 0) {
    push('');
    push('WARNING: k6 could not start all scheduled iterations.');
    push('The load generator may be saturated or maxVUs may be insufficient.');
  }

  // ----------------------------------------------------------
  // FINAL BREAKING POINT
  // ----------------------------------------------------------

  push('');
  push('==============================================================');
  push('                    BREAKING POINT');
  push('==============================================================');

  if (!hasData) {
    push('NO DATA: No telemetry requests were recorded.');
  } else if (breakingPoint) {
    push('');
    push(`BREAKING STAGE : ${breakingPoint.stage} RPS`);
    push(`Target RPS     : ${formatNumber(breakingPoint.target)}`);
    push(`Actual RPS     : ${formatNumber(breakingPoint.actualRps)}`);
    push(`Total requests : ${formatNumber(breakingPoint.total)}`);
    push(`Failed requests: ${formatNumber(breakingPoint.failed)}`);
    push(`Failure rate   : ${formatPercent(breakingPoint.failRate)}`);
    push(`Threshold      : ${formatPercent(FAILURE_THRESHOLD)}`);

    push('');
    push(`System starts breaking at the ${breakingPoint.stage} RPS stage.`);
  } else {
    push('');
    push('NO BREAKING POINT DETECTED.');
    push('All measured stages stayed within the failure threshold.');
  }

  if (droppedIterations > 0) {
    push('');
    push('IMPORTANT: Results are affected by dropped iterations.');
    push('Do not treat the target RPS as the actual backend throughput.');
  }

  push('');
  push('==============================================================');
  push('');

  return {
    stdout: lines.join('\n'),
  };
}
