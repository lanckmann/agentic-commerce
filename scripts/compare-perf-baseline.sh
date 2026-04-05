#!/bin/bash
# ─────────────────────────────────────────────────────────────
# Performance Baseline Comparison
# Compares k6 test results against the stored baseline and
# flags regressions exceeding the configured threshold.
# ─────────────────────────────────────────────────────────────

set -euo pipefail

BASELINE_FILE="${1:-tests/performance/baselines/baseline-v1.json}"
RESULTS_FILE="${2:-tests/performance/reports/latest-results.json}"
THRESHOLD="${REGRESSION_THRESHOLD:-10}"

if [[ ! -f "$BASELINE_FILE" ]]; then
  echo "ERROR: Baseline file not found: $BASELINE_FILE"
  exit 1
fi

if [[ ! -f "$RESULTS_FILE" ]]; then
  echo "WARNING: Results file not found: $RESULTS_FILE"
  echo "Run k6 tests first: k6 run --out json=tests/performance/reports/latest-results.json tests/performance/load.test.js"
  exit 0
fi

echo "=== Performance Baseline Comparison ==="
echo "Baseline: $BASELINE_FILE"
echo "Results:  $RESULTS_FILE"
echo "Threshold: ${THRESHOLD}% regression"
echo ""

REGRESSIONS=0

# Compare key metrics using Node.js for JSON parsing
node -e "
const fs = require('fs');
const baseline = JSON.parse(fs.readFileSync('$BASELINE_FILE', 'utf-8'));
const threshold = $THRESHOLD;

// Parse k6 JSON output (line-delimited JSON)
const lines = fs.readFileSync('$RESULTS_FILE', 'utf-8').trim().split('\n');
const metrics = {};

for (const line of lines) {
  try {
    const entry = JSON.parse(line);
    if (entry.type === 'Point' && entry.metric === 'http_req_duration') {
      const name = entry.data?.tags?.name || 'unknown';
      if (!metrics[name]) metrics[name] = [];
      metrics[name].push(entry.data.value);
    }
  } catch {}
}

let regressions = 0;
const results = [];

for (const [endpoint, config] of Object.entries(baseline.thresholds)) {
  const endpointName = endpoint.replace(/_/g, ' ');
  const values = metrics[endpointName] || [];

  if (values.length === 0) {
    results.push({ endpoint: endpointName, status: 'SKIP', reason: 'No data' });
    continue;
  }

  values.sort((a, b) => a - b);
  const p95Index = Math.floor(values.length * 0.95);
  const p99Index = Math.floor(values.length * 0.99);
  const p95 = values[p95Index] || 0;
  const p99 = values[p99Index] || 0;

  const baseP95 = config.p95_ms;
  const baseP99 = config.p99_ms;

  const p95Regression = ((p95 - baseP95) / baseP95) * 100;
  const p99Regression = ((p99 - baseP99) / baseP99) * 100;

  if (p95Regression > threshold) {
    results.push({
      endpoint: endpointName,
      status: 'FAIL',
      metric: 'p95',
      baseline: baseP95 + 'ms',
      actual: Math.round(p95) + 'ms',
      regression: '+' + p95Regression.toFixed(1) + '%'
    });
    regressions++;
  } else if (p99Regression > threshold) {
    results.push({
      endpoint: endpointName,
      status: 'WARN',
      metric: 'p99',
      baseline: baseP99 + 'ms',
      actual: Math.round(p99) + 'ms',
      regression: '+' + p99Regression.toFixed(1) + '%'
    });
  } else {
    results.push({
      endpoint: endpointName,
      status: 'PASS',
      p95: Math.round(p95) + 'ms',
      p99: Math.round(p99) + 'ms'
    });
  }
}

// Print results
for (const r of results) {
  if (r.status === 'FAIL') {
    console.log('[FAIL] ' + r.endpoint + ': ' + r.metric + ' = ' + r.actual + ' (baseline ' + r.baseline + ', ' + r.regression + ')');
  } else if (r.status === 'WARN') {
    console.log('[WARN] ' + r.endpoint + ': ' + r.metric + ' = ' + r.actual + ' (baseline ' + r.baseline + ', ' + r.regression + ')');
  } else if (r.status === 'SKIP') {
    console.log('[SKIP] ' + r.endpoint + ': ' + r.reason);
  } else {
    console.log('[PASS] ' + r.endpoint + ': p95=' + r.p95 + ', p99=' + r.p99);
  }
}

console.log('');
if (regressions > 0) {
  console.log('RESULT: ' + regressions + ' regression(s) detected exceeding ' + threshold + '% threshold');
  process.exit(1);
} else {
  console.log('RESULT: All endpoints within baseline thresholds');
}
"

exit $?
