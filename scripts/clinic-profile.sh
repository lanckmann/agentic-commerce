#!/bin/bash
##############################################################################
# Clinic.js Profiling Script — Agentic Commerce Engine
# ═══════════════════════════════════════════════════════════════════════════
# Runs clinic.js profiling tools: doctor, flame, bubbleprof
# 
# Usage:
#   ./scripts/clinic-profile.sh [doctor|flame|bubbleprof|all] [options]
#
# Options:
#   --duration <seconds>   Duration to run the server (default: 60)
#   --load                 Run with k6 load test
#   --output <dir>         Output directory for reports
##############################################################################

set -euo pipefail

# ─── Configuration ───────────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
OUTPUT_DIR="$PROJECT_ROOT/tests/performance/clinic-reports"
DURATION=60
RUN_LOAD=false
PORT="${PORT:-3000}"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m'

# ─── Functions ───────────────────────────────────────────────────────────────

print_header() {
    echo ""
    echo -e "${CYAN}══════════════════════════════════════════════════════════════════${NC}"
    echo -e "${CYAN}  Clinic.js Profiler — Agentic Commerce Engine${NC}"
    echo -e "${CYAN}══════════════════════════════════════════════════════════════════${NC}"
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

check_dependencies() {
    print_info "Checking dependencies..."
    
    # Check if clinic is installed
    if ! npx clinic --version &> /dev/null; then
        print_warning "Clinic.js not found. Installing..."
        npm install -g clinic
    fi
    
    # Check if autocannon is installed (for load generation)
    if ! npx autocannon --version &> /dev/null; then
        print_warning "Autocannon not found. Installing..."
        npm install -g autocannon
    fi
    
    print_success "Dependencies OK"
}

ensure_build() {
    if [ ! -f "$PROJECT_ROOT/dist/server.js" ]; then
        print_info "Building project..."
        cd "$PROJECT_ROOT"
        npm run build
    fi
}

ensure_directories() {
    mkdir -p "$OUTPUT_DIR"
}

run_load_generator() {
    local DURATION_SEC=$1
    local TARGET_URL="http://localhost:$PORT"
    
    print_info "Starting load generator for ${DURATION_SEC}s..."
    
    # Use autocannon for load generation
    npx autocannon \
        -d "$DURATION_SEC" \
        -c 10 \
        -p 2 \
        --json \
        -m POST \
        -H "Content-Type: application/json" \
        -b '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_catalog","arguments":{"query":"test","limit":5}}}' \
        "$TARGET_URL/mcp/message" \
        > "$OUTPUT_DIR/autocannon_results.json" 2>&1 &
    
    LOAD_PID=$!
    echo $LOAD_PID
}

run_clinic_doctor() {
    print_info "Running clinic doctor..."
    local TIMESTAMP=$(date +%Y%m%d_%H%M%S)
    local REPORT_NAME="doctor_$TIMESTAMP"
    
    cd "$PROJECT_ROOT"
    
    if [ "$RUN_LOAD" = true ]; then
        # Run with load generation
        npx clinic doctor \
            --dest "$OUTPUT_DIR" \
            --name "$REPORT_NAME" \
            --on-port "$(run_load_generator $DURATION)" \
            -- node dist/server.js
    else
        # Run without load (manual testing)
        print_info "Server starting on port $PORT. Generate load manually or wait ${DURATION}s..."
        timeout "${DURATION}s" npx clinic doctor \
            --dest "$OUTPUT_DIR" \
            --name "$REPORT_NAME" \
            -- node dist/server.js || true
    fi
    
    print_success "Doctor report: $OUTPUT_DIR/$REPORT_NAME.clinic-doctor"
}

run_clinic_flame() {
    print_info "Running clinic flame..."
    local TIMESTAMP=$(date +%Y%m%d_%H%M%S)
    local REPORT_NAME="flame_$TIMESTAMP"
    
    cd "$PROJECT_ROOT"
    
    if [ "$RUN_LOAD" = true ]; then
        npx clinic flame \
            --dest "$OUTPUT_DIR" \
            --name "$REPORT_NAME" \
            --on-port "$(run_load_generator $DURATION)" \
            -- node dist/server.js
    else
        print_info "Server starting on port $PORT. Generate load manually or wait ${DURATION}s..."
        timeout "${DURATION}s" npx clinic flame \
            --dest "$OUTPUT_DIR" \
            --name "$REPORT_NAME" \
            -- node dist/server.js || true
    fi
    
    print_success "Flame graph: $OUTPUT_DIR/$REPORT_NAME.clinic-flame"
}

run_clinic_bubbleprof() {
    print_info "Running clinic bubbleprof..."
    local TIMESTAMP=$(date +%Y%m%d_%H%M%S)
    local REPORT_NAME="bubbleprof_$TIMESTAMP"
    
    cd "$PROJECT_ROOT"
    
    if [ "$RUN_LOAD" = true ]; then
        npx clinic bubbleprof \
            --dest "$OUTPUT_DIR" \
            --name "$REPORT_NAME" \
            --on-port "$(run_load_generator $DURATION)" \
            -- node dist/server.js
    else
        print_info "Server starting on port $PORT. Generate load manually or wait ${DURATION}s..."
        timeout "${DURATION}s" npx clinic bubbleprof \
            --dest "$OUTPUT_DIR" \
            --name "$REPORT_NAME" \
            -- node dist/server.js || true
    fi
    
    print_success "Bubbleprof report: $OUTPUT_DIR/$REPORT_NAME.clinic-bubbleprof"
}

run_all() {
    print_info "Running all clinic tools sequentially..."
    
    run_clinic_doctor
    sleep 5
    
    run_clinic_flame
    sleep 5
    
    run_clinic_bubbleprof
    
    print_success "All reports generated in $OUTPUT_DIR"
}

show_usage() {
    echo "Usage: $0 [doctor|flame|bubbleprof|all] [options]"
    echo ""
    echo "Profiling Tools:"
    echo "  doctor      CPU/memory analysis, identify bottlenecks"
    echo "  flame       CPU flame graph for hot path analysis"
    echo "  bubbleprof  Async operations visualization"
    echo "  all         Run all three tools sequentially"
    echo ""
    echo "Options:"
    echo "  --duration <seconds>   Duration to run profiling (default: 60)"
    echo "  --load                 Automatically run load test during profiling"
    echo "  --output <dir>         Output directory (default: tests/performance/clinic-reports)"
    echo "  --port <port>          Server port (default: 3000)"
    echo "  --help                 Show this help"
    echo ""
    echo "Examples:"
    echo "  $0 doctor                   # Run doctor with manual load"
    echo "  $0 flame --load --duration 120  # Run flame with auto load for 2min"
    echo "  $0 all --load               # Run all tools with auto load"
}

# ─── Main ────────────────────────────────────────────────────────────────────

print_header

# Parse arguments
TOOL=""

while [[ $# -gt 0 ]]; do
    case $1 in
        doctor|flame|bubbleprof|all)
            TOOL="$1"
            shift
            ;;
        --duration)
            DURATION="$2"
            shift 2
            ;;
        --load)
            RUN_LOAD=true
            shift
            ;;
        --output)
            OUTPUT_DIR="$2"
            shift 2
            ;;
        --port)
            PORT="$2"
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

if [ -z "$TOOL" ]; then
    print_error "No tool specified"
    show_usage
    exit 1
fi

# Setup
check_dependencies
ensure_build
ensure_directories

echo ""
print_info "Configuration:"
echo "  Tool:     $TOOL"
echo "  Duration: ${DURATION}s"
echo "  Load:     $RUN_LOAD"
echo "  Output:   $OUTPUT_DIR"
echo "  Port:     $PORT"
echo ""

# Run selected tool
case $TOOL in
    doctor)
        run_clinic_doctor
        ;;
    flame)
        run_clinic_flame
        ;;
    bubbleprof)
        run_clinic_bubbleprof
        ;;
    all)
        run_all
        ;;
esac

echo ""
print_info "To view reports, open the HTML files in $OUTPUT_DIR"
print_success "Profiling complete"
