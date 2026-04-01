/**
 * K6 Load Test — Scenario 2
 * =========================
 * Purpose: Validate system behavior under normal/expected load
 * 
 * Configuration:
 * - VUs: 50 (ramping)
 * - Duration: 5 minutes
 * - Pattern: Ramp up → Steady state → Ramp down
 * - Goal: Verify SLOs are met under nominal load
 * 
 * Run: k6 run tests/performance/load.test.js
 */

import { sleep } from 'k6';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.0.2/index.js';

import { scenarios, endpoints } from './config.js';
import {
  executeFullUserFlow,
  executeGet,
  executePost,
  checkHealth,
  checkLlmsTxt,
  checkMcpSearch,
  checkDashboardStats,
  randomThinkTime,
  healthLatency,
  llmsTxtLatency,
  mcpSearchLatency,
  dashboardLatency
} from './helpers.js';

// ─── Test Configuration ──────────────────────────────────────────────────────
export var options = {
  scenarios: {
    load: scenarios.load
  },
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
    health_latency: ['p(95)<200'],
    llms_txt_latency: ['p(95)<300'],
    mcp_search_latency: ['p(95)<500'],
    mcp_checkout_latency: ['p(95)<500'],
    dashboard_stats_latency: ['p(95)<500']
  }
};

// ─── Setup ───────────────────────────────────────────────────────────────────
export function setup() {
  console.log('Starting Load Test');
  console.log('Target: ' + (__ENV.BASE_URL || 'http://localhost:3000'));
  console.log('Duration: 5min | Peak VUs: 50');
  
  var healthRes = executeGet(endpoints.health, null);
  if (healthRes.status !== 200) {
    console.log('WARNING: Server returned status ' + healthRes.status);
  }
  
  return { startTime: new Date().toISOString() };
}

// ─── Main Test Function ──────────────────────────────────────────────────────
export default function() {
  var scenario = Math.random();
  
  if (scenario < 0.3) {
    executeFullUserFlow();
  } else if (scenario < 0.6) {
    executeSearchFlow();
  } else if (scenario < 0.8) {
    executeMonitoringFlow();
  } else {
    executeDashboardFlow();
  }
  
  randomThinkTime(500, 2000);
}

// ─── User Flow Scenarios ─────────────────────────────────────────────────────

function executeSearchFlow() {
  for (var i = 0; i < 3; i++) {
    var searchRes = executePost(endpoints.mcpSearchCatalog, mcpSearchLatency);
    checkMcpSearch(searchRes);
    sleep(0.5);
  }
}

function executeMonitoringFlow() {
  for (var i = 0; i < 5; i++) {
    var healthRes = executeGet(endpoints.health, healthLatency);
    checkHealth(healthRes);
    sleep(0.2);
  }
  
  var llmsRes = executeGet(endpoints.llmsTxt, llmsTxtLatency);
  checkLlmsTxt(llmsRes);
}

function executeDashboardFlow() {
  var dashRes = executeGet(endpoints.dashboardStats, dashboardLatency);
  checkDashboardStats(dashRes);
  sleep(1);
  
  var healthRes = executeGet(endpoints.health, healthLatency);
  checkHealth(healthRes);
}

// ─── Teardown ────────────────────────────────────────────────────────────────
export function teardown(data) {
  console.log('Load Test Complete');
  console.log('Started: ' + data.startTime);
  console.log('Ended: ' + new Date().toISOString());
}

// ─── Summary Handler ─────────────────────────────────────────────────────────
export function handleSummary(data) {
  return {
    stdout: textSummary(data, { indent: '  ', enableColors: true })
  };
}
