#!/bin/bash
##############################################################################
# Agentic Commerce Engine — Smoke Test Script
# ──────────────────────────────────────────────
# Usage: ./scripts/smoke-test.sh <BASE_URL>
# Example: ./scripts/smoke-test.sh https://agentic-commerce-staging.up.railway.app
#
# Environment Variables:
#   SMOKE_TEST_API_KEY - API key for authenticated endpoints (optional)
#   SMOKE_TEST_TIMEOUT - Request timeout in seconds (default: 10)
#   SMOKE_TEST_VERBOSE - Enable verbose output (default: false)
##############################################################################

set -euo pipefail

# ─────────────────────────────────────────────────────────────────────────────
# Configuration
# ─────────────────────────────────────────────────────────────────────────────
BASE_URL="${1:-http://localhost:3000}"
API_KEY="${SMOKE_TEST_API_KEY:-}"
TIMEOUT="${SMOKE_TEST_TIMEOUT:-10}"
VERBOSE="${SMOKE_TEST_VERBOSE:-false}"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Counters
PASSED=0
FAILED=0
SKIPPED=0

# ─────────────────────────────────────────────────────────────────────────────
# Helper Functions
# ─────────────────────────────────────────────────────────────────────────────
log_info() {
  echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
  echo -e "${GREEN}[PASS]${NC} $1"
  PASSED=$((PASSED + 1))
}

log_fail() {
  echo -e "${RED}[FAIL]${NC} $1"
  FAILED=$((FAILED + 1))
}

log_skip() {
  echo -e "${YELLOW}[SKIP]${NC} $1"
  SKIPPED=$((SKIPPED + 1))
}

log_verbose() {
  if [ "$VERBOSE" = "true" ]; then
    echo -e "${BLUE}[DEBUG]${NC} $1"
  fi
}

# ─────────────────────────────────────────────────────────────────────────────
# Test Functions
# ─────────────────────────────────────────────────────────────────────────────

# Test a basic HTTP endpoint
test_endpoint() {
  local name="$1"
  local endpoint="$2"
  local expected_status="${3:-200}"
  local expected_body_contains="${4:-}"
  
  log_verbose "Testing $name: $BASE_URL$endpoint"
  
  local response
  local http_code
  
  response=$(curl -s --max-time "$TIMEOUT" -w "\n%{http_code}" "$BASE_URL$endpoint" 2>/dev/null || echo -e "\n000")
  http_code=$(echo "$response" | tail -n1)
  body=$(echo "$response" | sed '$d')
  
  if [ "$http_code" = "$expected_status" ]; then
    if [ -n "$expected_body_contains" ]; then
      if echo "$body" | grep -q "$expected_body_contains"; then
        log_success "$name (HTTP $http_code, body contains '$expected_body_contains')"
        return 0
      else
        log_fail "$name (HTTP $http_code, body missing '$expected_body_contains')"
        log_verbose "Response body: $body"
        return 1
      fi
    else
      log_success "$name (HTTP $http_code)"
      return 0
    fi
  else
    log_fail "$name (Expected HTTP $expected_status, got $http_code)"
    log_verbose "Response body: $body"
    return 1
  fi
}

# Test an authenticated endpoint
test_authenticated_endpoint() {
  local name="$1"
  local endpoint="$2"
  local expected_status="${3:-200}"
  
  if [ -z "$API_KEY" ]; then
    log_skip "$name (no API key provided)"
    return 0
  fi
  
  log_verbose "Testing authenticated $name: $BASE_URL$endpoint"
  
  local http_code
  http_code=$(curl -s -o /dev/null --max-time "$TIMEOUT" -w "%{http_code}" \
    -H "Authorization: Bearer $API_KEY" \
    "$BASE_URL$endpoint" 2>/dev/null || echo "000")
  
  if [ "$http_code" = "$expected_status" ]; then
    log_success "$name (HTTP $http_code)"
    return 0
  else
    log_fail "$name (Expected HTTP $expected_status, got $http_code)"
    return 1
  fi
}

# Test JSON response structure
test_json_endpoint() {
  local name="$1"
  local endpoint="$2"
  local jq_query="$3"
  local expected_value="${4:-}"
  
  log_verbose "Testing JSON $name: $BASE_URL$endpoint"
  
  local response
  response=$(curl -s --max-time "$TIMEOUT" "$BASE_URL$endpoint" 2>/dev/null || echo "{}")
  
  local actual_value
  actual_value=$(echo "$response" | jq -r "$jq_query" 2>/dev/null || echo "null")
  
  if [ -n "$expected_value" ]; then
    if [ "$actual_value" = "$expected_value" ]; then
      log_success "$name ($jq_query = $expected_value)"
      return 0
    else
      log_fail "$name ($jq_query = $actual_value, expected $expected_value)"
      return 1
    fi
  else
    if [ "$actual_value" != "null" ] && [ -n "$actual_value" ]; then
      log_success "$name ($jq_query = $actual_value)"
      return 0
    else
      log_fail "$name ($jq_query returned null/empty)"
      return 1
    fi
  fi
}

