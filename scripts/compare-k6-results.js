#!/usr/bin/env node
/**
 * K6 Results Comparator
 * ═══════════════════════════════════════════════════════════════════════════
 * Compares k6 test results with baseline and fails if regression exceeds threshold
 * 
 * Usage:
 *   node compare-k6-results.js --baseline baseline.json --current current.json --threshold 10
 */

import fs from 'fs';
import path from 'path';

// ─── Configuration ──────────────────────────────────────────────────────────

const METRICS_TO_COMPARE = [
  { key: 'http_req_duration', subKey: 'med', label: 'HTTP Request Duration (median)', higherIsBad: true },
  { key: 'http_req_duration', subKey: 'p(95)', label: 'HTTP Request Duration (p95)', higherIsBad: true },
  { key: 'http_req_duration', subKey: 'p(99)', label: 'HTTP Request Duration (p99)', higherIsBad: true },
  { key: 'http_req_failed', subKey: 'rate', label: 'HTTP Request Failed Rate', higherIsBad: true },
  { key: 'http_reqs', subKey: 'rate', label: 'HTTP Requests/sec', higherIsBad: false },
  { key: 'iteration_duration', subKey: 'med', label: 'Iteration Duration (median)', higherIsBad: true },
  { key: 'iteration_duration', subKey: 'p(95)', label: 'Iteration Duration (p95)', higherIsBad: true },
  { key: 'checks', subKey: 'rate', label: 'Check Pass Rate', higherIsBad: false },
  { key: 'mcp_search_latency', subKey: 'med', label: 'MCP Search Latency (median)', higherIsBad: true },
  { key: 'health_latency', subKey: 'med', label: 'Health Latency (median)', higherIsBad: true },
];

// ─── Utilities ──────────────────────────────────────────────────────────────

const colors = {
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  reset: '\x1b[0m',
  bold: '\x1b[1m'
};

function printHeader(text) {
  console.log(`\n${colors.blue}${colors.bold}═══════════════════════════════════════════════════════════════${colors.reset}`);
  console.log(`${colors.blue}${colors.bold}  ${text}${colors.reset}`);
  console.log(`${colors.blue}${colors.bold}═══════════════════════════════════════════════════════════════${colors.reset}\n`);
}

function printSuccess(text) {
  console.log(`${colors.green}✅ ${text}${colors.reset}`);
}

function printWarning(text) {
  console.log(`${colors.yellow}⚠️  ${text}${colors.reset}`);
}

function printError(text) {
  console.log(`${colors.red}❌ ${text}${colors.reset}`);
}

function parseArgs() {
  const args = process.argv.slice(2);
  const parsed = {
    baseline: null,
    current: null,
    threshold: 10,
    outputJson: null
  };

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--baseline':
        parsed.baseline = args[++i];
        break;
      case '--current':
        parsed.current = args[++i];
        break;
      case '--threshold':
        parsed.threshold = parseFloat(args[++i]);
        break;
      case '--output-json':
        parsed.outputJson = args[++i];
        break;
    }
  }

  return parsed;
}

function loadJsonFile(filePath) {
  const absolutePath = path.resolve(filePath);
  if (!fs.existsSync(absolutePath)) {
    throw new Error(`File not found: ${absolutePath}`);
  }
  const content = fs.readFileSync(absolutePath, 'utf-8');
  return JSON.parse(content);
}

function getMetricValue(data, key, subKey) {
  const metrics = data.metrics || data;
  if (!metrics[key]) return null;
  
  const metric = metrics[key];
  if (metric.values && metric.values[subKey] !== undefined) {
    return metric.values[subKey];
  }
  if (metric[subKey] !== undefined) {
    return metric[subKey];
  }
  return null;
}

function calculateRegression(baseline, current, higherIsBad) {
  if (baseline === null || baseline === 0) return null;
  if (current === null) return null;

  const diff = current - baseline;
  const percentage = (diff / Math.abs(baseline)) * 100;

  // If higher is bad, positive percentage means regression
  // If higher is good (like throughput), negative percentage means regression
  return higherIsBad ? percentage : -percentage;
}

function formatValue(value, isRate = false) {
  if (value === null) return 'N/A';
  if (isRate) return `${(value * 100).toFixed(2)}%`;
  if (value < 1) return value.toFixed(4);
  if (value < 100) return value.toFixed(2);
  return value.toFixed(0);
}

function formatChange(percentage) {
  if (percentage === null) return 'N/A';
  const sign = percentage > 0 ? '+' : '';
  return `${sign}${percentage.toFixed(2)}%`;
}

// ─── Main Comparison Logic ──────────────────────────────────────────────────

