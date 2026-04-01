#!/bin/bash
# Import Grafana dashboards and alerting rules via API
# Usage: ./import-dashboards.sh <grafana_url> <api_key> [--alerts]
#
# Examples:
#   ./import-dashboards.sh https://myorg.grafana.net glsa_xxxx
#   ./import-dashboards.sh https://myorg.grafana.net glsa_xxxx --alerts
#
# Requirements: curl, jq

set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

GRAFANA_URL="${1:-https://yourorg.grafana.net}"
GRAFANA_API_KEY="${2:-}"
IMPORT_ALERTS="${3:-}"

if [ -z "$GRAFANA_API_KEY" ]; then
  echo -e "${RED}Error: API key required${NC}"
  echo ""
  echo "Usage: ./import-dashboards.sh <grafana_url> <api_key> [--alerts]"
  echo ""
  echo "Arguments:"
  echo "  grafana_url   Your Grafana instance URL (e.g., https://myorg.grafana.net)"
  echo "  api_key       Service Account token with Editor role (glsa_xxx)"
  echo "  --alerts      Also import alerting rules"
  echo ""
  echo "Examples:"
  echo "  ./import-dashboards.sh https://myorg.grafana.net glsa_xxxx"
  echo "  ./import-dashboards.sh https://myorg.grafana.net glsa_xxxx --alerts"
  exit 1
fi

# Check dependencies
if ! command -v jq &> /dev/null; then
  echo -e "${RED}Error: jq is required but not installed${NC}"
  echo "Install with: brew install jq (macOS) or apt install jq (Linux)"
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DASHBOARDS_DIR="$SCRIPT_DIR/../dashboards"
ALERTS_DIR="$SCRIPT_DIR/../alerts"

IMPORTED=0
FAILED=0

echo ""
echo -e "${BLUE}═══════════════════════════════════════════════════════════════════${NC}"
echo -e "${BLUE}  Grafana Import - Agentic Commerce Engine${NC}"
echo -e "${BLUE}═══════════════════════════════════════════════════════════════════${NC}"
echo ""
echo "  Target:     $GRAFANA_URL"
echo "  Dashboards: $DASHBOARDS_DIR"
echo ""

# ─── Verify API connectivity ─────────────────────────────────────────────
echo -e "${YELLOW}Verifying API connectivity...${NC}"
health=$(curl -s -w "\n%{http_code}" \
  -H "Authorization: Bearer $GRAFANA_API_KEY" \
  "$GRAFANA_URL/api/health" 2>/dev/null || echo -e "\n000")

http_code=$(echo "$health" | tail -n1)

if [ "$http_code" != "200" ]; then
  echo -e "${RED}  ❌ Cannot connect to Grafana API (HTTP $http_code)${NC}"
  echo "  Check your URL and API key"
  exit 1
fi
echo -e "${GREEN}  ✅ API connection OK${NC}"
echo ""

# ─── Create folder if needed ─────────────────────────────────────────────
echo -e "${YELLOW}Checking for 'Agentic Commerce' folder...${NC}"
folder_response=$(curl -s \
  -H "Authorization: Bearer $GRAFANA_API_KEY" \
  "$GRAFANA_URL/api/folders" 2>/dev/null)

folder_uid=$(echo "$folder_response" | jq -r '.[] | select(.title=="Agentic Commerce") | .uid // empty')

if [ -z "$folder_uid" ]; then
  echo "  Creating folder 'Agentic Commerce'..."
  create_response=$(curl -s -X POST \
    -H "Authorization: Bearer $GRAFANA_API_KEY" \
    -H "Content-Type: application/json" \
    -d '{"title": "Agentic Commerce"}' \
    "$GRAFANA_URL/api/folders")
  
  folder_uid=$(echo "$create_response" | jq -r '.uid // empty')
  
  if [ -n "$folder_uid" ]; then
    echo -e "${GREEN}  ✅ Folder created: $folder_uid${NC}"
  else
    echo -e "${YELLOW}  ⚠️  Could not create folder, using General${NC}"
    folder_uid=""
  fi
else
  echo -e "${GREEN}  ✅ Folder exists: $folder_uid${NC}"
fi
echo ""

# ─── Import dashboards ───────────────────────────────────────────────────
echo -e "${YELLOW}Importing dashboards...${NC}"
echo ""

for dashboard in "$DASHBOARDS_DIR"/*.json; do
  [ -e "$dashboard" ] || continue
  
  filename=$(basename "$dashboard")
  echo -n "  $filename... "
  
  # Build import payload with folder
  if [ -n "$folder_uid" ]; then
    payload=$(jq --arg fuid "$folder_uid" '{dashboard: ., overwrite: true, folderUid: $fuid}' "$dashboard")
  else
    payload=$(jq '{dashboard: ., overwrite: true, folderId: 0}' "$dashboard")
  fi
  
  response=$(curl -s -X POST \
    -H "Authorization: Bearer $GRAFANA_API_KEY" \
    -H "Content-Type: application/json" \
    -d "$payload" \
    "$GRAFANA_URL/api/dashboards/db" 2>/dev/null || echo '{"status":"error","message":"curl failed"}')
  
  status=$(echo "$response" | jq -r '.status // "error"')
  
  if [ "$status" = "success" ]; then
    uid=$(echo "$response" | jq -r '.uid')
    url=$(echo "$response" | jq -r '.url')
    echo -e "${GREEN}✅ $uid${NC}"
    ((IMPORTED++))
  else
    message=$(echo "$response" | jq -r '.message // "Unknown error"')
    echo -e "${RED}❌ $message${NC}"
    ((FAILED++))
  fi
done

echo ""

# ─── Import alerting rules ───────────────────────────────────────────────
if [ "$IMPORT_ALERTS" = "--alerts" ]; then
  echo -e "${YELLOW}Importing alerting rules...${NC}"
  echo ""
  
  for alert_file in "$ALERTS_DIR"/*.yaml; do
    [ -e "$alert_file" ] || continue
    
    filename=$(basename "$alert_file")
    echo -n "  $filename... "
    
    response=$(curl -s -X POST \
      -H "Authorization: Bearer $GRAFANA_API_KEY" \
      -H "Content-Type: application/yaml" \
      -d @"$alert_file" \
      "$GRAFANA_URL/api/v1/provisioning/alert-rules" 2>/dev/null || echo '{"message":"curl failed"}')
    
    # Check if response indicates success (no error message)
    if echo "$response" | jq -e '.message' > /dev/null 2>&1; then
      message=$(echo "$response" | jq -r '.message')
      echo -e "${RED}❌ $message${NC}"
      ((FAILED++))
    else
      echo -e "${GREEN}✅ Imported${NC}"
      ((IMPORTED++))
    fi
  done
  echo ""
fi

# ─── Summary ─────────────────────────────────────────────────────────────
echo -e "${BLUE}═══════════════════════════════════════════════════════════════════${NC}"
echo ""
echo -e "  ${GREEN}Imported:${NC} $IMPORTED"
echo -e "  ${RED}Failed:${NC}   $FAILED"
echo ""
echo "  View dashboards: $GRAFANA_URL/dashboards"
if [ "$IMPORT_ALERTS" = "--alerts" ]; then
  echo "  View alerts:     $GRAFANA_URL/alerting/list"
fi
echo ""
echo -e "${BLUE}═══════════════════════════════════════════════════════════════════${NC}"

if [ "$FAILED" -gt 0 ]; then
  exit 1
fi
