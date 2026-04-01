#!/bin/bash
##############################################################################
# K6 Staging Test Runner with Baseline Management
# ════════════════════════════════════════════════════════════════════════════
# Usage:
#   ./scripts/k6-staging.sh [smoke|load|stress|soak] [--save-baseline] [--compare]
#
# Options:
#   --save-baseline    Save results as new baseline
#   --compare          Compare with existing baseline (fails if regression >10%)
#
# Environment Variables:
#   STAGING_URL        Staging environment URL (default: Railway staging)
#   STAGING_API_KEY    API key for staging environment
#   K6_THRESHOLD       Regression threshold percentage (default: 10)
##############################################################################

set -euo pipefail

# ─── Configuration ───────────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
PERF_DIR="$PROJECT_ROOT/tests/performance"
BASELINE_DIR="$PROJECT_ROOT/tests/performance/baselines"
REPORTS_DIR="$PROJECT_ROOT/tests/performance/reports"

# Default staging URL (Railway)
STAGING_URL="${STAGING_URL:-https://agentic-commerce-staging.up.railway.app}"
STAGING_API_KEY="${STAGING_API_KEY:-}"
K6_THRESHOLD="${K6_THRESHOLD:-10}"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# ─── Functions ───────────────────────────────────────────────────────────────

print_header() {
    echo ""
    echo -e "${BLUE}══════════════════════════════════════════════════════════════════${NC}"
    echo -e "${BLUE}  K6 Performance Test Runner — Agentic Commerce Engine${NC}"
    echo -e "${BLUE}══════════════════════════════════════════════════════════════════${NC}"
    echo ""
}

print_info() {
    echo -e "${BLUE}ℹ️  $1${NC}"
}

print_success() {
    echo -e "${GREEN}✅ $1${NC}"
}

print_warning() {
    echo -e "${YELLOW}⚠️  $1${NC}"
}

print_error() {
    echo -e "${RED}❌ $1${NC}"
}

check_k6() {
    if ! command -v k6 &> /dev/null; then
        # Check for local k6.exe (Windows)
        if [ -f "$PROJECT_ROOT/k6.exe" ]; then
            K6_CMD="$PROJECT_ROOT/k6.exe"
        else
            print_error "k6 is not installed. Install it via: https://k6.io/docs/get-started/installation/"
            exit 1
        fi
    else
        K6_CMD="k6"
    fi
    print_info "Using k6: $K6_CMD"
}

ensure_directories() {
    mkdir -p "$BASELINE_DIR"
    mkdir -p "$REPORTS_DIR"
}

validate_staging() {
    print_info "Validating staging environment: $STAGING_URL"
    
    HTTP_STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$STAGING_URL/health" || echo "000")
    
    if [ "$HTTP_STATUS" != "200" ]; then
        print_error "Staging environment is not responding (HTTP $HTTP_STATUS)"
        print_info "URL: $STAGING_URL/health"
        exit 1
    fi
    
    print_success "Staging environment is healthy"
}

run_test() {
    local TEST_TYPE="$1"
    local SAVE_BASELINE="${2:-false}"
    local TIMESTAMP=$(date +%Y%m%d_%H%M%S)
    local TEST_FILE="$PERF_DIR/${TEST_TYPE}.test.js"
    local OUTPUT_JSON="$REPORTS_DIR/${TEST_TYPE}_${TIMESTAMP}.json"
    local OUTPUT_SUMMARY="$REPORTS_DIR/${TEST_TYPE}_${TIMESTAMP}_summary.json"
    
    if [ ! -f "$TEST_FILE" ]; then
        print_error "Test file not found: $TEST_FILE"
        exit 1
    fi
    
    print_info "Running $TEST_TYPE test against staging..."
    print_info "Test file: $TEST_FILE"
    print_info "Output: $OUTPUT_JSON"
    
    # Run k6 with JSON output
    $K6_CMD run \
        --env BASE_URL="$STAGING_URL" \
        --env API_KEY="$STAGING_API_KEY" \
        --out json="$OUTPUT_JSON" \
        --summary-export="$OUTPUT_SUMMARY" \
        "$TEST_FILE"
    
    local EXIT_CODE=$?
    
    if [ $EXIT_CODE -ne 0 ]; then
        print_warning "Test completed with threshold failures (exit code: $EXIT_CODE)"
    else
        print_success "Test completed successfully"
    fi
    
    # Save as baseline if requested
    if [ "$SAVE_BASELINE" = "true" ]; then
        local BASELINE_FILE="$BASELINE_DIR/${TEST_TYPE}_baseline.json"
        cp "$OUTPUT_SUMMARY" "$BASELINE_FILE"
        print_success "Baseline saved: $BASELINE_FILE"
    fi
    
    echo ""
    echo "Results saved to:"
    echo "  - Full metrics: $OUTPUT_JSON"
    echo "  - Summary: $OUTPUT_SUMMARY"
    
    return $EXIT_CODE
}

