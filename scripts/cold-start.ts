#!/usr/bin/env npx ts-node
/**
 * Cold Start Measurement Script — Agentic Commerce Engine
 * ═══════════════════════════════════════════════════════════════════════════
 * Measures the time between server start and first MCP request served
 * 
 * Usage:
 *   npx ts-node scripts/cold-start.ts [--runs 5] [--port 3000]
 * 
 * Output:
 *   - Time to process ready
 *   - Time to first /health response
 *   - Time to first /mcp/message response
 *   - Total cold start time
 */

import { spawn, ChildProcess } from 'child_process';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { performance } from 'perf_hooks';

// ─── Configuration ──────────────────────────────────────────────────────────

interface ColdStartConfig {
  runs: number;
  port: number;
  timeout: number;
  pollInterval: number;
  serverCommand: string;
  serverArgs: string[];
}

interface ColdStartResult {
  run: number;
  processSpawnMs: number;
  processReadyMs: number;
  firstHealthMs: number;
  firstMcpMs: number;
  totalColdStartMs: number;
  success: boolean;
  error?: string;
}

interface ColdStartReport {
  timestamp: string;
  config: ColdStartConfig;
  results: ColdStartResult[];
  summary: {
    runs: number;
    successful: number;
    failed: number;
    avgProcessReady: number;
    avgFirstHealth: number;
    avgFirstMcp: number;
    avgTotalColdStart: number;
    minTotalColdStart: number;
    maxTotalColdStart: number;
  };
}

const DEFAULT_CONFIG: ColdStartConfig = {
  runs: 5,
  port: 3000,
  timeout: 60000,
  pollInterval: 50,
  serverCommand: 'node',
  serverArgs: ['dist/server.js'],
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

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ─── HTTP Helpers ───────────────────────────────────────────────────────────

async function makeRequest(url: string, method: string, body?: string): Promise<{ success: boolean; statusCode: number; duration: number }> {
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
      timeout: 5000,
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        resolve({
          success: res.statusCode !== undefined && res.statusCode >= 200 && res.statusCode < 400,
          statusCode: res.statusCode || 0,
          duration: performance.now() - start,
        });
      });
    });

    req.on('error', () => {
      resolve({
        success: false,
        statusCode: 0,
        duration: performance.now() - start,
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({
        success: false,
        statusCode: 0,
        duration: performance.now() - start,
      });
    });

    if (body) {
      req.write(body);
    }
    req.end();
  });
}

async function waitForHealth(baseUrl: string, timeout: number, pollInterval: number): Promise<{ success: boolean; timeMs: number }> {
  const start = performance.now();
  
  while ((performance.now() - start) < timeout) {
    const result = await makeRequest(`${baseUrl}/health`, 'GET');
    if (result.success) {
      return { success: true, timeMs: performance.now() - start };
    }
    await sleep(pollInterval);
  }
  
  return { success: false, timeMs: timeout };
}

async function measureFirstMcp(baseUrl: string): Promise<{ success: boolean; timeMs: number }> {
  const mcpBody = JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: {
      name: 'search_catalog',
      arguments: { query: 'test', limit: 1 },
    },
  });

  const start = performance.now();
  const result = await makeRequest(`${baseUrl}/mcp/message`, 'POST', mcpBody);
  
  return {
    success: result.success,
    timeMs: result.duration,
  };
}

// ─── Process Management ─────────────────────────────────────────────────────

function killProcess(proc: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (!proc.killed) {
      proc.kill('SIGTERM');
      setTimeout(() => {
        if (!proc.killed) {
          proc.kill('SIGKILL');
        }
        resolve();
      }, 2000);
    } else {
      resolve();
    }

    proc.on('exit', () => resolve());
  });
}

async function checkPortAvailable(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = http.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on('error', () => resolve(false));
  });
}

async function waitForPortFree(port: number, timeout: number): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await checkPortAvailable(port)) {
      return true;
    }
    await sleep(100);
  }
  return false;
}

// ─── Cold Start Measurement ─────────────────────────────────────────────────

