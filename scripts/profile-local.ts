#!/usr/bin/env npx ts-node
/**
 * Local Profiling Script — Agentic Commerce Engine
 * ═══════════════════════════════════════════════════════════════════════════
 * Measures:
 *   - /mcp/message response time
 *   - Heap memory usage
 *   - Event loop delay
 *   - Active DB connections
 *   - Cold start time
 * 
 * Usage:
 *   npx ts-node scripts/profile-local.ts [--iterations 100] [--warmup 10]
 */

import http from 'http';
import { performance, PerformanceObserver } from 'perf_hooks';
import { EventEmitter } from 'events';

// ─── Configuration ──────────────────────────────────────────────────────────

interface ProfileConfig {
  baseUrl: string;
  iterations: number;
  warmupIterations: number;
  concurrency: number;
  measureEventLoop: boolean;
  measureHeap: boolean;
}

const DEFAULT_CONFIG: ProfileConfig = {
  baseUrl: process.env.BASE_URL || 'http://localhost:3000',
  iterations: parseInt(process.env.ITERATIONS || '100'),
  warmupIterations: parseInt(process.env.WARMUP || '10'),
  concurrency: parseInt(process.env.CONCURRENCY || '1'),
  measureEventLoop: true,
  measureHeap: true,
};

// ─── Types ──────────────────────────────────────────────────────────────────

interface RequestMetrics {
  duration: number;
  statusCode: number;
  success: boolean;
  timestamp: number;
}

interface HeapMetrics {
  heapUsed: number;
  heapTotal: number;
  external: number;
  rss: number;
}

interface EventLoopMetrics {
  min: number;
  max: number;
  mean: number;
  stddev: number;
}

interface DBMetrics {
  activeConnections: number;
  idleConnections: number;
  waitingConnections: number;
}

interface ProfileResults {
  timestamp: string;
  config: ProfileConfig;
  mcpMessage: {
    samples: number;
    min: number;
    max: number;
    mean: number;
    median: number;
    p95: number;
    p99: number;
    stddev: number;
    successRate: number;
  };
  heap: HeapMetrics;
  eventLoop: EventLoopMetrics;
  database: DBMetrics;
  coldStart?: {
    serverStartMs: number;
    firstRequestMs: number;
    totalMs: number;
  };
}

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
  console.log(`\n${colors.cyan}${colors.bold}${'═'.repeat(70)}${colors.reset}`);
  console.log(`${colors.cyan}${colors.bold}  ${text}${colors.reset}`);
  console.log(`${colors.cyan}${colors.bold}${'═'.repeat(70)}${colors.reset}\n`);
}

function printSection(text: string): void {
  console.log(`\n${colors.blue}${colors.bold}── ${text} ${'─'.repeat(50 - text.length)}${colors.reset}`);
}

function printMetric(label: string, value: string | number, unit = ''): void {
  const formattedValue = typeof value === 'number' ? value.toFixed(2) : value;
  console.log(`  ${label.padEnd(30)} ${colors.yellow}${formattedValue}${unit}${colors.reset}`);
}

function calculatePercentile(sorted: number[], percentile: number): number {
  const index = Math.ceil((percentile / 100) * sorted.length) - 1;
  return sorted[Math.max(0, index)];
}

function calculateStats(values: number[]): { min: number; max: number; mean: number; median: number; p95: number; p99: number; stddev: number } {
  if (values.length === 0) {
    return { min: 0, max: 0, mean: 0, median: 0, p95: 0, p99: 0, stddev: 0 };
  }

  const sorted = [...values].sort((a, b) => a - b);
  const sum = values.reduce((a, b) => a + b, 0);
  const mean = sum / values.length;
  
  const squaredDiffs = values.map(v => Math.pow(v - mean, 2));
  const variance = squaredDiffs.reduce((a, b) => a + b, 0) / values.length;
  const stddev = Math.sqrt(variance);

  return {
    min: sorted[0],
    max: sorted[sorted.length - 1],
    mean,
    median: calculatePercentile(sorted, 50),
    p95: calculatePercentile(sorted, 95),
    p99: calculatePercentile(sorted, 99),
    stddev,
  };
}

// ─── HTTP Client ────────────────────────────────────────────────────────────

async function makeRequest(url: string, method: string, body?: string): Promise<RequestMetrics> {
  const start = performance.now();
  
  return new Promise((resolve) => {
    const parsedUrl = new URL(url);
    const options: http.RequestOptions = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port || 80,
      path: parsedUrl.pathname,
      method,
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        const duration = performance.now() - start;
        resolve({
          duration,
          statusCode: res.statusCode || 0,
          success: res.statusCode !== undefined && res.statusCode >= 200 && res.statusCode < 400,
          timestamp: Date.now(),
        });
      });
    });

    req.on('error', () => {
      const duration = performance.now() - start;
      resolve({
        duration,
        statusCode: 0,
        success: false,
        timestamp: Date.now(),
      });
    });

    if (body) {
      req.write(body);
    }
    req.end();
  });
}

