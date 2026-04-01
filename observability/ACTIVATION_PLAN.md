# Plan d'Activation Observabilité - Agentic Commerce Engine

> **Document SRE** | Version 1.0 | Mars 2026

Ce document fournit un plan complet pour activer l'infrastructure d'observabilité (OpenTelemetry, Loki, Grafana) sur Railway.

---

## Table des Matières

1. [Checklist Variables d'Environnement](#1-checklist-variables-denvironnement)
2. [Guide Import Dashboards Grafana](#2-guide-import-dashboards-grafana)
3. [Guide Déploiement Alerting Rules](#3-guide-déploiement-alerting-rules)
4. [Test de Vérification End-to-End](#4-test-de-vérification-end-to-end)
5. [Définition des 5 SLOs](#5-définition-des-5-slos)
6. [Configuration Alerting Thresholds](#6-configuration-alerting-thresholds)

---

## 1. Checklist Variables d'Environnement

### 1.1 Prérequis Grafana Cloud

Avant de configurer Railway, obtenir les credentials depuis Grafana Cloud :

| Credential | Où le trouver |
|------------|---------------|
| Instance ID | Grafana Cloud Portal → Stack Details |
| API Key | Security → Access Policies → Create token (scopes: `metrics:write`, `logs:write`, `traces:write`) |
| OTLP Endpoint | OpenTelemetry → Configure |
| Loki Push URL | Loki → Send Logs |

### 1.2 Variables Railway - REQUIRED

```bash
# ═══════════════════════════════════════════════════════════════════════════
# OPENTELEMETRY (Traces + Metrics)
# ═══════════════════════════════════════════════════════════════════════════

# [REQUIRED] Active OpenTelemetry
OTEL_ENABLED=true

# [REQUIRED] Endpoint OTLP (adapter selon région)
OTEL_EXPORTER_OTLP_ENDPOINT=https://otlp-gateway-prod-us-central-0.grafana.net/otlp

# [REQUIRED] Authentification - Base64 de "instanceId:apiKey"
# Générer: echo -n "INSTANCE_ID:API_KEY" | base64
# PowerShell: [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("INSTANCE_ID:API_KEY"))
OTEL_EXPORTER_OTLP_HEADERS=Authorization=Basic <VOTRE_TOKEN_BASE64>

# [OPTIONAL] Nom du service (défaut: agentic-commerce)
OTEL_SERVICE_NAME=agentic-commerce

# [OPTIONAL] Taux d'échantillonnage (défaut: 0.1 en prod)
# 0.1 = 10% des traces, 0.01 = 1% si >1000 req/min
OTEL_SAMPLING_RATE=0.1

# ═══════════════════════════════════════════════════════════════════════════
# LOKI (Logs)
# ═══════════════════════════════════════════════════════════════════════════

# [REQUIRED] Active l'envoi des logs vers Loki
LOKI_ENABLED=true

# [REQUIRED] Endpoint Loki (adapter selon région)
LOKI_HOST=https://logs-prod-us-central1.grafana.net

# [REQUIRED] User ID Loki (numérique, depuis Grafana Cloud)
LOKI_USERNAME=<VOTRE_LOKI_USER_ID>

# [REQUIRED] API Key Grafana Cloud
LOKI_PASSWORD=<VOTRE_API_KEY>

# [OPTIONAL] Configuration batch
LOKI_BATCH_SIZE=100
LOKI_BATCH_INTERVAL_MS=1000

# ═══════════════════════════════════════════════════════════════════════════
# METRICS
# ═══════════════════════════════════════════════════════════════════════════

# [OPTIONAL] Active les métriques custom (défaut: true si OTEL_ENABLED)
METRICS_ENABLED=true

# [OPTIONAL] Préfixe des métriques (défaut: agentic)
METRICS_PREFIX=agentic

# [OPTIONAL] Intervalle d'export en ms (défaut: 60000)
METRICS_EXPORT_INTERVAL_MS=60000
```

### 1.3 Régions Disponibles

| Région | OTLP Endpoint | Loki Endpoint |
|--------|---------------|---------------|
| **US Central** | `https://otlp-gateway-prod-us-central-0.grafana.net/otlp` | `https://logs-prod-us-central1.grafana.net` |
| US East | `https://otlp-gateway-prod-us-east-0.grafana.net/otlp` | `https://logs-prod-us-east-0.grafana.net` |
| EU West | `https://otlp-gateway-prod-eu-west-0.grafana.net/otlp` | `https://logs-prod-eu-west-0.grafana.net` |
| EU North | `https://otlp-gateway-prod-eu-north-0.grafana.net/otlp` | `https://logs-prod-eu-north-0.grafana.net` |
| AP Southeast | `https://otlp-gateway-prod-ap-southeast-0.grafana.net/otlp` | `https://logs-prod-ap-southeast-0.grafana.net` |

### 1.4 Checklist de Vérification

- [ ] `OTEL_ENABLED=true` configuré
- [ ] `OTEL_EXPORTER_OTLP_ENDPOINT` avec bonne région
- [ ] `OTEL_EXPORTER_OTLP_HEADERS` avec token Base64 valide
- [ ] `LOKI_ENABLED=true` configuré
- [ ] `LOKI_HOST` avec bonne région
- [ ] `LOKI_USERNAME` et `LOKI_PASSWORD` configurés
- [ ] `METRICS_ENABLED=true` configuré
- [ ] Redéploiement effectué après ajout des variables

---

## 2. Guide Import Dashboards Grafana

### 2.1 Dashboards Disponibles

| Fichier | Description | Métriques Clés |
|---------|-------------|----------------|
| `01-overview.json` | Vue d'ensemble système | Latence, throughput, erreurs, SLOs |
| `02-mcp-tools.json` | Performance outils MCP | Temps d'exécution, taux d'erreur par outil |
| `03-merchants.json` | Métriques par marchand | Requêtes, API calls Shopify, erreurs |
| `04-business.json` | Métriques business | Checkouts, revenus, recommandations IA |

### 2.2 Import via Script (Recommandé)

```bash
# 1. Naviguer vers le dossier scripts
cd observability/scripts

# 2. Rendre exécutable
chmod +x import-dashboards.sh

# 3. Exécuter avec vos credentials
# GRAFANA_URL: votre instance (ex: https://yourorg.grafana.net)
# API_KEY: Service Account token avec rôle Editor (glsa_xxx)

./import-dashboards.sh https://yourorg.grafana.net glsa_xxxxxxxxxxxx
```

**Sortie attendue:**
```
Importing dashboards to https://yourorg.grafana.net...
  Importing 01-overview.json...
    ✅ Imported: agentic-overview
  Importing 02-mcp-tools.json...
    ✅ Imported: agentic-mcp-tools
  Importing 03-merchants.json...
    ✅ Imported: agentic-merchants
  Importing 04-business.json...
    ✅ Imported: agentic-business

Dashboard import complete!
View at: https://yourorg.grafana.net/dashboards
```

### 2.3 Import Manuel (Alternative)

1. Ouvrir Grafana → **Dashboards** → **New** → **Import**
2. Cliquer **Upload JSON file**
3. Sélectionner chaque fichier de `observability/dashboards/`
4. Configurer les datasources:
   - **Prometheus**: `grafanacloud-prom`
   - **Loki**: `grafanacloud-logs`
   - **Tempo**: `grafanacloud-traces`
5. Cliquer **Import**

### 2.4 Création du Service Account

Pour l'import automatisé, créer un Service Account:

1. Grafana → **Administration** → **Service accounts**
2. **Add service account**
3. Nom: `dashboard-importer`
4. Rôle: `Editor`
5. **Create** → **Add token**
6. Copier le token `glsa_xxx`

---

## 3. Guide Déploiement Alerting Rules

### 3.1 Fichiers de Configuration

| Fichier | Contenu |
|---------|---------|
| `alerts/alerting-rules.yaml` | 5 règles d'alerting (latence, erreurs, Redis, circuit breaker, trafic) |
| `alerts/notification-policy.yaml` | Routing vers Slack, PagerDuty, Email |

### 3.2 Étape 1: Configurer les Contact Points

Avant d'importer les règles, configurer les destinations d'alertes:

**Grafana → Alerting → Contact points → Add contact point**

#### Slack (Warnings)
```yaml
Name: slack-warnings
Type: Slack
Webhook URL: https://hooks.slack.com/services/xxx/xxx/xxx
Channel: #agentic-alerts
```

#### PagerDuty (Critical)
```yaml
Name: pagerduty-critical
Type: PagerDuty
Integration Key: <PAGERDUTY_INTEGRATION_KEY>
Severity: critical
```

#### Email (Default)
```yaml
Name: default-receiver
Type: Email
Addresses: oncall@yourcompany.com
```

### 3.3 Étape 2: Créer le Folder

1. Grafana → **Alerting** → **Alert rules**
2. **New folder** → Nom: `Agentic Commerce`

### 3.4 Étape 3: Importer les Règles via API

```bash
# Variables
GRAFANA_URL="https://yourorg.grafana.net"
API_KEY="glsa_xxxxxxxxxxxx"

# Import alerting rules
curl -X POST \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/yaml" \
  -d @observability/alerts/alerting-rules.yaml \
  "$GRAFANA_URL/api/v1/provisioning/alert-rules"
```

### 3.5 Étape 4: Configurer les Notification Policies

1. Grafana → **Alerting** → **Notification policies**
2. **Edit** la politique par défaut
3. Configurer le routing:

| Matcher | Contact Point | Group Wait |
|---------|---------------|------------|
| `severity=critical` | `pagerduty-critical` | 10s |
| `severity=warning` | `slack-warnings` | 30s |
| `component=~redis\|postgres` | `slack-infrastructure` | 10s |
| Default | `default-receiver` | 30s |

### 3.6 Étape 5: Vérification

```bash
# Lister les règles importées
curl -H "Authorization: Bearer $API_KEY" \
  "$GRAFANA_URL/api/v1/provisioning/alert-rules" | jq '.[] | .title'
```

**Règles attendues:**
- `[Agentic] High Latency - p99 > 2s`
- `[Agentic] High Error Rate > 5%`
- `[Agentic] Redis Connection Down`
- `[Agentic] Circuit Breaker Tripped`
- `[Agentic] Zero Traffic for 15 minutes`

---

## 4. Test de Vérification End-to-End

### 4.1 Script de Test E2E

Créer le fichier `observability/scripts/verify-observability.sh`:

```bash
#!/bin/bash
# Vérification End-to-End de l'observabilité
# Usage: ./verify-observability.sh <app_url> <grafana_url> <api_key>

set -e

APP_URL="${1:-http://localhost:3000}"
GRAFANA_URL="${2:-https://yourorg.grafana.net}"
API_KEY="${3:-}"
TIMESTAMP=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
TEST_ID="e2e-test-$(date +%s)"

echo "═══════════════════════════════════════════════════════════════════"
echo "  VERIFICATION E2E - Observabilité Agentic Commerce"
echo "  Test ID: $TEST_ID"
echo "  Timestamp: $TIMESTAMP"
echo "═══════════════════════════════════════════════════════════════════"

# ─── ÉTAPE 1: Envoyer une requête test ────────────────────────────────────
echo ""
echo "[1/4] Envoi requête test vers $APP_URL..."

RESPONSE=$(curl -s -w "\n%{http_code}" \
  -H "X-Test-ID: $TEST_ID" \
  -H "X-Correlation-ID: $TEST_ID" \
  "$APP_URL/health")

HTTP_CODE=$(echo "$RESPONSE" | tail -n1)
BODY=$(echo "$RESPONSE" | head -n-1)

if [ "$HTTP_CODE" = "200" ]; then
  echo "  ✅ Requête réussie (HTTP $HTTP_CODE)"
  echo "  Response: $BODY"
else
  echo "  ❌ Requête échouée (HTTP $HTTP_CODE)"
  exit 1
fi

# Attendre propagation des données
echo ""
echo "  ⏳ Attente 30s pour propagation des données..."
sleep 30

# ─── ÉTAPE 2: Vérifier les Traces ─────────────────────────────────────────
echo ""
echo "[2/4] Vérification des traces dans Tempo..."

if [ -n "$API_KEY" ]; then
  TRACE_QUERY='{"targets":[{"expr":"{resource.service.name=\"agentic-commerce\"}","limit":5}]}'
  
  TRACES=$(curl -s \
    -H "Authorization: Bearer $API_KEY" \
    -H "Content-Type: application/json" \
    -d "$TRACE_QUERY" \
    "$GRAFANA_URL/api/ds/query?ds_type=tempo")
  
  TRACE_COUNT=$(echo "$TRACES" | jq -r '.results | length // 0')
  
  if [ "$TRACE_COUNT" -gt 0 ]; then
    echo "  ✅ Traces trouvées ($TRACE_COUNT)"
  else
    echo "  ⚠️  Aucune trace trouvée (peut nécessiter plus de temps)"
  fi
else
  echo "  ⚠️  API Key non fournie, vérification manuelle requise"
  echo "  → Grafana > Explore > Tempo > {resource.service.name=\"agentic-commerce\"}"
fi

# ─── ÉTAPE 3: Vérifier les Logs ───────────────────────────────────────────
echo ""
echo "[3/4] Vérification des logs dans Loki..."

if [ -n "$API_KEY" ]; then
  # Query Loki for recent logs
  LOGS=$(curl -s -G \
    -H "Authorization: Bearer $API_KEY" \
    --data-urlencode 'query={service="agentic-commerce"}' \
    --data-urlencode "start=$(( $(date +%s) - 300 ))000000000" \
    --data-urlencode "end=$(date +%s)000000000" \
    --data-urlencode 'limit=5' \
    "$GRAFANA_URL/loki/api/v1/query_range")
  
  LOG_COUNT=$(echo "$LOGS" | jq -r '.data.result | length // 0')
  
  if [ "$LOG_COUNT" -gt 0 ]; then
    echo "  ✅ Logs trouvés ($LOG_COUNT streams)"
  else
    echo "  ⚠️  Aucun log trouvé (peut nécessiter plus de temps)"
  fi
else
  echo "  ⚠️  API Key non fournie, vérification manuelle requise"
  echo "  → Grafana > Explore > Loki > {service=\"agentic-commerce\"}"
fi

# ─── ÉTAPE 4: Vérifier les Métriques ──────────────────────────────────────
echo ""
echo "[4/4] Vérification des métriques dans Prometheus..."

if [ -n "$API_KEY" ]; then
  METRICS=$(curl -s -G \
    -H "Authorization: Bearer $API_KEY" \
    --data-urlencode 'query=agentic_http_requests_total' \
    "$GRAFANA_URL/api/prom/api/v1/query")
  
  METRIC_COUNT=$(echo "$METRICS" | jq -r '.data.result | length // 0')
  
  if [ "$METRIC_COUNT" -gt 0 ]; then
    echo "  ✅ Métriques trouvées"
    echo "  agentic_http_requests_total: $(echo "$METRICS" | jq -r '.data.result[0].value[1] // "N/A"')"
  else
    echo "  ⚠️  Aucune métrique trouvée (export interval: 60s)"
  fi
else
  echo "  ⚠️  API Key non fournie, vérification manuelle requise"
  echo "  → Grafana > Explore > Prometheus > agentic_http_requests_total"
fi

# ─── RÉSUMÉ ───────────────────────────────────────────────────────────────
echo ""
echo "═══════════════════════════════════════════════════════════════════"
echo "  RÉSUMÉ"
echo "═══════════════════════════════════════════════════════════════════"
echo ""
echo "  Vérifications manuelles recommandées:"
echo ""
echo "  1. TRACES:   $GRAFANA_URL/explore?datasource=tempo"
echo "     Query:    {resource.service.name=\"agentic-commerce\"}"
echo ""
echo "  2. LOGS:     $GRAFANA_URL/explore?datasource=loki"
echo "     Query:    {service=\"agentic-commerce\"}"
echo ""
echo "  3. METRICS:  $GRAFANA_URL/explore?datasource=prometheus"
echo "     Query:    agentic_http_requests_total"
echo ""
echo "  4. DASHBOARDS: $GRAFANA_URL/dashboards"
echo ""
echo "═══════════════════════════════════════════════════════════════════"
```

### 4.2 Exécution du Test

```bash
# Rendre exécutable
chmod +x observability/scripts/verify-observability.sh

# Exécuter
./observability/scripts/verify-observability.sh \
  https://agentic-commerce.up.railway.app \
  https://yourorg.grafana.net \
  glsa_xxxxxxxxxxxx
```

### 4.3 Vérification Manuelle Rapide

```bash
# 1. Envoyer une requête avec trace-id custom
curl -H "X-Trace-ID: manual-test-$(date +%s)" \
  https://agentic-commerce.up.railway.app/health

# 2. Dans Grafana Explore (Tempo), rechercher:
# Query: {resource.service.name="agentic-commerce"} | duration > 0

# 3. Dans Grafana Explore (Loki), rechercher:
# Query: {service="agentic-commerce"} |= "health"

# 4. Dans Grafana Explore (Prometheus), rechercher:
# Query: rate(agentic_http_requests_total[5m])
```

---

## 5. Définition des 5 SLOs

### 5.1 Tableau des SLOs

| # | SLO | Objectif | Métrique | Fenêtre | Budget d'Erreur |
|---|-----|----------|----------|---------|-----------------|
| 1 | **Disponibilité** | 99.5% | Uptime HTTP 2xx/3xx | 30 jours | 3.6 heures/mois |
| 2 | **Latence MCP p99** | < 1 seconde | `agentic_mcp_tool_duration_seconds` | 30 jours | 0.5% > 1s |
| 3 | **Taux d'Erreur** | < 1% | HTTP 5xx / Total | 30 jours | 1% d'erreurs |
| 4 | **Latence Checkout p95** | < 2 secondes | `agentic_http_request_duration{route="/checkout"}` | 30 jours | 5% > 2s |
| 5 | **Latence Search p95** | < 500ms | `agentic_mcp_tool_duration{tool="search_products"}` | 30 jours | 5% > 500ms |

### 5.2 Définitions Détaillées

#### SLO 1: Disponibilité Service (99.5%)

```yaml
name: Service Availability
description: >
  Le service doit être disponible et répondre avec succès (HTTP 2xx/3xx)
  99.5% du temps sur une fenêtre de 30 jours.
  
sli:
  type: availability
  good_events: |
    sum(rate(agentic_http_requests_total{http_status_code=~"2..|3.."}[5m]))
  total_events: |
    sum(rate(agentic_http_requests_total[5m]))

slo:
  target: 99.5%
  window: 30d
  
error_budget:
  monthly_minutes: 216  # 30 * 24 * 60 * 0.005 = 216 minutes = 3.6 heures
  alerting_threshold: 50%  # Alerte si 50% budget consommé
```

#### SLO 2: Latence MCP p99 (< 1s)

```yaml
name: MCP Tool Latency p99
description: >
  99% des appels aux outils MCP doivent répondre en moins de 1 seconde.
  Critique pour l'expérience conversationnelle des agents IA.

sli:
  type: latency
  metric: |
    histogram_quantile(0.99, 
      sum(rate(agentic_mcp_tool_duration_seconds_bucket[5m])) by (le))
  threshold: 1.0  # secondes

slo:
  target: 99%
  window: 30d

tools_covered:
  - search_products
  - get_product
  - get_cart
  - add_to_cart
  - create_checkout
```

#### SLO 3: Taux d'Erreur (< 1%)

```yaml
name: Error Rate
description: >
  Moins de 1% des requêtes HTTP doivent retourner une erreur 5xx.
  
sli:
  type: error_rate
  error_events: |
    sum(rate(agentic_http_requests_total{http_status_code=~"5.."}[5m]))
  total_events: |
    sum(rate(agentic_http_requests_total[5m]))

slo:
  target: 99%  # = moins de 1% d'erreurs
  window: 30d

exclusions:
  - 499 Client Closed Request
  - Erreurs de rate limiting (429)
```

#### SLO 4: Latence Checkout p95 (< 2s)

```yaml
name: Checkout Latency p95
description: >
  95% des opérations de checkout doivent se compléter en moins de 2 secondes.
  Impact direct sur le taux de conversion.

sli:
  type: latency
  metric: |
    histogram_quantile(0.95,
      sum(rate(agentic_http_request_duration_seconds_bucket{http_route=~"/checkout.*"}[5m])) by (le))
  threshold: 2.0  # secondes

slo:
  target: 95%
  window: 30d

operations_covered:
  - create_checkout (MCP tool)
  - POST /checkout
  - GET /checkout/:id
```

#### SLO 5: Latence Search p95 (< 500ms)

```yaml
name: Search Latency p95
description: >
  95% des recherches produits doivent répondre en moins de 500ms.
  Critique pour l'expérience utilisateur et la fluidité des conversations.

sli:
  type: latency
  metric: |
    histogram_quantile(0.95,
      sum(rate(agentic_mcp_tool_duration_seconds_bucket{tool_name="search_products"}[5m])) by (le))
  threshold: 0.5  # secondes

slo:
  target: 95%
  window: 30d

optimizations:
  - Cache Redis avec TTL 5min
  - Index Elasticsearch/Algolia
  - Semantic search embeddings
```

### 5.3 Dashboard SLO

Ajouter un panneau SLO dans le dashboard Overview avec:

```promql
# Disponibilité actuelle (30j)
sum(increase(agentic_http_requests_total{http_status_code=~"2..|3.."}[30d])) 
/ sum(increase(agentic_http_requests_total[30d])) * 100

# Budget d'erreur restant
(0.005 - (1 - (
  sum(increase(agentic_http_requests_total{http_status_code=~"2..|3.."}[30d])) 
  / sum(increase(agentic_http_requests_total[30d]))
))) / 0.005 * 100
```

---

## 6. Configuration Alerting Thresholds

### 6.1 Alertes Basées sur les SLOs

| SLO | Seuil Warning | Seuil Critical | For Duration |
|-----|---------------|----------------|--------------|
| Disponibilité | < 99.7% (5min) | < 99.5% (5min) | 5 minutes |
| Latence MCP p99 | > 800ms | > 1000ms | 5 minutes |
| Taux d'Erreur | > 0.5% | > 1% | 5 minutes |
| Latence Checkout p95 | > 1.5s | > 2s | 5 minutes |
| Latence Search p95 | > 400ms | > 500ms | 5 minutes |

### 6.2 Fichier de Configuration des Alertes SLO

Créer `observability/alerts/slo-alerts.yaml`:

```yaml
apiVersion: 1

groups:
  - orgId: 1
    name: agentic-commerce-slos
    folder: Agentic Commerce
    interval: 1m
    rules:
      # ═══════════════════════════════════════════════════════════════════
      # SLO 1: Disponibilité < 99.5%
      # ═══════════════════════════════════════════════════════════════════
      - uid: slo-availability
        title: "[SLO] Availability Below 99.5%"
        condition: C
        data:
          - refId: A
            datasourceUid: grafanacloud-prom
            model:
              expr: |
                100 * sum(rate(agentic_http_requests_total{http_status_code=~"2..|3.."}[5m]))
                / sum(rate(agentic_http_requests_total[5m]))
          - refId: B
            datasourceUid: __expr__
            model:
              expression: A
              reducer: last
              type: reduce
          - refId: C
            datasourceUid: __expr__
            model:
              expression: B
              type: threshold
              conditions:
                - evaluator:
                    params: [99.5]
                    type: lt
        for: 5m
        annotations:
          summary: "SLO Violation: Availability at {{ $values.B.Value | printf \"%.2f\" }}%"
          description: "Service availability is below 99.5% SLO target"
        labels:
          severity: critical
          slo: availability
          
      # ═══════════════════════════════════════════════════════════════════
      # SLO 2: Latence MCP p99 > 1s
      # ═══════════════════════════════════════════════════════════════════
      - uid: slo-mcp-latency
        title: "[SLO] MCP Latency p99 > 1s"
        condition: C
        data:
          - refId: A
            datasourceUid: grafanacloud-prom
            model:
              expr: |
                histogram_quantile(0.99, 
                  sum(rate(agentic_mcp_tool_duration_seconds_bucket[5m])) by (le)) * 1000
          - refId: B
            datasourceUid: __expr__
            model:
              expression: A
              reducer: last
              type: reduce
          - refId: C
            datasourceUid: __expr__
            model:
              expression: B
              type: threshold
              conditions:
                - evaluator:
                    params: [1000]  # 1000ms = 1s
                    type: gt
        for: 5m
        annotations:
          summary: "SLO Violation: MCP p99 latency at {{ $values.B.Value | printf \"%.0f\" }}ms"
          description: "MCP tool latency p99 exceeds 1s SLO target"
        labels:
          severity: critical
          slo: mcp_latency

      # ═══════════════════════════════════════════════════════════════════
      # SLO 3: Taux d'Erreur > 1%
      # ═══════════════════════════════════════════════════════════════════
      - uid: slo-error-rate
        title: "[SLO] Error Rate > 1%"
        condition: C
        data:
          - refId: A
            datasourceUid: grafanacloud-prom
            model:
              expr: |
                100 * sum(rate(agentic_http_requests_total{http_status_code=~"5.."}[5m]))
                / sum(rate(agentic_http_requests_total[5m]))
          - refId: B
            datasourceUid: __expr__
            model:
              expression: A
              reducer: last
              type: reduce
          - refId: C
            datasourceUid: __expr__
            model:
              expression: B
              type: threshold
              conditions:
                - evaluator:
                    params: [1]
                    type: gt
        for: 5m
        annotations:
          summary: "SLO Violation: Error rate at {{ $values.B.Value | printf \"%.2f\" }}%"
          description: "HTTP 5xx error rate exceeds 1% SLO target"
        labels:
          severity: critical
          slo: error_rate

      # ═══════════════════════════════════════════════════════════════════
      # SLO 4: Latence Checkout p95 > 2s
      # ═══════════════════════════════════════════════════════════════════
      - uid: slo-checkout-latency
        title: "[SLO] Checkout Latency p95 > 2s"
        condition: C
        data:
          - refId: A
            datasourceUid: grafanacloud-prom
            model:
              expr: |
                histogram_quantile(0.95,
                  sum(rate(agentic_http_request_duration_seconds_bucket{http_route=~".*checkout.*"}[5m])) by (le)) * 1000
          - refId: B
            datasourceUid: __expr__
            model:
              expression: A
              reducer: last
              type: reduce
          - refId: C
            datasourceUid: __expr__
            model:
              expression: B
              type: threshold
              conditions:
                - evaluator:
                    params: [2000]  # 2000ms = 2s
                    type: gt
        for: 5m
        annotations:
          summary: "SLO Violation: Checkout p95 latency at {{ $values.B.Value | printf \"%.0f\" }}ms"
          description: "Checkout latency p95 exceeds 2s SLO target"
        labels:
          severity: warning
          slo: checkout_latency

      # ═══════════════════════════════════════════════════════════════════
      # SLO 5: Latence Search p95 > 500ms
      # ═══════════════════════════════════════════════════════════════════
      - uid: slo-search-latency
        title: "[SLO] Search Latency p95 > 500ms"
        condition: C
        data:
          - refId: A
            datasourceUid: grafanacloud-prom
            model:
              expr: |
                histogram_quantile(0.95,
                  sum(rate(agentic_mcp_tool_duration_seconds_bucket{tool_name="search_products"}[5m])) by (le)) * 1000
          - refId: B
            datasourceUid: __expr__
            model:
              expression: A
              reducer: last
              type: reduce
          - refId: C
            datasourceUid: __expr__
            model:
              expression: B
              type: threshold
              conditions:
                - evaluator:
                    params: [500]
                    type: gt
        for: 5m
        annotations:
          summary: "SLO Violation: Search p95 latency at {{ $values.B.Value | printf \"%.0f\" }}ms"
          description: "Search latency p95 exceeds 500ms SLO target"
        labels:
          severity: warning
          slo: search_latency

      # ═══════════════════════════════════════════════════════════════════
      # Error Budget Burn Rate (Fast burn)
      # ═══════════════════════════════════════════════════════════════════
      - uid: slo-error-budget-burn
        title: "[SLO] Error Budget Burning Fast"
        condition: C
        data:
          - refId: A
            datasourceUid: grafanacloud-prom
            model:
              expr: |
                # Fast burn: >2% budget consumed in last hour (14.4x burn rate)
                (1 - (sum(rate(agentic_http_requests_total{http_status_code=~"2..|3.."}[1h]))
                / sum(rate(agentic_http_requests_total[1h])))) / 0.005 * 100
          - refId: B
            datasourceUid: __expr__
            model:
              expression: A
              reducer: last
              type: reduce
          - refId: C
            datasourceUid: __expr__
            model:
              expression: B
              type: threshold
              conditions:
                - evaluator:
                    params: [2]  # >2% budget en 1h = problème
                    type: gt
        for: 5m
        annotations:
          summary: "Error budget burning at {{ $values.B.Value | printf \"%.1f\" }}% per hour"
          description: "At this rate, the monthly error budget will be exhausted prematurely"
        labels:
          severity: warning
          slo: error_budget
```

### 6.3 Import des Alertes SLO

```bash
curl -X POST \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/yaml" \
  -d @observability/alerts/slo-alerts.yaml \
  "$GRAFANA_URL/api/v1/provisioning/alert-rules"
```

---

## Annexe A: Commandes Utiles

### Vérification Railway

```bash
# Voir les variables configurées
railway variables

# Voir les logs en temps réel
railway logs --tail 100

# Vérifier l'initialisation OTEL
railway logs | grep -E "(OpenTelemetry|Loki|telemetry)"
```

### Vérification Grafana

```bash
# Test connectivité OTLP
curl -v -X POST \
  -H "Authorization: Basic $BASE64_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{}' \
  "https://otlp-gateway-prod-us-central-0.grafana.net/otlp/v1/traces"

# Lister les dashboards
curl -H "Authorization: Bearer $API_KEY" \
  "$GRAFANA_URL/api/search?type=dash-db" | jq '.[].title'

# Lister les alertes
curl -H "Authorization: Bearer $API_KEY" \
  "$GRAFANA_URL/api/v1/provisioning/alert-rules" | jq '.[].title'
```

### Rollback Rapide

```bash
# Désactiver l'observabilité sans redéploiement
railway variables set OTEL_ENABLED=false
railway variables set LOKI_ENABLED=false
railway variables set METRICS_ENABLED=false
```

---

## Annexe B: Checklist de Production

- [ ] **Variables Railway**
  - [ ] `OTEL_ENABLED=true`
  - [ ] `OTEL_EXPORTER_OTLP_ENDPOINT` configuré
  - [ ] `OTEL_EXPORTER_OTLP_HEADERS` avec token valide
  - [ ] `LOKI_ENABLED=true`
  - [ ] `LOKI_HOST` configuré
  - [ ] `LOKI_USERNAME` et `LOKI_PASSWORD` configurés
  - [ ] `METRICS_ENABLED=true`
  - [ ] `OTEL_SAMPLING_RATE=0.1` ou moins

- [ ] **Grafana**
  - [ ] 4 dashboards importés
  - [ ] Datasources configurés (Tempo, Loki, Prometheus)
  - [ ] Contact points configurés (Slack, PagerDuty, Email)
  - [ ] 5 alertes infrastructure importées
  - [ ] 6 alertes SLO importées
  - [ ] Notification policies configurées

- [ ] **Vérification E2E**
  - [ ] Traces visibles dans Tempo
  - [ ] Logs visibles dans Loki
  - [ ] Métriques visibles dans Prometheus
  - [ ] Dashboards affichent des données
  - [ ] Test d'alerte réussi

- [ ] **Documentation**
  - [ ] Runbooks créés pour chaque alerte
  - [ ] On-call rotation configurée
  - [ ] Escalation policies définies

---

**Document maintenu par l'équipe SRE**
