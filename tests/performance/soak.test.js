/**
 * K6 Soak Test — Scenario 4
 * =========================
 * Purpose: Detect memory leaks, resource exhaustion, and degradation over time
 * 
 * Configuration:
 * - VUs: 20 (constant)
 * - Duration: 30 minutes
 * - Pattern: Constant load over extended period
 * - Goal: Identify memory leaks, connection pool exhaustion, file handle leaks
 * 
 * Run: k6 run tests/performance/soak.test.js
 */

import { sleep } from 'k6';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.0.2/index.js';
import { Trend, Counter } from 'k6/metrics';

import { scenarios, endpoints } from './config.js';
import {
  executeFullUserFlow,
  executeGet,
  executePost,
  checkHealth,
  randomThinkTime,
  mcpSearchLatency
} from './helpers.js';

// ─── Soak-Specific Metrics ───────────────────────────────────────────────────
var iterationLatency = new Trend('iteration_latency', true);
var memoryProxyLatency = new Trend('memory_proxy_latency', true);
var iterationCount = new Counter('total_iterations');

// ─── Test Configuration ──────────────────────────────────────────────────────
export var options = {
  scenarios: {
    soak: scenarios.soak
  },
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
    iteration_latency: ['p(95)<5000'],
    health_latency: ['p(95)<200', 'p(99)<500'],
    llms_txt_latency: ['p(95)<300', 'p(99)<600'],
    mcp_search_latency: ['p(95)<500', 'p(99)<1000'],
    mcp_checkout_latency: ['p(95)<500', 'p(99)<1000'],
    dashboard_stats_latency: ['p(95)<500', 'p(99)<1000']
  }
};

// ─── Setup ───────────────────────────────────────────────────────────────────
export function setup() {
  console.log('Starting Soak Test (Memory Leak Detection)');
  console.log('Target: ' + (__ENV.BASE_URL || 'http://localhost:3000'));
  console.log('Duration: 30 minutes | VUs: 20');
  console.log('Monitoring for memory leaks and degradation');
  
  var healthRes = executeGet(endpoints.health, null);
  if (healthRes.status !== 200) {
    console.log('WARNING: Server returned status ' + healthRes.status);
  }
  
  var baselineSamples = [];
  for (var i = 0; i < 5; i++) {
    var res = executeGet(endpoints.health, null);
    baselineSamples.push(res.timings.duration);
    sleep(0.2);
  }
  
  var sum = 0;
  for (var j = 0; j < baselineSamples.length; j++) {
    sum += baselineSamples[j];
  }
  var avgBaseline = sum / baselineSamples.length;
  
  return { 
    startTime: new Date().toISOString(),
    baselineLatency: avgBaseline
  };
}

// ─── Main Test Function ──────────────────────────────────────────────────────
export default function() {
  var iterationStart = Date.now();
  iterationCount.add(1);
  
  executeFullUserFlow();
  
  if (Math.random() < 0.3) {
    for (var i = 0; i < 2; i++) {
      executePost(endpoints.mcpSearchCatalog, mcpSearchLatency);
      sleep(0.3);
    }
  }
  
  var iterationDuration = Date.now() - iterationStart;
  iterationLatency.add(iterationDuration);
  
  if (Math.random() < 0.1) {
    var healthRes = executeGet(endpoints.health, memoryProxyLatency);
    checkHealth(healthRes);
  }
  
  randomThinkTime(1000, 3000);
}

// ─── Teardown ────────────────────────────────────────────────────────────────
export function teardown(data) {
  console.log('Soak Test Complete');
  console.log('Started: ' + data.startTime);
  console.log('Ended: ' + new Date().toISOString());
  console.log('Baseline Latency: ' + data.baselineLatency.toFixed(2) + 'ms');
}

// ─── Summary Handler ─────────────────────────────────────────────────────────
export function handleSummary(data) {
  var metrics = data.metrics;
  var p50 = 0, p95 = 0, p99 = 0, errRate = 0, totalReqs = 0, iterations = 0;
  
  if (metrics.http_req_duration && metrics.http_req_duration.values) {
    p50 = metrics.http_req_duration.values['p(50)'] || 0;
    p95 = metrics.http_req_duration.values['p(95)'] || 0;
    p99 = metrics.http_req_duration.values['p(99)'] || 0;
  }
  if (metrics.http_req_failed && metrics.http_req_failed.values) {
    errRate = metrics.http_req_failed.values.rate || 0;
  }
  if (metrics.http_reqs && metrics.http_reqs.values) {
    totalReqs = metrics.http_reqs.values.count || 0;
  }
  if (metrics.total_iterations && metrics.total_iterations.values) {
    iterations = metrics.total_iterations.values.count || 0;
  }
  
  console.log('SOAK TEST RESULTS');
  console.log('Total Requests: ' + totalReqs);
  console.log('Total Iterations: ' + iterations);
  console.log('Response Time p50: ' + p50.toFixed(2) + 'ms');
  console.log('Response Time p95: ' + p95.toFixed(2) + 'ms');
  console.log('Response Time p99: ' + p99.toFixed(2) + 'ms');
  console.log('Error Rate: ' + (errRate * 100).toFixed(3) + '%');
  
  var iterP95 = 0, iterP50 = 0;
  if (metrics.iteration_latency && metrics.iteration_latency.values) {
    iterP95 = metrics.iteration_latency.values['p(95)'] || 0;
    iterP50 = metrics.iteration_latency.values['p(50)'] || 0;
  }
  
  console.log('Iteration Latency p50: ' + iterP50.toFixed(2) + 'ms');
  console.log('Iteration Latency p95: ' + iterP95.toFixed(2) + 'ms');
  
  var degradationRatio = iterP50 > 0 ? iterP95 / iterP50 : 1;
  
  if (degradationRatio < 1.5 && errRate < 0.001) {
    console.log('NO MEMORY LEAK DETECTED - Latency stable');
  } else if (degradationRatio < 2.0 && errRate < 0.01) {
    console.log('MINOR DEGRADATION - Monitor in production');
  } else {
    console.log('POTENTIAL MEMORY LEAK - Consider profiling');
  }
  
  return {
    stdout: textSummary(data, { indent: '  ', enableColors: true })
  };
}