async function measureColdStart(config: ColdStartConfig, runNumber: number): Promise<ColdStartResult> {
  const baseUrl = `http://localhost:${config.port}`;
  const result: ColdStartResult = {
    run: runNumber,
    processSpawnMs: 0,
    processReadyMs: 0,
    firstHealthMs: 0,
    firstMcpMs: 0,
    totalColdStartMs: 0,
    success: false,
  };

  console.log(`\n${colors.blue}Run ${runNumber}/${config.runs}${colors.reset}`);

  // Ensure port is free
  console.log(`  Checking port ${config.port}...`);
  const portFree = await waitForPortFree(config.port, 5000);
  if (!portFree) {
    result.error = `Port ${config.port} is still in use`;
    console.log(`  ${colors.red}❌ ${result.error}${colors.reset}`);
    return result;
  }

  const overallStart = performance.now();
  let serverProcess: ChildProcess | null = null;

  try {
    // Spawn server process
    console.log(`  Starting server...`);
    const spawnStart = performance.now();
    
    serverProcess = spawn(config.serverCommand, config.serverArgs, {
      cwd: process.cwd(),
      env: {
        ...process.env,
        PORT: String(config.port),
        NODE_ENV: 'production',
        LOG_LEVEL: 'error',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    result.processSpawnMs = performance.now() - spawnStart;

    // Wait for "ready" indicator in stdout
    const readyPromise = new Promise<number>((resolve) => {
      const readyStart = performance.now();
      
      serverProcess?.stdout?.on('data', (data: Buffer) => {
        const output = data.toString();
        if (output.includes('listening') || output.includes('started') || output.includes('ready')) {
          resolve(performance.now() - readyStart);
        }
      });

      // Fallback: resolve when health check passes
      setTimeout(() => resolve(0), config.timeout);
    });

    // Wait for health endpoint
    console.log(`  Waiting for health endpoint...`);
    const healthResult = await waitForHealth(baseUrl, config.timeout, config.pollInterval);
    
    if (!healthResult.success) {
      result.error = 'Health endpoint did not respond in time';
      console.log(`  ${colors.red}❌ ${result.error}${colors.reset}`);
      return result;
    }

    result.firstHealthMs = healthResult.timeMs;
    result.processReadyMs = await readyPromise || result.firstHealthMs;
    console.log(`  ${colors.green}✓ Health OK${colors.reset} (${result.firstHealthMs.toFixed(0)}ms)`);

    // Measure first MCP request
    console.log(`  Testing first MCP request...`);
    const mcpResult = await measureFirstMcp(baseUrl);
    
    if (!mcpResult.success) {
      result.error = 'First MCP request failed';
      console.log(`  ${colors.yellow}⚠ MCP request failed${colors.reset}`);
      result.firstMcpMs = mcpResult.timeMs;
    } else {
      result.firstMcpMs = mcpResult.timeMs;
      console.log(`  ${colors.green}✓ MCP OK${colors.reset} (${result.firstMcpMs.toFixed(0)}ms)`);
    }

    result.totalColdStartMs = performance.now() - overallStart;
    result.success = true;

    console.log(`  ${colors.cyan}Total cold start: ${result.totalColdStartMs.toFixed(0)}ms${colors.reset}`);

  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error);
    console.log(`  ${colors.red}❌ Error: ${result.error}${colors.reset}`);
  } finally {
    // Cleanup: kill server process
    if (serverProcess) {
      console.log(`  Stopping server...`);
      await killProcess(serverProcess);
      await sleep(500); // Give OS time to release port
    }
  }

  return result;
}

// ─── Main ───────────────────────────────────────────────────────────────────

async function parseArgs(): Promise<ColdStartConfig> {
  const args = process.argv.slice(2);
  const config = { ...DEFAULT_CONFIG };

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--runs':
      case '-r':
        config.runs = parseInt(args[++i]);
        break;
      case '--port':
      case '-p':
        config.port = parseInt(args[++i]);
        break;
      case '--timeout':
      case '-t':
        config.timeout = parseInt(args[++i]);
        break;
      case '--command':
        config.serverCommand = args[++i];
        break;
      case '--args':
        config.serverArgs = args[++i].split(' ');
        break;
      case '--help':
      case '-h':
        console.log(`
Usage: npx ts-node scripts/cold-start.ts [options]

Options:
  -r, --runs <n>       Number of measurement runs (default: 5)
  -p, --port <port>    Server port (default: 3000)
  -t, --timeout <ms>   Timeout per run in ms (default: 60000)
  --command <cmd>      Server command (default: node)
  --args <args>        Server arguments (default: dist/server.js)
  -h, --help           Show this help

Example:
  npx ts-node scripts/cold-start.ts --runs 10 --port 3001
`);
        process.exit(0);
    }
  }

  return config;
}