# Test response time
test_response_time() {
  local name="$1"
  local endpoint="$2"
  local max_time_ms="${3:-2000}"
  
  log_verbose "Testing response time $name: $BASE_URL$endpoint (max ${max_time_ms}ms)"
  
  local time_total
  time_total=$(curl -s -o /dev/null --max-time "$TIMEOUT" -w "%{time_total}" "$BASE_URL$endpoint" 2>/dev/null || echo "999")
  
  local time_ms
  time_ms=$(echo "$time_total * 1000" | bc 2>/dev/null | cut -d. -f1 || echo "9999")
  
  if [ "$time_ms" -lt "$max_time_ms" ]; then
    log_success "$name (${time_ms}ms < ${max_time_ms}ms)"
    return 0
  else
    log_fail "$name (${time_ms}ms >= ${max_time_ms}ms)"
    return 1
  fi
}

# ─────────────────────────────────────────────────────────────────────────────
# Main Test Suite
# ─────────────────────────────────────────────────────────────────────────────
main() {
  echo ""
  echo "═══════════════════════════════════════════════════════════════════════════"
  echo " Agentic Commerce Engine — Smoke Tests"
  echo "═══════════════════════════════════════════════════════════════════════════"
  echo " Target: $BASE_URL"
  echo " Timeout: ${TIMEOUT}s"
  echo " API Key: ${API_KEY:+configured}${API_KEY:-not set}"
  echo "═══════════════════════════════════════════════════════════════════════════"
  echo ""
  
  # ─────────────────────────────────────────────────────────────────────────
  # Critical Health Checks
  # ─────────────────────────────────────────────────────────────────────────
  log_info "Running critical health checks..."
  
  test_endpoint "Health endpoint" "/health" 200 || true
  test_json_endpoint "Health status" "/health" ".status" "healthy" || true
  test_response_time "Health response time" "/health" 1000 || true
  
  echo ""
  
  # ─────────────────────────────────────────────────────────────────────────
  # MCP/A2A Discovery
  # ─────────────────────────────────────────────────────────────────────────
  log_info "Running MCP/A2A discovery checks..."
  
  test_endpoint "UCP discovery" "/.well-known/ucp.json" 200 || true
  test_json_endpoint "UCP status" "/.well-known/ucp.json" ".status" || true
  test_endpoint "MCP info" "/mcp/info" 200 || true
  test_json_endpoint "MCP server name" "/mcp/info" ".name" || true
  
  echo ""
  
  # ─────────────────────────────────────────────────────────────────────────
  # API Endpoints
  # ─────────────────────────────────────────────────────────────────────────
  log_info "Running API endpoint checks..."
  
  test_endpoint "API root" "/api" 200 || true
  test_endpoint "OpenAPI spec" "/api/docs" 200 || true
  
  echo ""
  
  # ─────────────────────────────────────────────────────────────────────────
  # Authenticated Endpoints (if API key provided)
  # ─────────────────────────────────────────────────────────────────────────
  log_info "Running authenticated endpoint checks..."
  
  test_authenticated_endpoint "MCP SSE endpoint" "/mcp/sse" 200 || true
  test_authenticated_endpoint "A2A messaging" "/a2a/message" 200 || true
  
  echo ""
  
  # ─────────────────────────────────────────────────────────────────────────
  # Security Checks
  # ─────────────────────────────────────────────────────────────────────────
  log_info "Running security checks..."
  
  # Should return 401/403 without auth
  test_endpoint "MCP SSE requires auth" "/mcp/sse" 401 || true
  
  # Should not expose sensitive paths
  test_endpoint "No .env exposure" "/.env" 404 || true
  test_endpoint "No .git exposure" "/.git/config" 404 || true
  
  echo ""
  
  # ─────────────────────────────────────────────────────────────────────────
  # Performance Baseline
  # ─────────────────────────────────────────────────────────────────────────
  log_info "Running performance checks..."
  
  test_response_time "Health under 500ms" "/health" 500 || true
  test_response_time "MCP info under 1000ms" "/mcp/info" 1000 || true
  
  echo ""
  
  # ─────────────────────────────────────────────────────────────────────────
  # Summary
  # ─────────────────────────────────────────────────────────────────────────
  echo "═══════════════════════════════════════════════════════════════════════════"
  echo " SMOKE TEST SUMMARY"
  echo "═══════════════════════════════════════════════════════════════════════════"
  echo -e " ${GREEN}Passed:${NC}  $PASSED"
  echo -e " ${RED}Failed:${NC}  $FAILED"
  echo -e " ${YELLOW}Skipped:${NC} $SKIPPED"
  echo "═══════════════════════════════════════════════════════════════════════════"
  
  if [ "$FAILED" -gt 0 ]; then
    echo ""
    echo -e "${RED}❌ SMOKE TESTS FAILED${NC}"
    echo ""
    exit 1
  else
    echo ""
    echo -e "${GREEN}✅ ALL SMOKE TESTS PASSED${NC}"
    echo ""
    exit 0
  fi
}

# ─────────────────────────────────────────────────────────────────────────────
# Run
# ─────────────────────────────────────────────────────────────────────────────
main "$@"
