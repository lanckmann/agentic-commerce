#!/usr/bin/env npx ts-node
/**
 * Endpoint Benchmark Script — Agentic Commerce Engine
 * ═══════════════════════════════════════════════════════════════════════════
 * Uses autocannon to benchmark critical endpoints with SLO targets:
 *   - GET /health:                  p99 < 10ms
 *   - GET /.well-known/ucp:         p99 < 50ms
 *   - POST /mcp/message (search):   p99 < 500ms
 *   - POST /mcp/message (checkout): p99 < 1000ms
 * 
 * Usage:
 *   npx ts-node scripts/benchmark-endpoints.ts [--duration 30] [--connections 10]
 */

import autocannon, { Result } from 'autocannon';
import fs from 'fs';
import path from 'path';

// ─── Configuration ──────────────────────────────────────────────────────────

interface BenchmarkConfig {
  baseUrl: string;
  duration: number;
  connections: number;
  pipelining: number;
  warmup: boolean;
}

interface EndpointConfig {
  name: string;
  method: 'GET' | 'POST';
  path: string;
  body?: string;
  headers?: Record<string, string>;
  slo: {
    p99: number;
    p95?: number;
    mean?: number;
  };
}

interface BenchmarkResult {
  endpoint: string;
  method: string;
  path: string;
  slo: { p99: number; p95?: number; mean?: number };
  results: {
    requests: { total: number; average: number; mean: number; stddev: number };
    latency: { min: number; max: number; average: number; p50: number; p75: number; p90: number; p95: number; p99: number; stddev: number };
    throughput: { total: number; average: number; mean: number; stddev: number };
    errors: number;
    timeouts: number;
    duration: number;
    connections: number;
  };
  sloMet: boolean;
  sloDetails: string[];
}

interface BenchmarkReport {
  timestamp: string;
  config: BenchmarkConfig;
  results: BenchmarkResult[];
  summary: {
    total: number;
    passed: number;
    failed: number;
    passRate: number;
  };
}

const DEFAULT_CONFIG: BenchmarkConfig = {
  baseUrl: process.env.BASE_URL || 'http://localhost:3000',
  duration: parseInt(process.env.DURATION || '30'),
  connections: parseInt(process.env.CONNECTIONS || '10'),
  pipelining: 1,
  warmup: true,
};

const ENDPOINTS: EndpointConfig[] = [
  {
    name: 'Health Check',
    method: 'GET',
    path: '/health',
    slo: { p99: 10, p95: 5, mean: 3 },
  },
  {
    name: 'UCP Discovery',
    method: 'GET',
    path: '/.well-known/ucp',
    slo: { p99: 50, p95: 30, mean: 15 },
  },
  {
    name: 'MCP search_catalog',
    method: 'POST',
    path: '/mcp/message',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'search_catalog',
        arguments: { query: 'test product', limit: 5 },
      },
    }),
    slo: { p99: 500, p95: 300, mean: 150 },
  },
  {
    name: 'MCP create_checkout_session',
    method: 'POST',
    path: '/mcp/message',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'create_checkout_session',
        arguments: {
          items: [{ variantId: 'gid://shopify/ProductVariant/1', quantity: 1 }],
          currency: 'USD',
        },
      },
    }),
    slo: { p99: 1000, p95: 700, mean: 400 },
  },
];

// ─── Utilities ──────────────────────────────────────────────────────────────

const colors = {
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
};

function printHeader(text: string): void {
  console.log(`\n${colors.cyan}${colors.bold}${'═'.repeat(80)}${colors.reset}`);
  console.log(`${colors.cyan}${colors.bold}  ${text}${colors.reset}`);
  console.log(`${colors.cyan}${colors.bold}${'═'.repeat(80)}${colors.reset}\n`);
}

function printSection(text: string): void {
  console.log(`\n${colors.blue}${colors.bold}── ${text} ${'─'.repeat(60 - text.length)}${colors.reset}`);
}

