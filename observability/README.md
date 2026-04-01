# Observability Stack - Agentic Commerce Engine

## Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│                        Application                                │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐  │
│  │   Traces    │  │   Metrics   │  │         Logs            │  │
│  │ (OTEL SDK)  │  │ (OTEL SDK)  │  │ (Pino + Loki Transport) │  │
│  └──────┬──────┘  └──────┬──────┘  └────────────┬────────────┘  │
└─────────┼────────────────┼─────────────────────┼────────────────┘
          │                │                      │
          ▼                ▼                      ▼
┌──────────────────────────────────────────────────────────────────┐
│                      Grafana Cloud                                │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐  │
│  │    Tempo    │  │  Prometheus │  │          Loki           │  │
│  │  (Traces)   │  │  (Metrics)  │  │         (Logs)          │  │
│  └──────┬──────┘  └──────┬──────┘  └────────────┬────────────┘  │
│         │                │                      │                │
│         └────────────────┼──────────────────────┘                │
│                          ▼                                        │
│                   ┌─────────────┐                                │
│                   │   Grafana   │                                │
│                   │ Dashboards  │                                │
│                   └─────────────┘                                │
└──────────────────────────────────────────────────────────────────┘
```

## Quick Start

### 1. Create Grafana Cloud Account (Free Tier)

1. Go to https://grafana.com/products/cloud/
2. Sign up for free tier (includes 50GB logs, 10K metrics, 50GB traces/month)
3. Get your credentials from **My Account > Grafana Cloud Portal**

### 2. Configure Environment Variables

Add these to your `.env` file (see `OBSERVABILITY_ENV_VARS.md` for details):

```bash
# Grafana Cloud OTLP
OTEL_ENABLED=true
OTEL_EXPORTER_OTLP_ENDPOINT=https://otlp-gateway-prod-us-central-0.grafana.net/otlp
OTEL_EXPORTER_OTLP_HEADERS="Authorization=Basic <base64(instanceId:apiKey)>"

# Grafana Loki
LOKI_ENABLED=true
LOKI_HOST=https://logs-prod-us-central1.grafana.net
LOKI_USERNAME=<your-loki-user-id>
LOKI_PASSWORD=<your-grafana-cloud-api-key>
```

### 3. Install Dependencies

```bash
npm install @opentelemetry/api \
  @opentelemetry/sdk-node \
  @opentelemetry/auto-instrumentations-node \
  @opentelemetry/exporter-trace-otlp-http \
  @opentelemetry/exporter-metrics-otlp-http \
  @opentelemetry/sdk-metrics \
  pino-loki
```

### 4. Import Dashboards

1. Go to your Grafana Cloud instance
2. Navigate to Dashboards > Import
3. Import each JSON file from `dashboards/` folder

### 5. Configure Alerts

1. Go to Alerting > Alert rules
2. Import rules from `alerts/` folder
3. Configure notification channels (Slack, Email, PagerDuty)

## Files

- `dashboards/` - Grafana dashboard JSON files
- `alerts/` - Alerting rules configuration
- `OBSERVABILITY_ENV_VARS.md` - Complete environment variable documentation
- `DEPLOYMENT_GUIDE.md` - Railway deployment guide

## Dashboards

| Dashboard | Description |
|-----------|-------------|
| Overview | RPS, latency percentiles, error rate, uptime |
| MCP Tools | Per-tool metrics, latency, error rates |
| Merchants | Volume by merchant, error breakdown |
| Business | Checkout funnel, conversion, revenue |

## Alerts

| Alert | Condition | Severity |
|-------|-----------|----------|
| High Latency | p99 > 2s for 5min | Warning |
| High Error Rate | >5% errors for 5min | Critical |
| Redis Down | Connection failed | Critical |
| Circuit Breaker | Tripped | Warning |
| Zero Traffic | No requests for 15min | Warning |
