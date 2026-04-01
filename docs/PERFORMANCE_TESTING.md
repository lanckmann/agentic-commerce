# Performance Testing & Profiling Guide

> Agentic Commerce Engine — Performance Testing Infrastructure

## Overview

This document describes the performance testing and profiling tools available for the Agentic Commerce Engine.

## Table of Contents

1. [K6 Performance Tests](#k6-performance-tests)
2. [CI/CD Performance Regression](#cicd-performance-regression)
3. [Clinic.js Profiling](#clinicjs-profiling)
4. [Local Profiling](#local-profiling)
5. [Bundle Size Budget](#bundle-size-budget)
6. [Cold Start Measurement](#cold-start-measurement)

---

## K6 Performance Tests

### Available Test Types

| Type | VUs | Duration | Purpose |
|------|-----|----------|---------|
| **Smoke** | 1 | 30s | Validate endpoints work under minimal load |
| **Load** | 50 | 5min | Standard load test with ramp-up/down |
| **Stress** | 200 | 5min | Find breaking points and recovery behavior |
| **Soak** | 20 | 30min | Detect memory leaks and degradation over time |

### Running Tests Locally

```bash
# Run smoke test against local server
npm run test:perf:smoke

# Run load test
npm run test:perf:load

# Run all performance tests
npm run test:perf
```

### Running Tests Against Staging

```bash
# Run smoke test against staging
npm run test:perf:staging

# Run and save as baseline
npm run test:perf:staging:baseline

# Run and compare with baseline (fails if >10% regression)
npm run test:perf:staging:compare
```

### Manual Execution with Options

```bash
# Custom staging URL
./scripts/k6-staging.sh smoke --url https://custom-staging.example.com

# Custom regression threshold (15%)
./scripts/k6-staging.sh load --compare --threshold 15

# Run all test types
./scripts/k6-staging.sh all --save-baseline
```

### Baseline Management

Baselines are stored in `tests/performance/baselines/` as JSON files:
- `smoke_baseline.json`
- `load_baseline.json`
- `stress_baseline.json`

To update baselines after intentional performance changes:
```bash
npm run test:perf:staging:baseline
```

---

## CI/CD Performance Regression

### Automatic Execution

Performance tests run automatically:
- **On staging deployment** — Triggered when deploy-staging workflow completes
- **Nightly** — 3:00 AM UTC daily
- **Manual** — Via workflow_dispatch

### Configuration

Located in `.github/workflows/performance.yml`

| Variable | Default | Description |
|----------|---------|-------------|
| `K6_THRESHOLD` | 10 | Regression threshold percentage |
| `STAGING_URL` | Railway staging | Target environment URL |

### Manual Trigger

1. Go to Actions → Performance Regression Tests
2. Click "Run workflow"
3. Select options:
   - Test type: smoke, load, stress, all
   - Save baseline: true/false
   - Regression threshold: 10 (default)

### Regression Detection

The pipeline compares these metrics:
- HTTP request duration (median, p95, p99)
- HTTP request failure rate
- Requests per second
- Check pass rate
- Custom latency metrics (MCP, health)

**Failure criteria:** Any metric regresses more than threshold percentage.

---

## Clinic.js Profiling

### Installation

```bash
npm install  # clinic and autocannon are in devDependencies
```

### Available Tools

| Tool | Purpose | Best For |
|------|---------|----------|
| **Doctor** | CPU/memory analysis | General bottleneck detection |
| **Flame** | CPU flame graph | Hot path analysis |
| **Bubbleprof** | Async visualization | I/O and async operation analysis |

### Usage

```bash
# Run doctor (manual load generation)
npm run profile:clinic:doctor

# Run flame graph
npm run profile:clinic:flame

# Run bubbleprof
npm run profile:clinic:bubbleprof

# Run all tools with automatic load generation
npm run profile:clinic:all
```

### Manual Options

```bash
# 2-minute profiling with auto-load
./scripts/clinic-profile.sh flame --load --duration 120

# Custom port
./scripts/clinic-profile.sh doctor --port 3001

# Custom output directory
./scripts/clinic-profile.sh all --output ./my-reports
```

### Reports

Reports are saved to `tests/performance/clinic-reports/` as HTML files.
Open in browser to view interactive visualizations.

---

## Local Profiling

### Quick Start

```bash
# Start server first
npm run dev

# In another terminal, run profiler
npm run profile:local
```

### Metrics Measured

| Metric | Description | Target |
|--------|-------------|--------|
| `/mcp/message` response time | Full request latency | p95 < 500ms |
| Heap memory | V8 heap usage | < 512MB |
| Event loop delay | Blocked event loop detection | max < 100ms |
| DB connections | Active connection count | Monitored |

### Options

```bash
# 200 iterations with 20 warmup
npx ts-node scripts/profile-local.ts --iterations 200 --warmup 20

# Custom URL
npx ts-node scripts/profile-local.ts --url http://localhost:3001
```

### Output

Results saved to `tests/performance/reports/profile_<timestamp>.json`

---

## Bundle Size Budget

### Budget Limits

| Metric | Limit | Enforcement |
|--------|-------|-------------|
| Total gzipped | **500KB** | Build fails if exceeded |
| Per-chunk warning | 500KB | Warning in build output |

### Checking Bundle Size

```bash
# Build frontend first
cd frontend && npm run build

# Check against budget
npm run bundle:check

# Or from frontend directory
npm run build:check-size
```

### Bundle Analysis

Generate interactive bundle visualization:

```bash
npm run bundle:analyze
```

Opens `frontend/dist/bundle-stats.html` with:
- Tree-map visualization
- Gzipped/Brotli sizes
- Module breakdown

### Chunk Splitting

The Vite config splits bundles into:
- `vendor-react` — React, React DOM, React Router
- `vendor-polaris` — Shopify Polaris
- `vendor-utils` — Zustand and utilities

---

## Cold Start Measurement

### Purpose

Measures time from server process spawn to first MCP request served.

### Usage

```bash
# Build first (measures production build)
npm run build

# Run cold start measurement (5 runs)
npm run profile:cold-start

# Custom number of runs
npx ts-node scripts/cold-start.ts --runs 10
```

### Metrics

| Metric | Description | Target |
|--------|-------------|--------|
| Process spawn | Time to spawn Node process | < 100ms |
| First health | Time until /health responds | < 3s |
| First MCP | Time for first /mcp/message | < 1s |
| **Total cold start** | Sum of above | < 5s |

### Output

Results saved to `tests/performance/reports/cold_start_<timestamp>.json`

---

## Performance Targets

### Response Time Targets

| Endpoint | p50 | p95 | p99 |
|----------|-----|-----|-----|
| `/health` | < 50ms | < 100ms | < 200ms |
| `/llms.txt` | < 100ms | < 200ms | < 300ms |
| `/mcp/message` | < 200ms | < 500ms | < 1000ms |
| `/api/dashboard/*` | < 300ms | < 500ms | < 1000ms |

### Resource Targets

| Metric | Target | Alert |
|--------|--------|-------|
| Memory (heap) | < 512MB | > 768MB |
| Event loop delay | < 50ms | > 100ms |
| Cold start | < 5s | > 10s |
| Bundle size | < 500KB | > 500KB |

---

## Troubleshooting

### K6 not found
```bash
# Install k6 globally
# macOS
brew install k6

# Windows (Chocolatey)
choco install k6

# Or use the bundled k6.exe in project root
```

### Clinic.js errors
```bash
# Ensure native dependencies are compiled
npm rebuild

# On Windows, may need Visual Studio Build Tools
```

### Port conflicts
```bash
# Check what's using port 3000
lsof -i :3000  # macOS/Linux
netstat -ano | findstr :3000  # Windows
```

---

## References

- [K6 Documentation](https://k6.io/docs/)
- [Clinic.js Documentation](https://clinicjs.org/)
- [Vite Build Optimization](https://vitejs.dev/guide/build.html)
