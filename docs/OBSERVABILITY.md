# Observability Setup Guide

## Architecture

```
App (OpenTelemetry SDK) ──→ OTLP Exporter ──→ Grafana Cloud
  ├── Traces ──→ Grafana Tempo
  ├── Metrics ──→ Grafana Mimir
  └── Logs (Pino) ──→ Grafana Loki
```

## 1. Grafana Cloud Setup (Free Tier)

Free tier includes: 10K metric series, 50GB logs, 50GB traces.

1. Sign up at https://grafana.com/products/cloud/
2. Note your instance URL, org ID, and API token
3. Configure environment variables (see `.env.example`)

## 2. Environment Variables

```bash
# OpenTelemetry (Traces + Metrics → Tempo + Mimir)
OTEL_ENABLED=true
METRICS_ENABLED=true
OTEL_SERVICE_NAME=agentic-commerce
OTEL_EXPORTER_OTLP_ENDPOINT=https://otlp-gateway-prod-us-central-0.grafana.net/otlp
OTEL_EXPORTER_OTLP_HEADERS=Authorization=Basic <base64(instanceId:apiToken)>

# Logs (Pino → Loki)
LOKI_HOST=https://logs-prod-us-central1.grafana.net
LOKI_USERNAME=<your-loki-instance-id>
LOKI_PASSWORD=<your-grafana-api-token>
```

## 3. Dashboards

Import the JSON files from `grafana/dashboards/` into Grafana:

| Dashboard | File | Purpose |
|-----------|------|---------|
| Operations | `operations.json` | Request rate, errors, latency, infra health |
| Business | `business.json` | MCP calls, checkout funnel, revenue, merchants |
| Security | `security.json` | Rate limits, auth failures, injection blocks |

**To import:** Grafana UI → Dashboards → Import → Upload JSON file.

## 4. Alerts

Alert rules are defined in `grafana/alerts/alerts.yml`. Configure notification channels:

| Alert | Condition | Channel |
|-------|-----------|---------|
| High error rate | > 5% for 5 min | Slack + Email |
| High latency | p99 > 2s for 10 min | Slack + Email |
| Health check down | DOWN for 1 min | PagerDuty/SMS |
| Zero MCP requests | 0 req/1h (business hours) | Slack |

## 5. Health Check Endpoints

| Endpoint | Purpose | Use |
|----------|---------|-----|
| `GET /health` | Liveness probe | K8s liveness, uptime monitors |
| `GET /health/ready` | Readiness probe | K8s readiness, deploy gates |
| `GET /health/detailed` | Full diagnostics | Grafana dashboard, debugging |

`/health/detailed` returns per-component status with latencies for PostgreSQL, Redis, memory, and Shopify API.

## 6. Key Metrics Reference

Metrics are defined in `src/lib/metrics.ts` with prefix `agentic_`:

### HTTP
- `agentic_http_request_duration_seconds` (histogram)
- `agentic_http_requests_total` (counter)

### MCP Tools
- `agentic_mcp_tool_calls_total` (counter, labels: tool, status)
- `agentic_mcp_tool_duration_seconds` (histogram)

### Business
- `agentic_checkout_created_total`, `agentic_checkout_completed_total`
- `agentic_checkout_revenue_total`
- `agentic_ai_recommendations_total`

### Infrastructure
- `agentic_redis_connection_status` (gauge: 1=up, 0=down)
- `agentic_postgres_connection_status` (gauge)
- `agentic_circuit_breaker_state` (gauge: 0=closed, 1=open, 2=half-open)

### Recommendation Feedback Loop
- `agentic_reco_shown_total`, `agentic_reco_clicked_total`
- `agentic_reco_feedback_score`, `agentic_reco_diversity_injected_total`