compare_with_baseline() {
    local TEST_TYPE="$1"
    local BASELINE_FILE="$BASELINE_DIR/${TEST_TYPE}_baseline.json"
    local LATEST_SUMMARY=$(ls -t "$REPORTS_DIR/${TEST_TYPE}_"*"_summary.json" 2>/dev/null | head -1)
    
    if [ ! -f "$BASELINE_FILE" ]; then
        print_warning "No baseline found for $TEST_TYPE test"
        print_info "Run with --save-baseline to create one"
        return 0
    fi
    
    if [ -z "$LATEST_SUMMARY" ]; then
        print_error "No recent test results found for comparison"
        return 1
    fi
    
    print_info "Comparing with baseline..."
    print_info "Baseline: $BASELINE_FILE"
    print_info "Current:  $LATEST_SUMMARY"
    
    # Run comparison script
    node "$SCRIPT_DIR/compare-k6-results.js" \
        --baseline "$BASELINE_FILE" \
        --current "$LATEST_SUMMARY" \
        --threshold "$K6_THRESHOLD"
    
    return $?
}

show_usage() {
    echo "Usage: $0 [smoke|load|stress|soak|all] [options]"
    echo ""
    echo "Test Types:"
    echo "  smoke     Quick validation (1 VU, 30s)"
    echo "  load      Standard load test (50 VUs, 5min)"
    echo "  stress    Stress test (200 VUs peak)"
    echo "  soak      Endurance test (20 VUs, 30min)"
    echo "  all       Run all test types sequentially"
    echo ""
    echo "Options:"
    echo "  --save-baseline    Save results as new baseline"
    echo "  --compare          Compare results with baseline (fails if regression >$K6_THRESHOLD%)"
    echo "  --url URL          Override staging URL"
    echo "  --api-key KEY      Set API key for authentication"
    echo "  --threshold N      Set regression threshold percentage (default: 10)"
    echo "  --help             Show this help message"
    echo ""
    echo "Examples:"
    echo "  $0 smoke                          # Run smoke test"
    echo "  $0 load --save-baseline           # Run load test and save as baseline"
    echo "  $0 smoke --compare                # Run smoke test and compare with baseline"
    echo "  $0 all --url https://custom.url   # Run all tests against custom URL"
}

# ─── Main ────────────────────────────────────────────────────────────────────

print_header

# Parse arguments
TEST_TYPE=""
SAVE_BASELINE="false"
COMPARE="false"

while [[ $# -gt 0 ]]; do
    case $1 in
        smoke|load|stress|soak|all)
            TEST_TYPE="$1"
            shift
            ;;
        --save-baseline)
            SAVE_BASELINE="true"
            shift
            ;;
        --compare)
            COMPARE="true"
            shift
            ;;
        --url)
            STAGING_URL="$2"
            shift 2
            ;;
        --api-key)
            STAGING_API_KEY="$2"
            shift 2
            ;;
        --threshold)
            K6_THRESHOLD="$2"
            shift 2
            ;;
        --help|-h)
            show_usage
            exit 0
            ;;
        *)
            print_error "Unknown option: $1"
            show_usage
            exit 1
            ;;
    esac
done

# Validate test type
if [ -z "$TEST_TYPE" ]; then
    print_error "No test type specified"
    show_usage
    exit 1
fi

# Setup
check_k6
ensure_directories
validate_staging

echo ""
print_info "Configuration:"
echo "  Target URL:  $STAGING_URL"
echo "  Test Type:   $TEST_TYPE"
echo "  Threshold:   ${K6_THRESHOLD}%"
echo "  Save Base:   $SAVE_BASELINE"
echo "  Compare:     $COMPARE"
echo ""

# Run tests
if [ "$TEST_TYPE" = "all" ]; then
    TESTS=("smoke" "load" "stress")
    for t in "${TESTS[@]}"; do
        run_test "$t" "$SAVE_BASELINE"
        if [ "$COMPARE" = "true" ]; then
            compare_with_baseline "$t"
        fi
        echo ""
    done
else
    run_test "$TEST_TYPE" "$SAVE_BASELINE"
    if [ "$COMPARE" = "true" ]; then
        compare_with_baseline "$TEST_TYPE"
    fi
fi

print_success "All tests completed"
