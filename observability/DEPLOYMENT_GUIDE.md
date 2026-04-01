# Deployment Guide - Observability Stack

## Prerequisites

1. **Grafana Cloud Account** (free tier)
2. **Railway Project** with environment variables access
3. **OpenTelemetry dependencies** installed

## Step 1: Install Dependencies

```bash
npm install \
  @opentelemetry/api \
  @opentelemetry/sdk-node \
  @opentelemetry/auto-instrumentations-node \
  @opentelemetry/exporter-trace-otlp-http \
  @opentelemetry/exporter-metrics-otlp-http \
  @opentelemetry/sdk-metrics \
  @opentelemetry/resources \
  @opentelemetry/semantic-conventions \
  pino-loki
```

## Step 2: Configure Grafana Cloud

### 2.1 Create Account
1. Visit https://grafana.com/products/cloud/
2. Sign up (free tier includes generous quotas)
3. Note your **Stack URL** (e.g., `yourorg.grafana.net`)

### 2.2 Get OTLP Credentials
1. Go to **Grafana Cloud Portal** (grafana.com > My Account)
2. Click on your stack
3. Find **OpenTelemetry** section
4. Click **Configure** > **Generate new token**
5. Save:
   - Instance ID (numeric)
   - API Key (starts with `glc_`)
   - OTLP Endpoint URL

### 2.3 Get Loki Credentials
1. In Grafana Cloud Portal, find **Loki** section
2. Click **Send Logs**
3. Save:
   - User ID
   - Push URL
   - API Key (same as above or generate new)

### 2.4 Create Base64 Token

```bash
# Linux/macOS
echo -n "INSTANCE_ID:API_KEY" | base64

# PowerShell
[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("INSTANCE_ID:API_KEY"))

# Example
echo -n "123456:glc_eyJvIjoiMTIzNDU2In0=" | base64
# Output: MTIzNDU2OmdsY19leUp2SWpvaU1USXpORFUySW4wPQ==
```

## Step 3: Configure Railway

### 3.1 Add Environment Variables

In Railway dashboard:
1. Select your service
2. Go to **Variables**
3. Add the following:

```bash
# OpenTelemetry
OTEL_ENABLED=true
OTEL_SERVICE_NAME=agentic-commerce
OTEL_SAMPLING_RATE=0.1
OTEL_EXPORTER_OTLP_ENDPOINT=https://otlp-gateway-prod-us-central-0.grafana.net/otlp
OTEL_EXPORTER_OTLP_HEADERS=Authorization=Basic YOUR_BASE64_TOKEN

# Loki
LOKI_ENABLED=true
LOKI_HOST=https://logs-prod-us-central1.grafana.net
LOKI_USERNAME=YOUR_USER_ID
LOKI_PASSWORD=YOUR_API_KEY

# Metrics
METRICS_ENABLED=true
```

### 3.2 Configure Shared Variables (Optional)

For multi-service deployments, use Railway Shared Variables:
1. Go to Project Settings > Shared Variables
2. Add observability variables as shared
3. Reference in each service

## Step 4: Import Dashboards

### 4.1 Manual Import
1. Go to your Grafana instance
2. Navigate to **Dashboards** > **New** > **Import**
3. Upload each JSON file from `observability/dashboards/`
4. Select appropriate datasources

### 4.2 API Import (Automated)

```bash
# Set your Grafana URL and API key
GRAFANA_URL="https://yourorg.grafana.net"
GRAFANA_API_KEY="glsa_xxxx"

# Import dashboard
curl -X POST \
  -H "Authorization: Bearer $GRAFANA_API_KEY" \
  -H "Content-Type: application/json" \
  -d @observability/dashboards/01-overview.json \
  "$GRAFANA_URL/api/dashboards/db"
```

## Step 5: Configure Alerts

### 5.1 Create Contact Points
1. Go to **Alerting** > **Contact points**
2. Add your notification channels:
   - **Slack**: Webhook URL
   - **Email**: SMTP config
   - **PagerDuty**: Integration key

### 5.2 Import Alert Rules
1. Go to **Alerting** > **Alert rules**
2. Click **Import** or create manually from `alerts/` specs

### 5.3 Configure Notification Policies
1. Go to **Alerting** > **Notification policies**
2. Set routing based on severity labels

## Step 6: Verify Deployment

### 6.1 Check Application Logs
```bash
railway logs --tail 100 | grep -E "(OTEL|Loki|telemetry)"
```

Expected output:
```
OpenTelemetry initialized { serviceName: 'agentic-commerce', endpoint: '...' }
Loki transport initialized { host: '...' }
```

### 6.2 Verify Traces
1. Go to Grafana > Explore
2. Select **Tempo** datasource
3. Query: `{ resource.service.name = "agentic-commerce" }`

### 6.3 Verify Metrics
1. Go to Grafana > Explore
2. Select **Prometheus** datasource
3. Query: `agentic_http_requests_total`

### 6.4 Verify Logs
1. Go to Grafana > Explore
2. Select **Loki** datasource
3. Query: `{service="agentic-commerce"}`

## Step 7: Production Checklist

- [ ] `OTEL_SAMPLING_RATE` set to 0.1 or lower
- [ ] All dashboards imported
- [ ] Alert contact points configured
- [ ] Notification policies set
- [ ] Test alerts verified
- [ ] Retention policies reviewed (Grafana Cloud settings)
- [ ] Cost monitoring enabled

## Troubleshooting

### No Data in Grafana

1. **Check app logs for errors**
   ```bash
   railway logs | grep -i error
   ```

2. **Verify environment variables**
   ```bash
   railway variables
   ```

3. **Test OTLP connectivity**
   ```bash
   curl -v https://otlp-gateway-prod-us-central-0.grafana.net/otlp/v1/traces \
     -H "Authorization: Basic YOUR_TOKEN"
   ```

### High Costs

1. Reduce `OTEL_SAMPLING_RATE`
2. Increase `LOKI_BATCH_INTERVAL_MS`
3. Filter verbose logs before sending
4. Use Grafana Cloud's usage dashboard

### Missing Trace Context in Logs

Ensure `traceId` and `spanId` appear in logs. If not:
1. Check `telemetry.ts` is initialized before first request
2. Verify `logger.ts` mixin is working

## Rollback

To disable observability without redeploying:

```bash
# Disable OpenTelemetry
railway variables set OTEL_ENABLED=false

# Disable Loki
railway variables set LOKI_ENABLED=false
```

Service will restart and use no-op implementations.

## Support

- Grafana Cloud docs: https://grafana.com/docs/grafana-cloud/
- OpenTelemetry Node.js: https://opentelemetry.io/docs/instrumentation/js/
- Railway docs: https://docs.railway.app/
