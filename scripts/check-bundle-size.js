#!/usr/bin/env node
/**
 * Bundle Size Budget Checker — Agentic Commerce Engine
 * ═══════════════════════════════════════════════════════════════════════════
 * Validates that the frontend build stays within the 500KB gzipped budget
 * 
 * Usage:
 *   node scripts/check-bundle-size.js [--max-size 500] [--dir frontend/dist]
 */

import fs from 'fs';
import path from 'path';
import { gzipSync } from 'zlib';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ─── Configuration ──────────────────────────────────────────────────────────

const DEFAULT_MAX_SIZE_KB = 500;
const DEFAULT_DIST_DIR = 'frontend/dist';

// File extensions to measure
const MEASURABLE_EXTENSIONS = ['.js', '.css', '.html'];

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

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function getGzipSize(content) {
  return gzipSync(content).length;
}

function getAllFiles(dir, extensions) {
  const files = [];
  
  if (!fs.existsSync(dir)) {
    return files;
  }
  
  const items = fs.readdirSync(dir, { withFileTypes: true });
  
  for (const item of items) {
    const fullPath = path.join(dir, item.name);
    
    if (item.isDirectory()) {
      files.push(...getAllFiles(fullPath, extensions));
    } else if (item.isFile()) {
      const ext = path.extname(item.name).toLowerCase();
      if (extensions.includes(ext)) {
        files.push(fullPath);
      }
    }
  }
  
  return files;
}

// ─── Analysis ───────────────────────────────────────────────────────────────

function analyzeBundle(distDir) {
  const files = getAllFiles(distDir, MEASURABLE_EXTENSIONS);
  const results = [];
  
  let totalRaw = 0;
  let totalGzip = 0;
  
  for (const file of files) {
    const content = fs.readFileSync(file);
    const rawSize = content.length;
    const gzipSize = getGzipSize(content);
    
    totalRaw += rawSize;
    totalGzip += gzipSize;
    
    results.push({
      file: path.relative(distDir, file),
      rawSize,
      gzipSize,
      extension: path.extname(file),
    });
  }
  
  // Sort by gzip size descending
  results.sort((a, b) => b.gzipSize - a.gzipSize);
  
  return {
    files: results,
    totalRaw,
    totalGzip,
    fileCount: files.length,
  };
}

function printReport(analysis, maxSizeKB) {
  const maxSizeBytes = maxSizeKB * 1024;
  const passed = analysis.totalGzip <= maxSizeBytes;
  const percentage = (analysis.totalGzip / maxSizeBytes * 100).toFixed(1);
  
  console.log(`\n${colors.cyan}${colors.bold}${'═'.repeat(70)}${colors.reset}`);
  console.log(`${colors.cyan}${colors.bold}  Bundle Size Analysis — Agentic Commerce Dashboard${colors.reset}`);
  console.log(`${colors.cyan}${colors.bold}${'═'.repeat(70)}${colors.reset}\n`);
  
  // Summary
  console.log(`${colors.blue}Budget:${colors.reset}         ${formatBytes(maxSizeBytes)} gzipped`);
  console.log(`${colors.blue}Actual:${colors.reset}         ${formatBytes(analysis.totalGzip)} gzipped (${percentage}% of budget)`);
  console.log(`${colors.blue}Raw Size:${colors.reset}       ${formatBytes(analysis.totalRaw)}`);
  console.log(`${colors.blue}Files:${colors.reset}          ${analysis.fileCount}`);
  console.log(`${colors.blue}Compression:${colors.reset}    ${((1 - analysis.totalGzip / analysis.totalRaw) * 100).toFixed(1)}%`);
  
  // Status
  console.log('');
  if (passed) {
    console.log(`${colors.green}${colors.bold}✅ PASSED — Bundle is within budget${colors.reset}`);
    const remaining = maxSizeBytes - analysis.totalGzip;
    console.log(`${colors.dim}   ${formatBytes(remaining)} remaining before limit${colors.reset}`);
  } else {
    console.log(`${colors.red}${colors.bold}❌ FAILED — Bundle exceeds budget${colors.reset}`);
    const over = analysis.totalGzip - maxSizeBytes;
    console.log(`${colors.red}   ${formatBytes(over)} over the ${formatBytes(maxSizeBytes)} limit${colors.reset}`);
  }
  
  // File breakdown
  console.log(`\n${colors.blue}${colors.bold}── Top Files by Size ${'─'.repeat(45)}${colors.reset}`);
  console.log(`${'File'.padEnd(45)} ${'Raw'.padStart(10)} ${'Gzipped'.padStart(10)}`);
  console.log('─'.repeat(70));
  
  const topFiles = analysis.files.slice(0, 15);
  for (const file of topFiles) {
    const truncatedName = file.file.length > 44 
      ? '...' + file.file.slice(-41) 
      : file.file;
    
    let color = '';
    if (file.gzipSize > 100 * 1024) color = colors.red;
    else if (file.gzipSize > 50 * 1024) color = colors.yellow;
    
    console.log(
      `${color}${truncatedName.padEnd(45)}${colors.reset} ` +
      `${formatBytes(file.rawSize).padStart(10)} ` +
      `${formatBytes(file.gzipSize).padStart(10)}`
    );
  }
  
  if (analysis.files.length > 15) {
    console.log(`${colors.dim}   ... and ${analysis.files.length - 15} more files${colors.reset}`);
  }
  
  // Breakdown by type
  console.log(`\n${colors.blue}${colors.bold}── By File Type ${'─'.repeat(50)}${colors.reset}`);
  
  const byType = {};
  for (const file of analysis.files) {
    const ext = file.extension || 'other';
    if (!byType[ext]) {
      byType[ext] = { rawSize: 0, gzipSize: 0, count: 0 };
    }
    byType[ext].rawSize += file.rawSize;
    byType[ext].gzipSize += file.gzipSize;
    byType[ext].count += 1;
  }
  
  console.log(`${'Type'.padEnd(10)} ${'Count'.padStart(8)} ${'Raw'.padStart(12)} ${'Gzipped'.padStart(12)} ${'% of Total'.padStart(12)}`);
  console.log('─'.repeat(60));
  
  for (const [ext, data] of Object.entries(byType).sort((a, b) => b[1].gzipSize - a[1].gzipSize)) {
    const pct = (data.gzipSize / analysis.totalGzip * 100).toFixed(1);
    console.log(
      `${ext.padEnd(10)} ` +
      `${String(data.count).padStart(8)} ` +
      `${formatBytes(data.rawSize).padStart(12)} ` +
      `${formatBytes(data.gzipSize).padStart(12)} ` +
      `${(pct + '%').padStart(12)}`
    );
  }
  
  console.log('\n' + '═'.repeat(70));
  
  return passed;
}