function compareResults(baseline, current, threshold) {
  const results = {
    passed: true,
    regressions: [],
    improvements: [],
    unchanged: [],
    comparisons: []
  };

  console.log('Metric Comparison Results:');
  console.log('─'.repeat(80));
  console.log(
    'Metric'.padEnd(35) +
    'Baseline'.padStart(12) +
    'Current'.padStart(12) +
    'Change'.padStart(12) +
    'Status'.padStart(9)
  );
  console.log('─'.repeat(80));

  for (const metric of METRICS_TO_COMPARE) {
    const baselineValue = getMetricValue(baseline, metric.key, metric.subKey);
    const currentValue = getMetricValue(current, metric.key, metric.subKey);
    
    if (baselineValue === null && currentValue === null) {
      continue;
    }

    const regression = calculateRegression(baselineValue, currentValue, metric.higherIsBad);
    const isRate = metric.subKey === 'rate' || metric.key.includes('rate');
    
    const comparison = {
      metric: metric.label,
      key: `${metric.key}.${metric.subKey}`,
      baseline: baselineValue,
      current: currentValue,
      change: regression,
      higherIsBad: metric.higherIsBad
    };
    results.comparisons.push(comparison);

    let status = '  OK';
    let statusColor = colors.green;

    if (regression !== null) {
      if (regression > threshold) {
        status = ' FAIL';
        statusColor = colors.red;
        results.regressions.push(comparison);
        results.passed = false;
      } else if (regression > threshold / 2) {
        status = ' WARN';
        statusColor = colors.yellow;
      } else if (regression < -threshold / 2) {
        status = ' GOOD';
        statusColor = colors.green;
        results.improvements.push(comparison);
      } else {
        results.unchanged.push(comparison);
      }
    }

    console.log(
      metric.label.substring(0, 34).padEnd(35) +
      formatValue(baselineValue, isRate).padStart(12) +
      formatValue(currentValue, isRate).padStart(12) +
      formatChange(regression).padStart(12) +
      `${statusColor}${status}${colors.reset}`.padStart(9 + statusColor.length + colors.reset.length)
    );
  }

  console.log('─'.repeat(80));
  
  return results;
}

function generateReport(results, threshold) {
  console.log('\n📊 Summary:');
  console.log(`   Regression Threshold: ${threshold}%`);
  console.log(`   Regressions: ${results.regressions.length}`);
  console.log(`   Improvements: ${results.improvements.length}`);
  console.log(`   Unchanged: ${results.unchanged.length}`);

  if (results.regressions.length > 0) {
    console.log('\n🔴 Regressions detected:');
    for (const reg of results.regressions) {
      console.log(`   - ${reg.metric}: ${formatChange(reg.change)} (threshold: ${threshold}%)`);
    }
  }

  if (results.improvements.length > 0) {
    console.log('\n🟢 Improvements:');
    for (const imp of results.improvements) {
      console.log(`   - ${imp.metric}: ${formatChange(imp.change)}`);
    }
  }

  return {
    timestamp: new Date().toISOString(),
    threshold,
    passed: results.passed,
    summary: {
      regressions: results.regressions.length,
      improvements: results.improvements.length,
      unchanged: results.unchanged.length
    },
    comparisons: results.comparisons,
    regressionDetails: results.regressions,
    improvementDetails: results.improvements
  };
}

// ─── Entry Point ────────────────────────────────────────────────────────────

function main() {
  const args = parseArgs();

  if (!args.baseline || !args.current) {
    console.error('Usage: node compare-k6-results.js --baseline <file> --current <file> [--threshold <percent>]');
    process.exit(1);
  }

  printHeader('K6 Performance Regression Analysis');

  console.log(`Baseline: ${args.baseline}`);
  console.log(`Current:  ${args.current}`);
  console.log(`Threshold: ${args.threshold}%\n`);

  try {
    const baselineData = loadJsonFile(args.baseline);
    const currentData = loadJsonFile(args.current);

    const results = compareResults(baselineData, currentData, args.threshold);
    const report = generateReport(results, args.threshold);

    // Save JSON report if requested
    if (args.outputJson) {
      fs.writeFileSync(args.outputJson, JSON.stringify(report, null, 2));
      console.log(`\n📄 Report saved to: ${args.outputJson}`);
    }

    // Final verdict
    console.log('\n' + '═'.repeat(80));
    if (results.passed) {
      printSuccess(`Performance test PASSED — No regressions exceeding ${args.threshold}%`);
      process.exit(0);
    } else {
      printError(`Performance test FAILED — ${results.regressions.length} regression(s) exceed ${args.threshold}% threshold`);
      process.exit(1);
    }
  } catch (error) {
    printError(`Error: ${error.message}`);
    process.exit(1);
  }
}

main();
