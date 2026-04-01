#!/bin/bash
# Install OpenTelemetry and observability dependencies

echo "Installing OpenTelemetry dependencies..."

npm install \
  @opentelemetry/api \
  @opentelemetry/sdk-node \
  @opentelemetry/auto-instrumentations-node \
  @opentelemetry/exporter-trace-otlp-http \
  @opentelemetry/exporter-metrics-otlp-http \
  @opentelemetry/sdk-metrics \
  @opentelemetry/sdk-trace-node \
  @opentelemetry/resources \
  @opentelemetry/semantic-conventions \
  pino-loki

echo "✅ Dependencies installed successfully!"
echo ""
echo "Next steps:"
echo "1. Configure environment variables (see OBSERVABILITY_ENV_VARS.md)"
echo "2. Import dashboards into Grafana"
echo "3. Configure alerting rules"
echo "4. Deploy to Railway"