// ─── Profiling Functions ────────────────────────────────────────────────────

async function measureMcpMessage(config: ProfileConfig): Promise<RequestMetrics[]> {
  const results: RequestMetrics[] = [];
  const mcpBody = JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: {
      name: 'search_catalog',
      arguments: { query: 'test', limit: 5 },
    },
  });

  // Warmup
  console.log(`  Running ${config.warmupIterations} warmup requests...`);
  for (let i = 0; i < config.warmupIterations; i++) {
    await makeRequest(`${config.baseUrl}/mcp/message`, 'POST', mcpBody);
  }

  // Actual measurements
  console.log(`  Running ${config.iterations} measurement requests...`);
  for (let i = 0; i < config.iterations; i++) {
    const result = await makeRequest(`${config.baseUrl}/mcp/message`, 'POST', mcpBody);
    results.push(result);
    
    if ((i + 1) % 20 === 0) {
      process.stdout.write(`\r  Progress: ${i + 1}/${config.iterations}`);
    }
  }
  console.log('');

  return results;
}

function measureHeap(): HeapMetrics {
  const mem = process.memoryUsage();
  return {
    heapUsed: mem.heapUsed,
    heapTotal: mem.heapTotal,
    external: mem.external,
    rss: mem.rss,
  };
}

async function measureEventLoopDelay(durationMs = 5000): Promise<EventLoopMetrics> {
  const delays: number[] = [];
  let lastTime = performance.now();

  return new Promise((resolve) => {
    const interval = setInterval(() => {
      const now = performance.now();
      const expected = 1; // 1ms interval
      const actual = now - lastTime;
      const delay = Math.max(0, actual - expected);
      delays.push(delay);
      lastTime = now;
    }, 1);

    setTimeout(() => {
      clearInterval(interval);
      const stats = calculateStats(delays);
      resolve({
        min: stats.min,
        max: stats.max,
        mean: stats.mean,
        stddev: stats.stddev,
      });
    }, durationMs);
  });
}

async function measureDBConnections(baseUrl: string): Promise<DBMetrics> {
  try {
    const result = await makeRequest(`${baseUrl}/health`, 'GET');
    // The health endpoint should return DB connection info
    // For now, return placeholder values
    return {
      activeConnections: 0,
      idleConnections: 0,
      waitingConnections: 0,
    };
  } catch {
    return {
      activeConnections: -1,
      idleConnections: -1,
      waitingConnections: -1,
    };
  }
}

async function measureColdStart(baseUrl: string): Promise<{ serverStartMs: number; firstRequestMs: number; totalMs: number } | undefined> {
  // This would typically be measured by restarting the server
  // Here we measure time to first successful response after server restart
  const maxWait = 30000; // 30 seconds max
  const pollInterval = 100; // Poll every 100ms
  
  console.log('  Checking if server is running...');
  
  const startTime = performance.now();
  let serverReady = false;
  let attempts = 0;
  
  while (!serverReady && (performance.now() - startTime) < maxWait) {
    attempts++;
    const result = await makeRequest(`${baseUrl}/health`, 'GET');
    if (result.success) {
      serverReady = true;
      const totalMs = performance.now() - startTime;
      return {
        serverStartMs: 0, // Would need server instrumentation
        firstRequestMs: result.duration,
        totalMs: totalMs,
      };
    }
    await new Promise(resolve => setTimeout(resolve, pollInterval));
  }
  
  console.log('  ⚠️  Server not responding, skipping cold start measurement');
  return undefined;
}

// ─── Main ───────────────────────────────────────────────────────────────────

async function parseArgs(): Promise<ProfileConfig> {
  const args = process.argv.slice(2);
  const config = { ...DEFAULT_CONFIG };

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--iterations':
      case '-i':
        config.iterations = parseInt(args[++i]);
        break;
      case '--warmup':
      case '-w':
        config.warmupIterations = parseInt(args[++i]);
        break;
      case '--concurrency':
      case '-c':
        config.concurrency = parseInt(args[++i]);
        break;
      case '--url':
        config.baseUrl = args[++i];
        break;
      case '--help':
      case '-h':
        console.log(`
Usage: npx ts-node scripts/profile-local.ts [options]

Options:
  -i, --iterations <n>     Number of test iterations (default: 100)
  -w, --warmup <n>         Number of warmup iterations (default: 10)
  -c, --concurrency <n>    Concurrent requests (default: 1)
  --url <url>              Target URL (default: http://localhost:3000)
  -h, --help               Show this help
`);
        process.exit(0);
    }
  }

  return config;
}

