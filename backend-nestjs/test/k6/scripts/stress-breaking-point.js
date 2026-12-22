import { check } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';
import { Counter } from 'k6/metrics';

import { authHeaders, login } from '../libs/auth.js';
import { ADMIN_EMAIL, BASE_URL } from '../libs/config.js';

const DEVICE_IDS = (__ENV.DEVICE_IDS || '').split(',').filter(Boolean);
const WRITE_TYPE = (__ENV.WRITE_TYPE || 'attributes').toLowerCase();
const ATTRIBUTE_SCOPE = __ENV.SCOPE || 'SHARED';
const LOAD_PROFILE = __ENV.LOAD_PROFILE || 'multiRecord';

if (!['telemetry', 'attributes'].includes(WRITE_TYPE)) {
  throw new Error('WRITE_TYPE must be telemetry or attributes.');
}

// ============================================================
// CONFIGURATION
// ============================================================

const FAILURE_THRESHOLD = 0.01; // 1%

// LOAD_PROFILE selects a rate schedule within the selected write type.
const LOAD_PROFILES = {
  telemetry: {
    singleRecord: {
      startRate: 3000,
      stages: [
        { duration: '45s', target: 3000 },
        { duration: '45s', target: 4000 },
        { duration: '45s', target: 4500 },
        { duration: '45s', target: 5000 },
        { duration: '45s', target: 5500 },
        { duration: '45s', target: 6000 },
        { duration: '45s', target: 6500 },
        { duration: '45s', target: 7000 },
        { name: 'rampdown', duration: '30s', target: 0 },
      ],
    },
    multiRecord: {
      startRate: 1500,
      stages: [
        { name: 'warmup', duration: '30s', target: 1500 },
        { duration: '2m', target: 1600 },
        { duration: '2m', target: 1700 },
        { duration: '2m', target: 1800 },
        { duration: '30s', target: 2000 },
        { name: 'rampdown', duration: '30s', target: 0 },
      ],
    },
  },
  attributes: {
    singleRecord: {
      startRate: 500,
      stages: [
        { name: 'warmup', duration: '30s', target: 500 },
        { duration: '45s', target: 1000 },
        { duration: '45s', target: 1500 },
        { duration: '45s', target: 2000 },
        { duration: '45s', target: 2500 },
        { duration: '30s', target: 0 },
      ],
    },
    multiRecord: {
      startRate: 500,
      stages: [
        { name: 'warmup', duration: '30s', target: 500 },
        { duration: '2m', target: 1000 },
        { duration: '2m', target: 1500 },
        { duration: '2m', target: 1800 },
        { duration: '30s', target: 2000 },
        { name: 'rampdown', duration: '30s', target: 0 },
      ],
    },
  },
};

const TestStage = LOAD_PROFILES[WRITE_TYPE]?.[LOAD_PROFILE];

if (!TestStage) {
  throw new Error(
    `LOAD_PROFILE must be one of: ${Object.keys(LOAD_PROFILES[WRITE_TYPE]).join(', ')} for ${WRITE_TYPE}.`,
  );
}

const K6_STAGES = TestStage.stages.map(({ duration, target }) => ({ duration, target }));

let elapsed = 0;
const STAGE_BOUNDS = TestStage.stages.map((stage) => {
  const duration = stage.duration.endsWith('m')
    ? Number(stage.duration.slice(0, -1)) * 60
    : Number(stage.duration.slice(0, -1));
  const bound = {
    name: stage.name || (stage.target === 0 ? 'rampdown' : String(stage.target)),
    start: elapsed,
    end: elapsed + duration,
    target: stage.target,
  };
  elapsed += duration;
  return bound;
});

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

      stages: K6_STAGES,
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

  console.log(
    `Breaking point test (${WRITE_TYPE} write): ${DEVICE_IDS.length} devices, ` +
      `${WRITE_TYPE === 'attributes' ? `scope: ${ATTRIBUTE_SCOPE}, ` : ''}user: ${email}`,
  );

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

  const telemetryData =
    LOAD_PROFILE === 'singleRecord'
      ? { temp: +(Math.random() * 100).toFixed(2) }
      : {
          temp: +(Math.random() * 100).toFixed(2),
          humidity: +(Math.random() * 100).toFixed(2),
          pressure: +(Math.random() * 1000).toFixed(2),
          voltage: +(220 + Math.random() * 10).toFixed(2),
          current: +(Math.random() * 10).toFixed(2),
        };

  const attributeData =
    LOAD_PROFILE === 'singleRecord'
      ? { status: iteration % 2 === 0 ? 'online' : 'offline' }
      : {
          status: iteration % 2 === 0 ? 'online' : 'offline',
          uptime: Math.floor(Date.now() / 1000),
          firmware: '1.2.3',
        };

  const payload =
    WRITE_TYPE === 'telemetry'
      ? { data: telemetryData }
      : { data: attributeData };

  const endpoint =
    WRITE_TYPE === 'telemetry'
      ? `${BASE_URL}/telemetry/devices/${deviceId}`
      : `${BASE_URL}/attributes/${ATTRIBUTE_SCOPE}/devices/${deviceId}`;
  const requestName = WRITE_TYPE === 'telemetry' ? 'POST /telemetry' : 'POST /attributes';
  const res = http.post(endpoint, JSON.stringify(payload), {
    headers,
    tags: {
      name: requestName,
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
    [`${WRITE_TYPE} 2xx`]: (r) => r.status >= 200 && r.status < 300,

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
    push(`NO DATA: No ${WRITE_TYPE} requests were recorded.`);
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
