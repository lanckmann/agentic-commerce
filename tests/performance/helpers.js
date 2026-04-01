/**
 * K6 Performance Tests — Helper Functions
 * ========================================
 * Reusable utilities for all test scenarios
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend, Counter } from 'k6/metrics';
import { config, endpoints, getHeaders } from './config.js';

// ─── Custom Metrics ──────────────────────────────────────────────────────────
export var errorRate = new Rate('custom_error_rate');
export var successRate = new Rate('custom_success_rate');

export var healthLatency = new Trend('health_latency', true);
export var llmsTxtLatency = new Trend('llms_txt_latency', true);
export var mcpSearchLatency = new Trend('mcp_search_latency', true);
export var mcpCheckoutLatency = new Trend('mcp_checkout_latency', true);
export var dashboardLatency = new Trend('dashboard_stats_latency', true);

export var totalRequests = new Counter('total_requests');
export var failedRequests = new Counter('failed_requests');

// ─── Request Helpers ─────────────────────────────────────────────────────────

export function executeGet(endpoint, metricTrend) {
  var url = config.baseUrl + endpoint.path;
  var startTime = Date.now();
  
  var response = http.get(url, {
    headers: getHeaders(),
    tags: { name: endpoint.name }
  });
  
  var duration = Date.now() - startTime;
  
  totalRequests.add(1);
  if (metricTrend) {
    metricTrend.add(duration);
  }
  
  var isSuccess = response.status >= 200 && response.status < 400;
  errorRate.add(!isSuccess);
  successRate.add(isSuccess);
  
  if (!isSuccess) {
    failedRequests.add(1);
  }
  
  return response;
}

export function executePost(endpoint, metricTrend, customBody) {
  var url = config.baseUrl + endpoint.path;
  var body = customBody || endpoint.body;
  var startTime = Date.now();
  
  var response = http.post(url, body, {
    headers: getHeaders(),
    tags: { name: endpoint.name }
  });
  
  var duration = Date.now() - startTime;
  
  totalRequests.add(1);
  if (metricTrend) {
    metricTrend.add(duration);
  }
  
  var isSuccess = response.status >= 200 && response.status < 400;
  errorRate.add(!isSuccess);
  successRate.add(isSuccess);
  
  if (!isSuccess) {
    failedRequests.add(1);
  }
  
  return response;
}

// ─── Check Helpers ───────────────────────────────────────────────────────────

export function checkHealth(response) {
  return check(response, {
    'health: status is 200': function(r) { return r.status === 200; },
    'health: response has status field': function(r) {
      try {
        var body = JSON.parse(r.body);
        return body.status === 'healthy';
      } catch (e) {
        return false;
      }
    },
    'health: response time < 200ms': function(r) { return r.timings.duration < 200; }
  });
}

export function checkLlmsTxt(response) {
  return check(response, {
    'llms.txt: status is 200': function(r) { return r.status === 200; },
    'llms.txt: content-type is text/plain': function(r) {
      var ct = r.headers['Content-Type'];
      return ct && ct.indexOf('text/plain') !== -1;
    },
    'llms.txt: response contains directives': function(r) {
      return r.body && r.body.indexOf('Agentic') !== -1;
    },
    'llms.txt: response time < 300ms': function(r) { return r.timings.duration < 300; }
  });
}

export function checkMcpSearch(response) {
  return check(response, {
    'mcp_search: status is 200': function(r) { return r.status === 200; },
    'mcp_search: is valid JSON-RPC': function(r) {
      try {
        var body = JSON.parse(r.body);
        return body.jsonrpc === '2.0' && (body.result !== undefined || body.error !== undefined);
      } catch (e) {
        return false;
      }
    },
    'mcp_search: response time < 500ms': function(r) { return r.timings.duration < 500; }
  });
}

export function checkMcpCheckout(response) {
  return check(response, {
    'mcp_checkout: status is 200': function(r) { return r.status === 200; },
    'mcp_checkout: is valid JSON-RPC': function(r) {
      try {
        var body = JSON.parse(r.body);
        return body.jsonrpc === '2.0' && (body.result !== undefined || body.error !== undefined);
      } catch (e) {
        return false;
      }
    },
    'mcp_checkout: response time < 500ms': function(r) { return r.timings.duration < 500; }
  });
}

export function checkDashboardStats(response) {
  return check(response, {
    'dashboard: status is 200 or 401': function(r) { return r.status === 200 || r.status === 401; },
    'dashboard: response time < 500ms': function(r) { return r.timings.duration < 500; }
  });
}

// ─── Test Flow Helpers ───────────────────────────────────────────────────────

export function executeFullUserFlow() {
  var healthRes = executeGet(endpoints.health, healthLatency);
  checkHealth(healthRes);
  sleep(0.5);
  
  var llmsRes = executeGet(endpoints.llmsTxt, llmsTxtLatency);
  checkLlmsTxt(llmsRes);
  sleep(0.5);
  
  var searchRes = executePost(endpoints.mcpSearchCatalog, mcpSearchLatency);
  checkMcpSearch(searchRes);
  sleep(1);
  
  var checkoutRes = executePost(endpoints.mcpCreateCheckout, mcpCheckoutLatency);
  checkMcpCheckout(checkoutRes);
  sleep(0.5);
  
  var dashRes = executeGet(endpoints.dashboardStats, dashboardLatency);
  checkDashboardStats(dashRes);
  sleep(0.5);
}

export function executeCriticalPath() {
  var healthRes = executeGet(endpoints.health, healthLatency);
  checkHealth(healthRes);
  sleep(0.3);
  
  var llmsRes = executeGet(endpoints.llmsTxt, llmsTxtLatency);
  checkLlmsTxt(llmsRes);
  sleep(0.3);
  
  var searchRes = executePost(endpoints.mcpSearchCatalog, mcpSearchLatency);
  checkMcpSearch(searchRes);
}

export function randomThinkTime(minMs, maxMs) {
  minMs = minMs || 500;
  maxMs = maxMs || 2000;
  var thinkTime = Math.random() * (maxMs - minMs) + minMs;
  sleep(thinkTime / 1000);
}