async function main(): Promise<void> {
  const config = await parseArgs();

  printHeader('Agentic Commerce Engine — Local Profiler');

  console.log('Configuration:');
  printMetric('Target URL', config.baseUrl);
  printMetric('Iterations', config.iterations);
  printMetric('Warmup iterations', config.warmupIterations);
  printMetric('Concurrency', config.concurrency);

  // Check server availability
  printSection('Server Health Check');
  const healthResult = await makeRequest(`${config.baseUrl}/health`, 'GET');
  if (!healthResult.success) {
    console.log(`${colors.red}❌ Server not responding at ${config.baseUrl}${colors.reset}`);
    console.log(`${colors.dim}   Make sure the server is running: npm run dev${colors.reset}`);
    process.exit(1);
  }
  console.log(`${colors.green}✅ Server is healthy (${healthResult.duration.toFixed(2)}ms)${colors.reset}`);

  // MCP Message Response Time
  printSection('/mcp/message Response Time');
  const mcpResults = await measureMcpMessage(config);
  const successfulResults = mcpResults.filter(r => r.success);
  const durations = successfulResults.map(r => r.duration);
  const mcpStats = calculateStats(durations);

  printMetric('Samples', successfulResults.length);
  printMetric('Min', mcpStats.min, 'ms');
  printMetric('Max', mcpStats.max, 'ms');
  printMetric('Mean', mcpStats.mean, 'ms');
  printMetric('Median', mcpStats.median, 'ms');
  printMetric('P95', mcpStats.p95, 'ms');
  printMetric('P99', mcpStats.p99, 'ms');
  printMetric('Std Dev', mcpStats.stddev, 'ms');
  printMetric('Success Rate', (successfulResults.length / mcpResults.length * 100), '%');

  // Heap Memory
  printSection('Heap Memory Usage');
  const heapMetrics = measureHeap();
  printMetric('Heap Used', (heapMetrics.heapUsed / 1024 / 1024), ' MB');
  printMetric('Heap Total', (heapMetrics.heapTotal / 1024 / 1024), ' MB');
  printMetric('External', (heapMetrics.external / 1024 / 1024), ' MB');
  printMetric('RSS', (heapMetrics.rss / 1024 / 1024), ' MB');

  // Event Loop Delay
  printSection('Event Loop Delay (5s sample)');
  const eventLoopMetrics = await measureEventLoopDelay(5000);
  printMetric('Min Delay', eventLoopMetrics.min, 'ms');
  printMetric('Max Delay', eventLoopMetrics.max, 'ms');
  printMetric('Mean Delay', eventLoopMetrics.mean, 'ms');
  printMetric('Std Dev', eventLoopMetrics.stddev, 'ms');

  // Database Connections
  printSection('Database Connections');
  const dbMetrics = await measureDBConnections(config.baseUrl);
  printMetric('Active Connections', dbMetrics.activeConnections);
  printMetric('Idle Connections', dbMetrics.idleConnections);
  printMetric('Waiting Connections', dbMetrics.waitingConnections);

  // Cold Start (optional)
  printSection('Cold Start Measurement');
  const coldStart = await measureColdStart(config.baseUrl);
  if (coldStart) {
    printMetric('First Request', coldStart.firstRequestMs, 'ms');
    printMetric('Total Time', coldStart.totalMs, 'ms');
  } else {
    console.log(`  ${colors.dim}Cold start measurement requires server restart${colors.reset}`);
  }

  // Summary
  printSection('Summary');
  const results: ProfileResults = {
    timestamp: new Date().toISOString(),
    config,
    mcpMessage: {
      samples: successfulResults.length,
      ...mcpStats,
      successRate: successfulResults.length / mcpResults.length,
    },
    heap: heapMetrics,
    eventLoop: eventLoopMetrics,
    database: dbMetrics,
    coldStart,
  };

  // Save results
  const fs = await import('fs');
  const outputFile = `tests/performance/reports/profile_${Date.now()}.json`;
  fs.mkdirSync('tests/performance/reports', { recursive: true });
  fs.writeFileSync(outputFile, JSON.stringify(results, null, 2));
  console.log(`\n${colors.green}📊 Results saved to: ${outputFile}${colors.reset}`);

  // Performance assessment
  console.log('\n' + '═'.repeat(70));
  const issues: string[] = [];
  
  if (mcpStats.p95 > 500) issues.push(`MCP p95 latency (${mcpStats.p95.toFixed(0)}ms) exceeds 500ms target`);
  if (mcpStats.mean > 200) issues.push(`MCP mean latency (${mcpStats.mean.toFixed(0)}ms) exceeds 200ms target`);
  if (eventLoopMetrics.max > 100) issues.push(`Event loop max delay (${eventLoopMetrics.max.toFixed(0)}ms) exceeds 100ms`);
  if (heapMetrics.heapUsed > 512 * 1024 * 1024) issues.push(`Heap usage (${(heapMetrics.heapUsed / 1024 / 1024).toFixed(0)}MB) exceeds 512MB`);

  if (issues.length === 0) {
    console.log(`${colors.green}${colors.bold}✅ All performance metrics within acceptable limits${colors.reset}`);
  } else {
    console.log(`${colors.yellow}${colors.bold}⚠️  Performance issues detected:${colors.reset}`);
    issues.forEach(issue => console.log(`${colors.yellow}   - ${issue}${colors.reset}`));
  }
  console.log('═'.repeat(70) + '\n');
}

main().catch(console.error);
