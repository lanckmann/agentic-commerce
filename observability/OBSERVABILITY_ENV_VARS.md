# Observability Environment Variables

Complete documentation for configuring observability in Railway and other platforms.

## OpenTelemetry Configuration

### Core Settings

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `OTEL_ENABLED` | Yes | `false` | Enable OpenTelemetry SDK |
| `OTEL_SERVICE_NAME` | No | `agentic-commerce` | Service name in traces |
| `OTEL_SAMPLING_RATE` | No | `0.1` (prod) / `1.0` (dev) | Trace sampling rate (0.0-1.0) |

### OTLP Exporter (Traces & Metrics)

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Yes | `http://localhost:4318` | OTLP collector endpoint |
| `OTEL_EXPORTER_OTLP_HEADERS` | Yes* | - | Authentication headers |
| `OTEL_EXPORTER_OTLP_PROTOCOL` | No | `http/protobuf` | Protocol (`http/protobuf` or `grpc`) |

*Required for Grafana Cloud

### Grafana Cloud OTLP Setup

```bash
# Get these from: Grafana Cloud Portal > Sending Data > OTLP/OpenTelemetry

# Endpoint (varies by region)
OTEL_EXPORTER_OTLP_ENDPOINT=https://otlp-gateway-prod-us-central-0.grafana.net/otlp

# Authentication: Base64 encode "instanceId:apiKey"
# Example: echo -n "123456:glc_xxx" | base64
OTEL_EXPORTER_OTLP_HEADERS="Authorization=Basic MTIzNDU2OmdsY194eHg="
```

### Region Endpoints

| Region | Endpoint |
|--------|----------|
| US Central | `https://otlp-gateway-prod-us-central-0.grafana.net/otlp` |
| US East | `https://otlp-gateway-prod-us-east-0.grafana.net/otlp` |
| EU West | `https://otlp-gateway-prod-eu-west-0.grafana.net/otlp` |
| EU North | `https://otlp-gateway-prod-eu-north-0.grafana.net/otlp` |
| AP Southeast | `https://otlp-gateway-prod-ap-southeast-0.grafana.net/otlp` |

## Grafana Loki Configuration (Logs)

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `LOKI_ENABLED` | No | `false` | Enable Loki log shipping |
| `LOKI_HOST` | Yes* | - | Loki push endpoint |
| `LOKI_USERNAME` | Yes* | - | Loki/Grafana Cloud user ID |
| `LOKI_PASSWORD` | Yes* | - | Grafana Cloud API key |
| `LOKI_BATCH_SIZE` | No | `100` | Logs per batch |
| `LOKI_BATCH_INTERVAL_MS` | No | `1000` | Batch interval (ms) |
| `LOKI_LABELS` | No | `{}` | Additional static labels (JSON) |

*Required when `LOKI_ENABLED=true`

### Grafana Cloud Loki Setup

```bash
# Get from: Grafana Cloud Portal > Loki > Send Logs

LOKI_ENABLED=true
LOKI_HOST=https://logs-prod-us-central1.grafana.net
LOKI_USERNAME=123456
LOKI_PASSWORD=glc_eyJvIjoiMTIzNDU2IiwidCI6InRlc3QifQ==
```

### Loki Region Endpoints

| Region | Endpoint |
|--------|----------|
| US Central | `https://logs-prod-us-central1.grafana.net` |
| US East | `https://logs-prod-us-east-0.grafana.net` |
| EU West | `https://logs-prod-eu-west-0.grafana.net` |
| EU North | `https://logs-prod-eu-north-0.grafana.net` |
| AP Southeast | `https://logs-prod-ap-southeast-0.grafana.net` |

## Custom Metrics Configuration

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `METRICS_ENABLED` | No | `true` | Enable custom metrics |
| `METRICS_PREFIX` | No | `agentic` | Metric name prefix |
| `METRICS_EXPORT_INTERVAL_MS` | No | `60000` | Export interval |

## Complete Railway Configuration

Copy and paste these into your Railway service variables:

```bash
# ═══════════════════════════════════════════════════════════════════
# OBSERVABILITY - Grafana Cloud
# ═══════════════════════════════════════════════════════════════════

# OpenTelemetry Core
OTEL_ENABLED=true
OTEL_SERVICE_NAME=agentic-commerce
OTEL_SAMPLING_RATE=0.1

# OTLP Exporter (Traces + Metrics)
OTEL_EXPORTER_OTLP_ENDPOINT=https://otlp-gateway-prod-us-central-0.grafana.net/otlp
OTEL_EXPORTER_OTLP_HEADERS=Authorization=Basic <YOUR_BASE64_CREDENTIALS>

# Loki (Logs)
LOKI_ENABLED=true
LOKI_HOST=https://logs-prod-us-central1.grafana.net
LOKI_USERNAME=<YOUR_LOKI_USER_ID>
LOKI_PASSWORD=<YOUR_GRAFANA_CLOUD_API_KEY>

# Custom Metrics
METRICS_ENABLED=true
METRICS_PREFIX=agentic
METRICS_EXPORT_INTERVAL_MS=60000
```

## Generating Grafana Cloud API Key

1. Go to **grafana.com** > **My Account**
2. Navigate to **Security** > **Access Policies**
3. Click **Create access policy**
4. Enable scopes:
   - `metrics:write`
   - `logs:write`
   - `traces:write`
5. Click **Create token**
6. Save the token (starts with `glc_`)

## Creating Base64 Credentials for OTLP

```bash
# Format: instanceId:apiKey
# instanceId: From Grafana Cloud Portal (numeric ID)
# apiKey: Your generated API token

echo -n "123456:glc_eyJvIjoiMTIzNDU2Ii..." | base64
# Output: MTIzNDU2OmdsY19leUp2SWpvaU1USX...
```

Use this output for `OTEL_EXPORTER_OTLP_HEADERS`:
```bash
OTEL_EXPORTER_OTLP_HEADERS=Authorization=Basic MTIzNDU2OmdsY19leUp2SWpvaU1USX...
```

## Verifying Setup

### Check Traces
1. Go to Grafana > Explore
2. Select Tempo datasource
3. Search for `service.name="agentic-commerce"`

### Check Metrics
1. Go to Grafana > Explore
2. Select Prometheus datasource
3. Query: `agentic_http_requests_total`

### Check Logs
1. Go to Grafana > Explore
2. Select Loki datasource
3. Query: `{service="agentic-commerce"}`

## Troubleshooting

### No traces appearing
- Verify `OTEL_ENABLED=true`
- Check endpoint URL matches your region
- Verify Base64 credentials are correct
- Check for network/firewall issues

### No logs in Loki
- Verify `LOKI_ENABLED=true`
- Check Loki credentials
- Look for errors in application logs

### High cardinality warnings
- Reduce label values
- Use `OTEL_SAMPLING_RATE` < 1.0
- Aggregate metrics server-side
