#!/bin/bash
# Vérification End-to-End de l'observabilité Agentic Commerce
# Usage: ./verify-observability.sh <app_url> <grafana_url> <api_key>
#
# Exemples:
#   ./verify-observability.sh https://agentic.up.railway.app https://org.grafana.net glsa_xxx
#   ./verify-observability.sh http://localhost:3000  # Mode local sans vérification Grafana

set -e

APP_URL="${1:-http://localhost:3000}"
GRAFANA_URL="${2:-}"
API_KEY="${3:-}"
TIMESTAMP=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
TEST_ID="e2e-test-$(date +%s)"

# Couleurs pour output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo "═══════════════════════════════════════════════════════════════════"
echo "  VERIFICATION E2E - Observabilité Agentic Commerce"
echo "═══════════════════════════════════════════════════════════════════"
echo "  Test ID:    $TEST_ID"
echo "  Timestamp:  $TIMESTAMP"
echo "  App URL:    $APP_URL"
echo "  Grafana:    ${GRAFANA_URL:-N/A (mode local)}"
echo "═══════════════════════════════════════════════════════════════════"

PASSED=0
FAILED=0
WARNINGS=0

pass() { echo -e "  ${GREEN}✅ $1${NC}"; ((PASSED++)); }
fail() { echo -e "  ${RED}❌ $1${NC}"; ((FAILED++)); }
warn() { echo -e "  ${YELLOW}⚠️  $1${NC}"; ((WARNINGS++)); }

# ─── ÉTAPE 1: Vérifier que l'app répond ────────────────────────────────────
echo ""
echo "[1/5] Vérification santé de l'application..."

HEALTH_RESPONSE=$(curl -s -w "\n%{http_code}" \
  -H "X-Test-ID: $TEST_ID" \
  -H "X-Correlation-ID: $TEST_ID" \
  --max-time 10 \
  "$APP_URL/health" 2>/dev/null || echo -e "\n000")

HTTP_CODE=$(echo "$HEALTH_RESPONSE" | tail -n1)
BODY=$(echo "$HEALTH_RESPONSE" | head -n-1)

if [ "$HTTP_CODE" = "200" ]; then
  pass "Health endpoint OK (HTTP 200)"
  echo "       Response: $BODY"
elif [ "$HTTP_CODE" = "000" ]; then
  fail "Application non accessible à $APP_URL"
  echo ""
  echo "  Vérifiez que l'application est démarrée et accessible."
  exit 1
else
  warn "Health endpoint retourne HTTP $HTTP_CODE"
fi

# ─── ÉTAPE 2: Envoyer des requêtes de test ────────────────────────────────
echo ""
echo "[2/5] Envoi de requêtes de test pour générer des traces/métriques..."

# Requête 1: Health (déjà fait)
# Requête 2: MCP tools list (si disponible)
MCP_RESPONSE=$(curl -s -w "\n%{http_code}" \
  -H "X-Test-ID: $TEST_ID" \
  --max-time 10 \
  "$APP_URL/mcp/tools" 2>/dev/null || echo -e "\n000")
MCP_CODE=$(echo "$MCP_RESPONSE" | tail -n1)

if [ "$MCP_CODE" = "200" ]; then
  pass "MCP tools endpoint OK"
elif [ "$MCP_CODE" = "401" ] || [ "$MCP_CODE" = "403" ]; then
  warn "MCP endpoint protégé (HTTP $MCP_CODE) - normal en production"
else
  warn "MCP endpoint non disponible (HTTP $MCP_CODE)"
fi

# Requête 3: Readiness check
READY_RESPONSE=$(curl -s -w "\n%{http_code}" \
  --max-time 10 \
  "$APP_URL/ready" 2>/dev/null || echo -e "\n000")
READY_CODE=$(echo "$READY_RESPONSE" | tail -n1)

if [ "$READY_CODE" = "200" ]; then
  pass "Readiness endpoint OK"
else
  warn "Readiness endpoint: HTTP $READY_CODE"
fi

# ─── ÉTAPE 3: Attendre propagation ────────────────────────────────────────
if [ -n "$GRAFANA_URL" ] && [ -n "$API_KEY" ]; then
  echo ""
  echo "[3/5] Attente 30s pour propagation des données vers Grafana..."
  sleep 30
else
  echo ""
  echo "[3/5] Mode local - pas d'attente de propagation"
fi

