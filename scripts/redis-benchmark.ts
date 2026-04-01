#!/usr/bin/env npx ts-node
/**
 * Redis Performance Benchmark — Agentic Commerce Engine
 * ═══════════════════════════════════════════════════════════════════════════
 * Measures Redis latency, throughput, and cache effectiveness:
 *   - GET/SET/DEL operations latency
 *   - Pipeline throughput
 *   - Cache hit/miss rates
 *   - TTL distribution analysis
 * 
 * Usage:
 *   npx ts-node scripts/redis-benchmark.ts [--iterations 1000]
 */

import Redis from 'ioredis';
import { performance } from 'perf_hooks';
import fs from 'fs';
import path from 'path';

// ─── Configuration ──────────────────────────────────────────────────────────

interface RedisConfig {
  url: string;
  iterations: number;
  pipelineSize: number;
  keyPrefix: string;
}

interface OperationStats {
  operation: string;
  samples: number;
  min: number;
  max: number;
  mean: number;
  median: number;
  p95: number;
  p99: number;
  stddev: number;
  opsPerSecond: number;
}

interface CacheAnalysis {
  totalKeys: number;
  keysByDomain: Record<string, number>;
  ttlDistribution: {
    noTtl: number;
    lessThan1min: number;
    lessThan1hour: number;
    lessThan1day: number;
    moreThan1day: number;
  };
  memorySamples: {
    key: string;
    sizeBytes: number;
    ttl: number;
  }[];
}

interface RedisReport {
  timestamp: string;
  config: RedisConfig;
  connection: {
    latencyMs: number;
    serverInfo: Record<string, string>;
  };
  operations: OperationStats[];
  cacheAnalysis: CacheAnalysis;
  recommendations: string[];
}

const DEFAULT_CONFIG: RedisConfig = {
  url: process.env.REDIS_URL || 'redis://localhost:6379',
  iterations: parseInt(process.env.ITERATIONS || '1000'),
  pipelineSize: 100,
  keyPrefix: 'agentic:',
};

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

function calculateStats(values: number[]): Omit<OperationStats, 'operation' | 'opsPerSecond'> {
  if (values.length === 0) {
    return { samples: 0, min: 0, max: 0, mean: 0, median: 0, p95: 0, p99: 0, stddev: 0 };
  }

  const sorted = [...values].sort((a, b) => a - b);
  const sum = values.reduce((a, b) => a + b, 0);
  const mean = sum / values.length;
  
  const squaredDiffs = values.map(v => Math.pow(v - mean, 2));
  const variance = squaredDiffs.reduce((a, b) => a + b, 0) / values.length;
  const stddev = Math.sqrt(variance);

  const percentile = (p: number) => sorted[Math.ceil((p / 100) * sorted.length) - 1] || 0;

  return {
    samples: values.length,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    mean,
    median: percentile(50),
    p95: percentile(95),
    p99: percentile(99),
    stddev,
  };
}