function formatLatency(ms: number): string {
  if (ms < 1) return `${(ms * 1000).toFixed(0)}μs`;
  if (ms < 1000) return `${ms.toFixed(2)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

function formatThroughput(bytes: number): string {
  if (bytes < 1024) return `${bytes.toFixed(0)} B/s`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB/s`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB/s`;
}

// ─── Benchmark Functions ────────────────────────────────────────────────────

async function warmupEndpoint(config: BenchmarkConfig, endpoint: EndpointConfig): Promise<void> {
  console.log(`  ${colors.dim}Warming up ${endpoint.name}...${colors.reset}`);
  
  await new Promise<void>((resolve, reject) => {
    const instance = autocannon({
      url: `${config.baseUrl}${endpoint.path}`,
      method: endpoint.method,
      headers: endpoint.headers,
      body: endpoint.body,
      connections: 2,
      duration: 5,
      pipelining: 1,
    }, (err) => {
      if (err) reject(err);
      else resolve();
    });
    
    autocannon.track(instance, { renderProgressBar: false });
  });
}

async function benchmarkEndpoint(config: BenchmarkConfig, endpoint: EndpointConfig): Promise<BenchmarkResult> {
  printSection(`Benchmarking: ${endpoint.name}`);
  console.log(`  ${colors.dim}${endpoint.method} ${endpoint.path}${colors.reset}`);
  console.log(`  Duration: ${config.duration}s | Connections: ${config.connections}`);
  console.log(`  SLO: p99 < ${endpoint.slo.p99}ms${endpoint.slo.p95 ? `, p95 < ${endpoint.slo.p95}ms` : ''}${endpoint.slo.mean ? `, mean < ${endpoint.slo.mean}ms` : ''}`);
  console.log('');

  const result = await new Promise<Result>((resolve, reject) => {
    const instance = autocannon({
      url: `${config.baseUrl}${endpoint.path}`,
      method: endpoint.method,
      headers: endpoint.headers,
      body: endpoint.body,
      connections: config.connections,
      duration: config.duration,
      pipelining: config.pipelining,
    }, (err, result) => {
      if (err) reject(err);
      else resolve(result);
    });

    autocannon.track(instance, { renderProgressBar: true });
  });

  // Check SLO compliance
  const sloDetails: string[] = [];
  let sloMet = true;

  if (result.latency.p99 > endpoint.slo.p99) {
    sloMet = false;
    sloDetails.push(`p99 ${formatLatency(result.latency.p99)} > ${formatLatency(endpoint.slo.p99)} target`);
  } else {
    sloDetails.push(`p99 ${formatLatency(result.latency.p99)} ≤ ${formatLatency(endpoint.slo.p99)} ✓`);
  }

  if (endpoint.slo.p95 && result.latency.p95 > endpoint.slo.p95) {
    sloMet = false;
    sloDetails.push(`p95 ${formatLatency(result.latency.p95)} > ${formatLatency(endpoint.slo.p95)} target`);
  } else if (endpoint.slo.p95) {
    sloDetails.push(`p95 ${formatLatency(result.latency.p95)} ≤ ${formatLatency(endpoint.slo.p95)} ✓`);
  }

  if (endpoint.slo.mean && result.latency.mean > endpoint.slo.mean) {
    sloMet = false;
    sloDetails.push(`mean ${formatLatency(result.latency.mean)} > ${formatLatency(endpoint.slo.mean)} target`);
  } else if (endpoint.slo.mean) {
    sloDetails.push(`mean ${formatLatency(result.latency.mean)} ≤ ${formatLatency(endpoint.slo.mean)} ✓`);
  }

  // Print results
  console.log('');
  console.log(`  ${colors.bold}Latency Distribution:${colors.reset}`);
  console.log(`    min: ${formatLatency(result.latency.min)}  |  p50: ${formatLatency(result.latency.p50)}  |  p75: ${formatLatency(result.latency.p75)}`);
  console.log(`    p90: ${formatLatency(result.latency.p90)}  |  p95: ${formatLatency(result.latency.p95)}  |  p99: ${formatLatency(result.latency.p99)}`);
  console.log(`    max: ${formatLatency(result.latency.max)}  |  mean: ${formatLatency(result.latency.mean)}  |  stddev: ${formatLatency(result.latency.stddev)}`);
  
  console.log(`\n  ${colors.bold}Throughput:${colors.reset}`);
  console.log(`    Requests: ${result.requests.total} total (${result.requests.average.toFixed(2)}/sec)`);
  console.log(`    Bytes: ${formatThroughput(result.throughput.average)}`);
  console.log(`    Errors: ${result.errors} | Timeouts: ${result.timeouts}`);

  console.log(`\n  ${colors.bold}SLO Compliance:${colors.reset} ${sloMet ? colors.green + '✅ PASS' : colors.red + '❌ FAIL'}${colors.reset}`);
  sloDetails.forEach(detail => {
    const icon = detail.includes('✓') ? colors.green : colors.red;
    console.log(`    ${icon}${detail}${colors.reset}`);
  });

  return {
    endpoint: endpoint.name,
    method: endpoint.method,
    path: endpoint.path,
    slo: endpoint.slo,
    results: {
      requests: {
        total: result.requests.total,
        average: result.requests.average,
        mean: result.requests.mean,
        stddev: result.requests.stddev,
      },
      latency: {
        min: result.latency.min,
        max: result.latency.max,
        average: result.latency.average,
        p50: result.latency.p50,
        p75: result.latency.p75,
        p90: result.latency.p90,
        p95: result.latency.p95,
        p99: result.latency.p99,
        stddev: result.latency.stddev,
      },
      throughput: {
        total: result.throughput.total,
        average: result.throughput.average,
        mean: result.throughput.mean,
        stddev: result.throughput.stddev,
      },
      errors: result.errors,
      timeouts: result.timeouts,
      duration: config.duration,
      connections: config.connections,
    },
    sloMet,
    sloDetails,
  };
}

// ─── Main ───────────────────────────────────────────────────────────────────

async function parseArgs(): Promise<BenchmarkConfig> {
  const args = process.argv.slice(2);
  const config = { ...DEFAULT_CONFIG };

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--duration':
      case '-d':
        config.duration = parseInt(args[++i]);
        break;
      case '--connections':
      case '-c':
        config.connections = parseInt(args[++i]);
        break;
      case '--url':
        config.baseUrl = args[++i];
        break;
      case '--no-warmup':
        config.warmup = false;
        break;
      case '--help':
      case '-h':
        console.log(`
Usage: npx ts-node scripts/benchmark-endpoints.ts [options]

Options:
  -d, --duration <secs>      Test duration per endpoint (default: 30)
  -c, --connections <n>      Concurrent connections (default: 10)
  --url <url>                Target URL (default: http://localhost:3000)
  --no-warmup                Skip warmup phase
  -h, --help                 Show this help

Endpoints tested:
  GET  /health                  SLO: p99 < 10ms
  GET  /.well-known/ucp         SLO: p99 < 50ms
  POST /mcp/message (search)    SLO: p99 < 500ms
  POST /mcp/message (checkout)  SLO: p99 < 1000ms
`);
        process.exit(0);
    }
  }

  return config;
}

async function checkServerHealth(baseUrl: string): Promise<boolean> {
  try {
    const response = await fetch(`${baseUrl}/health`);
    return response.ok;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  const config = await parseArgs();

  printHeader('Agentic Commerce Engine — Endpoint Benchmark Suite');

  console.log('Configuration:');
  console.log(`  Target URL:    ${config.baseUrl}`);
  console.log(`  Duration:      ${config.duration}s per endpoint`);
  console.log(`  Connections:   ${config.connections}`);
  console.log(`  Warmup:        ${config.warmup ? 'enabled' : 'disabled'}`);

  // Check server availability
  printSection('Server Health Check');
  const isHealthy = await checkServerHealth(config.baseUrl);
  if (!isHealthy) {
    console.log(`${colors.red}❌ Server not responding at ${config.baseUrl}${colors.reset}`);
    console.log(`${colors.dim}   Make sure the server is running: npm run dev${colors.reset}`);
    process.exit(1);
  }
  console.log(`${colors.green}✅ Server is healthy${colors.reset}`);

  // Warmup phase
  if (config.warmup) {
    printSection('Warmup Phase');
    for (const endpoint of ENDPOINTS) {
      await warmupEndpoint(config, endpoint);
    }
    console.log(`${colors.green}✓ Warmup complete${colors.reset}`);
  }

  // Benchmark all endpoints
  const results: BenchmarkResult[] = [];
  
  for (const endpoint of ENDPOINTS) {
    const result = await benchmarkEndpoint(config, endpoint);
    results.push(result);
  }

  // Generate summary
  printSection('Summary');
  
  const passed = results.filter(r => r.sloMet).length;
  const failed = results.filter(r => !r.sloMet).length;
  const passRate = (passed / results.length) * 100;

  console.log(`\n  ${'Endpoint'.padEnd(35)} ${'p99'.padStart(12)} ${'SLO'.padStart(12)} ${'Status'.padStart(10)}`);
  console.log(`  ${'─'.repeat(70)}`);
  
  for (const result of results) {
    const status = result.sloMet 
      ? `${colors.green}PASS${colors.reset}` 
      : `${colors.red}FAIL${colors.reset}`;
    console.log(`  ${result.endpoint.padEnd(35)} ${formatLatency(result.results.latency.p99).padStart(12)} ${`< ${result.slo.p99}ms`.padStart(12)} ${status}`);
  }

  console.log(`  ${'─'.repeat(70)}`);
  console.log(`  Total: ${results.length} | Passed: ${colors.green}${passed}${colors.reset} | Failed: ${colors.red}${failed}${colors.reset} | Pass Rate: ${passRate.toFixed(1)}%`);

  // Generate report
  const report: BenchmarkReport = {
    timestamp: new Date().toISOString(),
    config,
    results,
    summary: {
      total: results.length,
      passed,
      failed,
      passRate,
    },
  };

  // Save report
  const outputDir = 'tests/performance/reports';
  fs.mkdirSync(outputDir, { recursive: true });
  const outputFile = path.join(outputDir, `benchmark_${Date.now()}.json`);
  fs.writeFileSync(outputFile, JSON.stringify(report, null, 2));
  console.log(`\n${colors.green}📊 Report saved to: ${outputFile}${colors.reset}`);

  // Final assessment
  console.log('\n' + '═'.repeat(80));
  if (failed === 0) {
    console.log(`${colors.green}${colors.bold}✅ All SLOs met — Performance baseline established${colors.reset}`);
  } else {
    console.log(`${colors.yellow}${colors.bold}⚠️  ${failed} endpoint(s) did not meet SLO targets${colors.reset}`);
    console.log(`${colors.dim}   Review the failed endpoints and consider optimization${colors.reset}`);
  }
  console.log('═'.repeat(80) + '\n');

  // Exit with error code if any SLO failed
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error(`${colors.red}Benchmark failed:${colors.reset}`, error);
  process.exit(1);
});
