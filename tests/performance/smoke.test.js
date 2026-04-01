/**
 * K6 Smoke Test — Scenario 1
 * ==========================
 * Purpose: Verify that the system works under minimal load
 * 
 * Configuration:
 * - VUs: 1 (single user)
 * - Duration: 30 seconds
 * - Goal: Validate all endpoints are functional
 * 
 * Run: k6 run tests/performance/smoke.test.js
 */

import { sleep } from 'k6';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.0.2/index.js';

import { scenarios, endpoints } from './config.js';
import {
  executeGet,
  executePost,
  checkHealth,
  checkLlmsTxt,
  checkMcpSearch,
  checkMcpCheckout,
  checkDashboardStats,
  healthLatency,
  llmsTxtLatency,
  mcpSearchLatency,
  mcpCheckoutLatency,
  dashboardLatency
} from './helpers.js';

// ─── Test Configuration ──────────────────────────────────────────────────────
export var options = {
  scenarios: {
    smoke: scenarios.smoke
  },
  thresholds: {
    http_req_duration: ['p(95)<300', 'p(99)<500'],
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
    iteration_duration: ['p(95)<5000']
  }
};

// ─── Setup ───────────────────────────────────────────────────────────────────
export function setup() {
  console.log('Starting Smoke Test');
  console.log('Target: ' + (__ENV.BASE_URL || 'http://localhost:3000'));
  console.log('Duration: 30s | VUs: 1');
  
  var healthRes = executeGet(endpoints.health, null);
  if (healthRes.status !== 200) {
    console.log('WARNING: Server returned status ' + healthRes.status);
  }
  
  return { startTime: new Date().toISOString() };
}

// ─── Main Test Function ──────────────────────────────────────────────────────
export default function() {
  // 1. Health Check
  var healthRes = executeGet(endpoints.health, healthLatency);
  checkHealth(healthRes);
  sleep(1);
  
  // 2. LLMs.txt
  var llmsRes = executeGet(endpoints.llmsTxt, llmsTxtLatency);
  checkLlmsTxt(llmsRes);
  sleep(1);
  
  // 3. MCP Search Catalog
  var searchRes = executePost(endpoints.mcpSearchCatalog, mcpSearchLatency);
  checkMcpSearch(searchRes);
  sleep(1);
  
  // 4. MCP Create Checkout
  var checkoutRes = executePost(endpoints.mcpCreateCheckout, mcpCheckoutLatency);
  checkMcpCheckout(checkoutRes);
  sleep(1);
  
  // 5. Dashboard Stats
  var dashRes = executeGet(endpoints.dashboardStats, dashboardLatency);
  checkDashboardStats(dashRes);
  sleep(1);
}

// ─── Teardown ────────────────────────────────────────────────────────────────
export function teardown(data) {
  console.log('Smoke Test Complete');
  console.log('Started: ' + data.startTime);
  console.log('Ended: ' + new Date().toISOString());
}

// ─── Summary Handler ─────────────────────────────────────────────────────────
export function handleSummary(data) {
  return {
    stdout: textSummary(data, { indent: '  ', enableColors: true })
  };
}