# ─── ÉTAPE 4: Vérifier Grafana (si credentials fournis) ───────────────────
if [ -n "$GRAFANA_URL" ] && [ -n "$API_KEY" ]; then
  echo ""
  echo "[4/5] Vérification des données dans Grafana..."
  
  # 4a. Vérifier les métriques
  echo ""
  echo "  Checking Prometheus metrics..."
  METRICS=$(curl -s -G \
    -H "Authorization: Bearer $API_KEY" \
    --data-urlencode 'query=agentic_http_requests_total' \
    "$GRAFANA_URL/api/prom/api/v1/query" 2>/dev/null || echo '{"status":"error"}')
  
  METRIC_STATUS=$(echo "$METRICS" | jq -r '.status // "error"')
  METRIC_COUNT=$(echo "$METRICS" | jq -r '.data.result | length // 0')
  
  if [ "$METRIC_STATUS" = "success" ] && [ "$METRIC_COUNT" -gt 0 ]; then
    pass "Métriques Prometheus trouvées ($METRIC_COUNT séries)"
  elif [ "$METRIC_STATUS" = "success" ]; then
    warn "Aucune métrique trouvée (export interval: 60s, patience...)"
  else
    warn "Erreur requête Prometheus"
  fi

  # 4b. Vérifier les logs Loki
  echo ""
  echo "  Checking Loki logs..."
  LOGS=$(curl -s -G \
    -H "Authorization: Bearer $API_KEY" \
    --data-urlencode 'query={service="agentic-commerce"}' \
    --data-urlencode "start=$(( $(date +%s) - 300 ))000000000" \
    --data-urlencode "end=$(date +%s)000000000" \
    --data-urlencode 'limit=5' \
    "$GRAFANA_URL/loki/api/v1/query_range" 2>/dev/null || echo '{"status":"error"}')
  
  LOG_STATUS=$(echo "$LOGS" | jq -r '.status // "error"')
  LOG_COUNT=$(echo "$LOGS" | jq -r '.data.result | length // 0')
  
  if [ "$LOG_STATUS" = "success" ] && [ "$LOG_COUNT" -gt 0 ]; then
    pass "Logs Loki trouvés ($LOG_COUNT streams)"
  elif [ "$LOG_STATUS" = "success" ]; then
    warn "Aucun log Loki trouvé (vérifiez LOKI_ENABLED=true)"
  else
    warn "Erreur requête Loki"
  fi

  # 4c. Vérifier les dashboards
  echo ""
  echo "  Checking Grafana dashboards..."
  DASHBOARDS=$(curl -s \
    -H "Authorization: Bearer $API_KEY" \
    "$GRAFANA_URL/api/search?type=dash-db&query=agentic" 2>/dev/null || echo '[]')
  
  DASHBOARD_COUNT=$(echo "$DASHBOARDS" | jq 'length // 0')
  
  if [ "$DASHBOARD_COUNT" -ge 4 ]; then
    pass "4 dashboards Agentic trouvés"
  elif [ "$DASHBOARD_COUNT" -gt 0 ]; then
    warn "$DASHBOARD_COUNT/4 dashboards trouvés"
  else
    fail "Aucun dashboard Agentic trouvé - exécutez import-dashboards.sh"
  fi

  # 4d. Vérifier les alertes
  echo ""
  echo "  Checking alert rules..."
  ALERTS=$(curl -s \
    -H "Authorization: Bearer $API_KEY" \
    "$GRAFANA_URL/api/v1/provisioning/alert-rules" 2>/dev/null || echo '[]')
  
  ALERT_COUNT=$(echo "$ALERTS" | jq '[.[] | select(.title | contains("Agentic") or contains("SLO"))] | length // 0')
  
  if [ "$ALERT_COUNT" -ge 5 ]; then
    pass "$ALERT_COUNT règles d'alertes trouvées"
  elif [ "$ALERT_COUNT" -gt 0 ]; then
    warn "$ALERT_COUNT règles trouvées (attendu: 11)"
  else
    warn "Aucune règle d'alerte Agentic trouvée"
  fi
else
  echo ""
  echo "[4/5] Vérification Grafana ignorée (credentials non fournis)"
  warn "Fournissez grafana_url et api_key pour vérification complète"
fi

# ─── ÉTAPE 5: Vérifier les logs applicatifs ───────────────────────────────
echo ""
echo "[5/5] Vérification de l'initialisation observabilité..."

# Cette section nécessite accès aux logs Railway
echo "  Pour vérifier l'initialisation, exécutez:"
echo "    railway logs | grep -E '(OpenTelemetry|Loki|telemetry)'"
echo ""
echo "  Sortie attendue:"
echo "    OpenTelemetry initialized { serviceName: 'agentic-commerce', ... }"
echo "    OpenTelemetry Metrics initialized { prefix: 'agentic', ... }"
echo "    Loki transport initialized (si LOKI_ENABLED=true)"

# ─── RÉSUMÉ ───────────────────────────────────────────────────────────────
echo ""
echo "═══════════════════════════════════════════════════════════════════"
echo "  RÉSUMÉ"
echo "═══════════════════════════════════════════════════════════════════"
echo ""
echo -e "  ${GREEN}Réussis:${NC}      $PASSED"
echo -e "  ${YELLOW}Warnings:${NC}     $WARNINGS"
echo -e "  ${RED}Échecs:${NC}       $FAILED"
echo ""

if [ "$FAILED" -gt 0 ]; then
  echo -e "  ${RED}⚠️  Des vérifications ont échoué. Voir détails ci-dessus.${NC}"
  EXIT_CODE=1
elif [ "$WARNINGS" -gt 0 ]; then
  echo -e "  ${YELLOW}⚠️  Quelques warnings à investiguer.${NC}"
  EXIT_CODE=0
else
  echo -e "  ${GREEN}✅ Toutes les vérifications sont passées!${NC}"
  EXIT_CODE=0
fi

echo ""
echo "  Liens utiles:"
if [ -n "$GRAFANA_URL" ]; then
  echo "    Dashboards: $GRAFANA_URL/dashboards"
  echo "    Traces:     $GRAFANA_URL/explore?datasource=tempo"
  echo "    Logs:       $GRAFANA_URL/explore?datasource=loki"
  echo "    Metrics:    $GRAFANA_URL/explore?datasource=prometheus"
  echo "    Alertes:    $GRAFANA_URL/alerting/list"
fi
echo ""
echo "═══════════════════════════════════════════════════════════════════"

exit $EXIT_CODE