function formatLatency(ms: number): string {
  if (ms < 0.001) return `${(ms * 1000000).toFixed(0)}ns`;
  if (ms < 1) return `${(ms * 1000).toFixed(2)}μs`;
  if (ms < 1000) return `${ms.toFixed(2)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

// ─── Benchmark Operations ───────────────────────────────────────────────────

async function benchmarkOperation(
  redis: Redis,
  name: string,
  operation: () => Promise<void>,
  iterations: number
): Promise<OperationStats> {
  const latencies: number[] = [];
  const testKey = `benchmark:${name}:${Date.now()}`;

  console.log(`  Running ${name}...`);

  // Warmup
  for (let i = 0; i < 10; i++) {
    await operation();
  }

  // Actual benchmark
  const startTime = performance.now();
  
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    await operation();
    latencies.push(performance.now() - start);
  }

  const totalTime = performance.now() - startTime;
  const stats = calculateStats(latencies);
  const opsPerSecond = (iterations / totalTime) * 1000;

  // Cleanup
  await redis.del(testKey);

  return {
    operation: name,
    ...stats,
    opsPerSecond,
  };
}

async function benchmarkPipeline(
  redis: Redis,
  pipelineSize: number,
  iterations: number
): Promise<OperationStats> {
  const latencies: number[] = [];
  const pipelineIterations = Math.floor(iterations / pipelineSize);

  console.log(`  Running pipeline (batch size: ${pipelineSize})...`);

  const startTime = performance.now();

  for (let i = 0; i < pipelineIterations; i++) {
    const pipeline = redis.pipeline();
    
    for (let j = 0; j < pipelineSize; j++) {
      const key = `benchmark:pipeline:${i}:${j}`;
      pipeline.set(key, `value-${j}`, 'EX', 60);
    }

    const start = performance.now();
    await pipeline.exec();
    latencies.push(performance.now() - start);

    // Cleanup
    const cleanupPipeline = redis.pipeline();
    for (let j = 0; j < pipelineSize; j++) {
      cleanupPipeline.del(`benchmark:pipeline:${i}:${j}`);
    }
    await cleanupPipeline.exec();
  }

  const totalTime = performance.now() - startTime;
  const stats = calculateStats(latencies);
  const totalOps = pipelineIterations * pipelineSize;
  const opsPerSecond = (totalOps / totalTime) * 1000;

  return {
    operation: `pipeline (${pipelineSize} ops)`,
    ...stats,
    opsPerSecond,
  };
}

// ─── Cache Analysis ─────────────────────────────────────────────────────────

async function analyzeCache(redis: Redis, keyPrefix: string): Promise<CacheAnalysis> {
  console.log('  Scanning keys...');

  const keysByDomain: Record<string, number> = {};
  const ttlDistribution = {
    noTtl: 0,
    lessThan1min: 0,
    lessThan1hour: 0,
    lessThan1day: 0,
    moreThan1day: 0,
  };
  const memorySamples: { key: string; sizeBytes: number; ttl: number }[] = [];

  let cursor = '0';
  let totalKeys = 0;
  const sampleKeys: string[] = [];

  // Scan all keys with prefix
  do {
    const [newCursor, keys] = await redis.scan(cursor, 'MATCH', `${keyPrefix}*`, 'COUNT', 100);
    cursor = newCursor;

    for (const key of keys) {
      totalKeys++;

      // Extract domain from key (e.g., "agentic:sess:..." -> "sess")
      const domainMatch = key.replace(keyPrefix, '').split(':')[0];
      keysByDomain[domainMatch] = (keysByDomain[domainMatch] || 0) + 1;

      // Sample some keys for detailed analysis
      if (sampleKeys.length < 50 && Math.random() < 0.1) {
        sampleKeys.push(key);
      }
    }
  } while (cursor !== '0');

  // Analyze TTL distribution and memory for sampled keys
  for (const key of sampleKeys) {
    const ttl = await redis.ttl(key);
    
    if (ttl === -1) {
      ttlDistribution.noTtl++;
    } else if (ttl < 60) {
      ttlDistribution.lessThan1min++;
    } else if (ttl < 3600) {
      ttlDistribution.lessThan1hour++;
    } else if (ttl < 86400) {
      ttlDistribution.lessThan1day++;
    } else {
      ttlDistribution.moreThan1day++;
    }

    // Get memory usage (Redis 4.0+)
    try {
      const memoryUsage = await redis.memory('USAGE', key);
      if (typeof memoryUsage === 'number') {
        memorySamples.push({ key, sizeBytes: memoryUsage, ttl });
      }
    } catch {
      // Memory command not available
    }
  }

  return {
    totalKeys,
    keysByDomain,
    ttlDistribution,
    memorySamples,
  };
}

// ─── Main ───────────────────────────────────────────────────────────────────

async function parseArgs(): Promise<RedisConfig> {
  const args = process.argv.slice(2);
  const config = { ...DEFAULT_CONFIG };

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--iterations':
      case '-i':
        config.iterations = parseInt(args[++i]);
        break;
      case '--url':
        config.url = args[++i];
        break;
      case '--pipeline-size':
        config.pipelineSize = parseInt(args[++i]);
        break;
      case '--help':
      case '-h':
        console.log(`
Usage: npx ts-node scripts/redis-benchmark.ts [options]

Options:
  -i, --iterations <n>     Number of operations per test (default: 1000)
  --url <url>              Redis URL (default: redis://localhost:6379)
  --pipeline-size <n>      Pipeline batch size (default: 100)
  -h, --help               Show this help

SLO Targets:
  GET:      p99 < 1ms
  SET:      p99 < 1ms
  SETEX:    p99 < 1ms
  Pipeline: > 50,000 ops/sec
`);
        process.exit(0);
    }
  }

  return config;
}

async function main(): Promise<void> {
  const config = await parseArgs();

  printHeader('Redis Performance Benchmark — Agentic Commerce Engine');

  console.log('Configuration:');
  console.log(`  Redis URL:      ${config.url.replace(/:[^:@]+@/, ':****@')}`);
  console.log(`  Iterations:     ${config.iterations}`);
  console.log(`  Pipeline Size:  ${config.pipelineSize}`);

  // Connect to Redis
  printSection('Connection Test');
  
  const redis = new Redis(config.url, {
    lazyConnect: true,
    maxRetriesPerRequest: 3,
  });

  const connectStart = performance.now();
  try {
    await redis.connect();
  } catch (error) {
    console.log(`${colors.red}❌ Failed to connect to Redis${colors.reset}`);
    console.log(`${colors.dim}   ${error instanceof Error ? error.message : error}${colors.reset}`);
    process.exit(1);
  }
  const connectLatency = performance.now() - connectStart;

  // Get server info
  const info = await redis.info('server');
  const serverInfo: Record<string, string> = {};
  info.split('\n').forEach(line => {
    const [key, value] = line.split(':');
    if (key && value) serverInfo[key.trim()] = value.trim();
  });

  console.log(`${colors.green}✅ Connected${colors.reset} (${connectLatency.toFixed(2)}ms)`);
  console.log(`  Redis version: ${serverInfo.redis_version || 'unknown'}`);

  // Run benchmarks
  printSection('Operation Benchmarks');

  const testKey = `benchmark:test:${Date.now()}`;
  const testValue = JSON.stringify({ data: 'benchmark test value', timestamp: Date.now() });

  const operations: OperationStats[] = [];

  // PING
  operations.push(await benchmarkOperation(
    redis,
    'PING',
    () => redis.ping().then(() => {}),
    config.iterations
  ));

  // SET
  operations.push(await benchmarkOperation(
    redis,
    'SET',
    () => redis.set(testKey, testValue).then(() => {}),
    config.iterations
  ));

  // GET
  await redis.set(testKey, testValue);
  operations.push(await benchmarkOperation(
    redis,
    'GET',
    () => redis.get(testKey).then(() => {}),
    config.iterations
  ));

  // SETEX (with TTL)
  operations.push(await benchmarkOperation(
    redis,
    'SETEX',
    () => redis.setex(`${testKey}:ttl`, 3600, testValue).then(() => {}),
    config.iterations
  ));

  // DEL
  operations.push(await benchmarkOperation(
    redis,
    'DEL',
    async () => {
      await redis.set(`${testKey}:del`, testValue);
      await redis.del(`${testKey}:del`);
    },
    Math.floor(config.iterations / 2)
  ));

  // EXISTS
  operations.push(await benchmarkOperation(
    redis,
    'EXISTS',
    () => redis.exists(testKey).then(() => {}),
    config.iterations
  ));

  // Pipeline
  operations.push(await benchmarkPipeline(redis, config.pipelineSize, config.iterations));

  // Cleanup test keys
  await redis.del(testKey, `${testKey}:ttl`);

  // Print results table
  console.log(`\n  ${'Operation'.padEnd(25)} ${'p99'.padStart(12)} ${'Mean'.padStart(12)} ${'Ops/sec'.padStart(12)}`);
  console.log(`  ${'─'.repeat(62)}`);

  for (const op of operations) {
    console.log(
      `  ${op.operation.padEnd(25)} ${formatLatency(op.p99).padStart(12)} ${formatLatency(op.mean).padStart(12)} ${op.opsPerSecond.toFixed(0).padStart(12)}`
    );
  }

  // Cache analysis
  printSection('Cache Analysis');
  const cacheAnalysis = await analyzeCache(redis, config.keyPrefix);

  console.log(`\n  Total Keys: ${cacheAnalysis.totalKeys}`);
  
  console.log(`\n  Keys by Domain:`);
  const sortedDomains = Object.entries(cacheAnalysis.keysByDomain)
    .sort(([, a], [, b]) => b - a);
  for (const [domain, count] of sortedDomains.slice(0, 10)) {
    const percentage = ((count / cacheAnalysis.totalKeys) * 100).toFixed(1);
    console.log(`    ${domain.padEnd(20)} ${count.toString().padStart(8)} (${percentage}%)`);
  }

  console.log(`\n  TTL Distribution (sampled):`);
  console.log(`    No TTL:       ${cacheAnalysis.ttlDistribution.noTtl}`);
  console.log(`    < 1 min:      ${cacheAnalysis.ttlDistribution.lessThan1min}`);
  console.log(`    < 1 hour:     ${cacheAnalysis.ttlDistribution.lessThan1hour}`);
  console.log(`    < 1 day:      ${cacheAnalysis.ttlDistribution.lessThan1day}`);
  console.log(`    > 1 day:      ${cacheAnalysis.ttlDistribution.moreThan1day}`);

  // Generate recommendations
  const recommendations: string[] = [];

  // Check for SLO violations
  for (const op of operations) {
    if (['PING', 'GET', 'SET', 'SETEX', 'EXISTS'].includes(op.operation) && op.p99 > 1) {
      recommendations.push(`⚠️  ${op.operation} p99 (${formatLatency(op.p99)}) exceeds 1ms target — check network latency`);
    }
  }

  // Check pipeline performance
  const pipelineOp = operations.find(op => op.operation.startsWith('pipeline'));
  if (pipelineOp && pipelineOp.opsPerSecond < 50000) {
    recommendations.push(`⚠️  Pipeline throughput (${pipelineOp.opsPerSecond.toFixed(0)} ops/sec) below 50k target`);
  }

  // Check TTL issues
  if (cacheAnalysis.ttlDistribution.noTtl > 0 && cacheAnalysis.totalKeys > 0) {
    const noTtlPercent = (cacheAnalysis.ttlDistribution.noTtl / cacheAnalysis.totalKeys) * 100;
    if (noTtlPercent > 10) {
      recommendations.push(`⚠️  ${noTtlPercent.toFixed(1)}% of keys have no TTL — risk of unbounded memory growth`);
    }
  }

  // Check for very short TTLs
  if (cacheAnalysis.ttlDistribution.lessThan1min > cacheAnalysis.totalKeys * 0.5) {
    recommendations.push(`ℹ️  Many keys have TTL < 1min — consider if longer TTL improves hit rate`);
  }

  // Check for very long TTLs
  if (cacheAnalysis.ttlDistribution.moreThan1day > cacheAnalysis.totalKeys * 0.3) {
    recommendations.push(`ℹ️  30%+ keys have TTL > 1 day — ensure cache invalidation strategy is in place`);
  }

  printSection('Recommendations');
  if (recommendations.length === 0) {
    console.log(`  ${colors.green}✅ All Redis metrics within acceptable limits${colors.reset}`);
  } else {
    for (const rec of recommendations) {
      console.log(`  ${rec}`);
    }
  }

  // Generate report
  const report: RedisReport = {
    timestamp: new Date().toISOString(),
    config,
    connection: {
      latencyMs: connectLatency,
      serverInfo,
    },
    operations,
    cacheAnalysis,
    recommendations,
  };

  // Save report
  const outputDir = 'tests/performance/reports';
  fs.mkdirSync(outputDir, { recursive: true });
  const outputFile = path.join(outputDir, `redis_benchmark_${Date.now()}.json`);
  fs.writeFileSync(outputFile, JSON.stringify(report, null, 2));
  console.log(`\n${colors.green}📊 Report saved to: ${outputFile}${colors.reset}`);

  // Cleanup and close
  await redis.quit();

  console.log('\n' + '═'.repeat(70) + '\n');
}

main().catch((error) => {
  console.error(`${colors.red}Benchmark failed:${colors.reset}`, error);
  process.exit(1);
});