function generateJsonReport(analysis, maxSizeKB, outputPath) {
  const report = {
    timestamp: new Date().toISOString(),
    budget: {
      maxSizeKB,
      maxSizeBytes: maxSizeKB * 1024,
    },
    totals: {
      rawBytes: analysis.totalRaw,
      gzipBytes: analysis.totalGzip,
      fileCount: analysis.fileCount,
      compressionRatio: 1 - analysis.totalGzip / analysis.totalRaw,
    },
    passed: analysis.totalGzip <= maxSizeKB * 1024,
    files: analysis.files,
  };
  
  fs.writeFileSync(outputPath, JSON.stringify(report, null, 2));
  console.log(`\n${colors.green}📊 JSON report saved to: ${outputPath}${colors.reset}`);
}

// ─── Main ───────────────────────────────────────────────────────────────────

function parseArgs() {
  const args = process.argv.slice(2);
  const config = {
    maxSizeKB: DEFAULT_MAX_SIZE_KB,
    distDir: DEFAULT_DIST_DIR,
    outputJson: null,
  };
  
  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--max-size':
        config.maxSizeKB = parseInt(args[++i]);
        break;
      case '--dir':
        config.distDir = args[++i];
        break;
      case '--output-json':
        config.outputJson = args[++i];
        break;
      case '--help':
      case '-h':
        console.log(`
Usage: node scripts/check-bundle-size.js [options]

Options:
  --max-size <KB>      Maximum allowed gzipped size in KB (default: 500)
  --dir <path>         Path to dist directory (default: frontend/dist)
  --output-json <path> Save detailed report as JSON
  -h, --help           Show this help

Examples:
  node scripts/check-bundle-size.js
  node scripts/check-bundle-size.js --max-size 600 --dir dist
  node scripts/check-bundle-size.js --output-json bundle-report.json
`);
        process.exit(0);
    }
  }
  
  return config;
}

function main() {
  const config = parseArgs();
  const projectRoot = path.resolve(__dirname, '..');
  const distDir = path.resolve(projectRoot, config.distDir);
  
  if (!fs.existsSync(distDir)) {
    console.error(`${colors.red}❌ Dist directory not found: ${distDir}${colors.reset}`);
    console.error(`${colors.dim}   Run 'npm run build' in the frontend directory first${colors.reset}`);
    process.exit(1);
  }
  
  const analysis = analyzeBundle(distDir);
  
  if (analysis.fileCount === 0) {
    console.error(`${colors.red}❌ No bundle files found in: ${distDir}${colors.reset}`);
    process.exit(1);
  }
  
  const passed = printReport(analysis, config.maxSizeKB);
  
  if (config.outputJson) {
    generateJsonReport(analysis, config.maxSizeKB, config.outputJson);
  }
  
  process.exit(passed ? 0 : 1);
}

main();