async function main(): Promise<void> {
  const config = await parseArgs();

  printHeader('Cold Start Measurement — Agentic Commerce Engine');

  console.log('Configuration:');
  console.log(`  Runs:    ${config.runs}`);
  console.log(`  Port:    ${config.port}`);
  console.log(`  Timeout: ${config.timeout}ms`);
  console.log(`  Command: ${config.serverCommand} ${config.serverArgs.join(' ')}`);

  // Check if build exists
  const serverFile = path.join(process.cwd(), config.serverArgs[0]);
  if (!fs.existsSync(serverFile)) {
    console.log(`\n${colors.yellow}⚠ Server file not found: ${serverFile}${colors.reset}`);
    console.log(`${colors.dim}  Run 'npm run build' first${colors.reset}`);
    process.exit(1);
  }

  const results: ColdStartResult[] = [];

  printSection('Running Cold Start Measurements');

  for (let i = 1; i <= config.runs; i++) {
    const result = await measureColdStart(config, i);
    results.push(result);
    
    // Wait between runs
    if (i < config.runs) {
      await sleep(2000);
    }
  }

  // Calculate summary
  printSection('Results Summary');

  const successful = results.filter(r => r.success);
  const failed = results.filter(r => !r.success);

  if (successful.length === 0) {
    console.log(`${colors.red}❌ All ${config.runs} runs failed${colors.reset}`);
    process.exit(1);
  }

  const avgProcessReady = successful.reduce((a, b) => a + b.processReadyMs, 0) / successful.length;
  const avgFirstHealth = successful.reduce((a, b) => a + b.firstHealthMs, 0) / successful.length;
  const avgFirstMcp = successful.reduce((a, b) => a + b.firstMcpMs, 0) / successful.length;
  const avgTotal = successful.reduce((a, b) => a + b.totalColdStartMs, 0) / successful.length;
  const minTotal = Math.min(...successful.map(r => r.totalColdStartMs));
  const maxTotal = Math.max(...successful.map(r => r.totalColdStartMs));

  console.log(`\n  ${'Metric'.padEnd(30)} ${'Value'.padStart(12)}`);
  console.log(`  ${'─'.repeat(42)}`);
  console.log(`  ${'Successful runs'.padEnd(30)} ${colors.green}${successful.length}/${config.runs}${colors.reset}`);
  console.log(`  ${'Failed runs'.padEnd(30)} ${failed.length > 0 ? colors.red : ''}${failed.length}/${config.runs}${colors.reset}`);
  console.log(`  ${'─'.repeat(42)}`);
  console.log(`  ${'Avg Process Ready'.padEnd(30)} ${avgProcessReady.toFixed(0)}ms`);
  console.log(`  ${'Avg First Health Response'.padEnd(30)} ${avgFirstHealth.toFixed(0)}ms`);
  console.log(`  ${'Avg First MCP Response'.padEnd(30)} ${avgFirstMcp.toFixed(0)}ms`);
  console.log(`  ${'─'.repeat(42)}`);
  console.log(`  ${'Avg Total Cold Start'.padEnd(30)} ${colors.cyan}${avgTotal.toFixed(0)}ms${colors.reset}`);
  console.log(`  ${'Min Total Cold Start'.padEnd(30)} ${minTotal.toFixed(0)}ms`);
  console.log(`  ${'Max Total Cold Start'.padEnd(30)} ${maxTotal.toFixed(0)}ms`);

  // Generate report
  const report: ColdStartReport = {
    timestamp: new Date().toISOString(),
    config,
    results,
    summary: {
      runs: config.runs,
      successful: successful.length,
      failed: failed.length,
      avgProcessReady,
      avgFirstHealth,
      avgFirstMcp,
      avgTotalColdStart: avgTotal,
      minTotalColdStart: minTotal,
      maxTotalColdStart: maxTotal,
    },
  };

  // Save report
  const outputDir = 'tests/performance/reports';
  fs.mkdirSync(outputDir, { recursive: true });
  const outputFile = path.join(outputDir, `cold_start_${Date.now()}.json`);
  fs.writeFileSync(outputFile, JSON.stringify(report, null, 2));
  console.log(`\n${colors.green}📊 Report saved to: ${outputFile}${colors.reset}`);

  // Performance assessment
  console.log('\n' + '═'.repeat(70));
  
  const issues: string[] = [];
  if (avgTotal > 5000) issues.push(`Cold start (${avgTotal.toFixed(0)}ms) exceeds 5s target`);
  if (avgFirstHealth > 3000) issues.push(`First health response (${avgFirstHealth.toFixed(0)}ms) exceeds 3s target`);
  if (avgFirstMcp > 1000) issues.push(`First MCP response (${avgFirstMcp.toFixed(0)}ms) exceeds 1s target`);

  if (issues.length === 0) {
    console.log(`${colors.green}${colors.bold}✅ Cold start performance within acceptable limits${colors.reset}`);
  } else {
    console.log(`${colors.yellow}${colors.bold}⚠️  Performance issues detected:${colors.reset}`);
    issues.forEach(issue => console.log(`${colors.yellow}   - ${issue}${colors.reset}`));
  }
  console.log('═'.repeat(70) + '\n');
}

main().catch(console.error);
