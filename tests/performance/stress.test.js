/**
 * K6 Stress Test — Scenario 3
 * ===========================
 * Purpose: Determine system breaking points and behavior under extreme load
 * 
 * Configuration:
 * - VUs: 200 (peak, ramping)
 * - Duration: 5 minutes
 * - Pattern: Progressive ramp to 200 VUs, hold, then recover
 * - Goal: Find capacity limits and observe degradation patterns
 * 
 * Run: k6 run tests/performance/stress.test.js
 */

import { sleep } from 'k6';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.0.2/index.js';

import { scenarios, endpoints } from './config.js';
import {
  executeGet,
  executePost,
  checkMcpSearch,
  checkMcpCheckout,
  checkDashboardStats,
  randomThinkTime,
  healthLatency,
  llmsTxtLatency,
  mcpSearchLatency,
  mcpCheckoutLatency,
  dashboardLatency
} from './helpers.js';

// ─── Test Configuration ──────────────────────────────────────────────────────
export var options = {
  scenarios: {
    stress: scenarios.stress
  },
  thresholds: {
    http_req_duration: ['p(95)<1000', 'p(99)<2000'],
    http_req_failed: ['rate<0.05'],
    checks: ['rate>0.95'],
    health_latency: ['p(95)<500'],
    llms_txt_latency: ['p(95)<500'],
    mcp_search_latency: ['p(95)<1000'],
    mcp_checkout_latency: ['p(95)<1000'],
    dashboard_stats_latency: ['p(95)<1000']
  }
};

// ─── Setup ───────────────────────────────────────────────────────────────────
export function setup() {
  console.log('Starting Stress Test');
  console.log('Target: ' + (__ENV.BASE_URL || 'http://localhost:3000'));
  console.log('Duration: 5min | Peak VUs: 200');
  console.log('WARNING: This test will push the system beyond normal capacity!');
  
  var healthRes = executeGet(endpoints.health, null);
  if (healthRes.status !== 200) {
    console.log('WARNING: Server returned status ' + healthRes.status);
  }
  
  return { 
    startTime: new Date().toISOString(),
    baselineLatency: healthRes.timings.duration
  };
}

// ─── Main Test Function ──────────────────────────────────────────────────────
export default function() {
  var scenario = Math.random();
  
  if (scenario < 0.4) {
    stressHealthCheck();
  } else if (scenario < 0.7) {
    stressMcpOperations();
  } else if (scenario < 0.9) {
    stressMixedOperations();
  } else {
    stressDashboard();
  }
  
  randomThinkTime(100, 500);
}

// ─── Stress Scenarios ────────────────────────────────────────────────────────

function stressHealthCheck() {
  for (var i = 0; i < 3; i++) {
    executeGet(endpoints.health, healthLatency);
    sleep(0.1);
  }
}

function stressMcpOperations() {
  var searchRes = executePost(endpoints.mcpSearchCatalog, mcpSearchLatency);
  checkMcpSearch(searchRes);
  
  sleep(0.2);
  
  var checkoutRes = executePost(endpoints.mcpCreateCheckout, mcpCheckoutLatency);
  checkMcpCheckout(checkoutRes);
}

function stressMixedOperations() {
  executeGet(endpoints.health, healthLatency);
  executeGet(endpoints.llmsTxt, llmsTxtLatency);
  executePost(endpoints.mcpSearchCatalog, mcpSearchLatency);
  sleep(0.1);
}

function stressDashboard() {
  var dashRes = executeGet(endpoints.dashboardStats, dashboardLatency);
  checkDashboardStats(dashRes);
}

// ─── Teardown ────────────────────────────────────────────────────────────────
export function teardown(data) {
  console.log('Stress Test Complete');
  console.log('Started: ' + data.startTime);
  console.log('Ended: ' + new Date().toISOString());
  console.log('Baseline Latency: ' + data.baselineLatency + 'ms');
}

// ─── Summary Handler ─────────────────────────────────────────────────────────
export function handleSummary(data) {
  var metrics = data.metrics;
  var p95 = 0;
  var p99 = 0;
  var errRate = 0;
  
  if (metrics.http_req_duration && metrics.http_req_duration.values) {
    p95 = metrics.http_req_duration.values['p(95)'] || 0;
    p99 = metrics.http_req_duration.values['p(99)'] || 0;
  }
  if (metrics.http_req_failed && metrics.http_req_failed.values) {
    errRate = metrics.http_req_failed.values.rate || 0;
  }
  
  console.log('STRESS TEST RESULTS');
  console.log('Response Time p95: ' + p95.toFixed(2) + 'ms');
  console.log('Response Time p99: ' + p99.toFixed(2) + 'ms');
  console.log('Error Rate: ' + (errRate * 100).toFixed(2) + '%');
  
  if (p95 < 500 && errRate < 0.01) {
    console.log('EXCELLENT: System handles stress gracefully');
  } else if (p95 < 1000 && errRate < 0.05) {
    console.log('GOOD: Acceptable degradation under stress');
  } else if (p95 < 2000 && errRate < 0.10) {
    console.log('WARNING: Significant degradation, consider scaling');
  } else {
    console.log('CRITICAL: System cannot handle this load level');
  }
  
  return {
    stdout: textSummary(data, { indent: '  ', enableColors: true })
  };
}
