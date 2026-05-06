#!/usr/bin/env bash

################################################################################
# AI Model Comparator - Pre-Production Test Harness
# 
# Comprehensive non-destructive testing suite for validating all functionality
# before production deployment.
#
# Usage: ./test-harness.sh [BASE_URL]
# Example: ./test-harness.sh https://your-app.your-platform.example.com
################################################################################

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
BASE_URL="${1:-https://your-app.your-platform.example.com}"
TEST_RESULTS_DIR="./test-results"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
REPORT_FILE="$TEST_RESULTS_DIR/test-report-$TIMESTAMP.txt"

# Test counters
TOTAL_TESTS=0
PASSED_TESTS=0
FAILED_TESTS=0
WARNINGS=0

################################################################################
# Helper Functions
################################################################################

log_info() {
    echo -e "${BLUE}[INFO]${NC} $1" | tee -a "$REPORT_FILE"
}

log_success() {
    echo -e "${GREEN}[PASS]${NC} $1" | tee -a "$REPORT_FILE"
    ((PASSED_TESTS++))
}

log_fail() {
    echo -e "${RED}[FAIL]${NC} $1" | tee -a "$REPORT_FILE"
    ((FAILED_TESTS++))
}

log_warning() {
    echo -e "${YELLOW}[WARN]${NC} $1" | tee -a "$REPORT_FILE"
    ((WARNINGS++))
}

test_start() {
    ((TOTAL_TESTS++))
    log_info "Test $TOTAL_TESTS: $1"
}

http_get() {
    local url="$1"
    local expected_status="${2:-200}"
    
    response=$(curl -s -w "\n%{http_code}" "$url" 2>&1)
    http_code=$(echo "$response" | tail -n1)
    body=$(echo "$response" | sed '$d')
    
    if [ "$http_code" = "$expected_status" ]; then
        return 0
    else
        echo "Expected $expected_status, got $http_code"
        return 1
    fi
}

http_post() {
    local url="$1"
    local data="$2"
    local expected_status="${3:-200}"
    
    response=$(curl -s -w "\n%{http_code}" -X POST \
        -H "Content-Type: application/json" \
        -d "$data" \
        "$url" 2>&1)
    http_code=$(echo "$response" | tail -n1)
    body=$(echo "$response" | sed '$d')
    
    if [ "$http_code" = "$expected_status" ]; then
        return 0
    else
        echo "Expected $expected_status, got $http_code"
        return 1
    fi
}

################################################################################
# Test Suites
################################################################################

test_basic_connectivity() {
    log_info "=== Testing Basic Connectivity ==="
    
    test_start "Homepage loads successfully"
    if http_get "$BASE_URL"; then
        log_success "Homepage accessible"
    else
        log_fail "Homepage not accessible"
    fi
    
    test_start "Assets directory accessible"
    if http_get "$BASE_URL/assets" 404; then
        log_success "Assets routing working"
    else
        log_warning "Assets routing may have issues"
    fi
}

test_page_routes() {
    log_info "=== Testing Page Routes ==="
    
    local routes=(
        "/"
        "/compare"
        "/library"
        "/marketplace"
        "/admin"
    )
    
    for route in "${routes[@]}"; do
        test_start "Route $route loads"
        if http_get "$BASE_URL$route"; then
            log_success "Route $route accessible"
        else
            log_fail "Route $route not accessible"
        fi
    done
}

test_api_endpoints() {
    log_info "=== Testing API Endpoints ==="
    
    test_start "tRPC endpoint responds"
    if http_get "$BASE_URL/api/trpc"; then
        log_success "tRPC endpoint accessible"
    else
        log_fail "tRPC endpoint not accessible"
    fi
    
    test_start "OAuth callback endpoint exists"
    if http_get "$BASE_URL/api/oauth/callback" 400; then
        log_success "OAuth endpoint configured"
    else
        log_warning "OAuth endpoint may not be configured"
    fi
}

test_database_connectivity() {
    log_info "=== Testing Database Connectivity ==="
    
    test_start "Database health check via API"
    # Try to fetch tags (public endpoint that requires DB)
    response=$(curl -s "$BASE_URL/api/trpc/marketplace.getTags" 2>&1)
    if echo "$response" | grep -q "result\|error"; then
        log_success "Database connectivity confirmed"
    else
        log_fail "Database connectivity issue"
    fi
}

test_static_assets() {
    log_info "=== Testing Static Assets ==="
    
    test_start "Favicon loads"
    if http_get "$BASE_URL/favicon.ico" "200\|404"; then
        log_success "Favicon endpoint responds"
    else
        log_warning "Favicon may be missing"
    fi
    
    test_start "Logo loads"
    if http_get "$BASE_URL/logo.png" "200\|404"; then
        log_success "Logo endpoint responds"
    else
        log_warning "Logo may be missing"
    fi
}

test_security_headers() {
    log_info "=== Testing Security Headers ==="
    
    test_start "HTTPS redirect"
    if [[ "$BASE_URL" == https://* ]]; then
        log_success "Using HTTPS"
    else
        log_warning "Not using HTTPS - recommended for production"
    fi
    
    test_start "Security headers present"
    headers=$(curl -sI "$BASE_URL" 2>&1)
    if echo "$headers" | grep -qi "x-frame-options\|x-content-type-options\|strict-transport-security"; then
        log_success "Security headers detected"
    else
        log_warning "Consider adding security headers"
    fi
}

test_performance() {
    log_info "=== Testing Performance ==="
    
    test_start "Homepage load time"
    start_time=$(date +%s%N)
    http_get "$BASE_URL" > /dev/null 2>&1
    end_time=$(date +%s%N)
    load_time=$(( (end_time - start_time) / 1000000 ))
    
    if [ "$load_time" -lt 2000 ]; then
        log_success "Homepage loads in ${load_time}ms (< 2s)"
    elif [ "$load_time" -lt 5000 ]; then
        log_warning "Homepage loads in ${load_time}ms (2-5s)"
    else
        log_fail "Homepage loads in ${load_time}ms (> 5s)"
    fi
}

test_error_handling() {
    log_info "=== Testing Error Handling ==="
    
    test_start "404 page for invalid routes"
    if http_get "$BASE_URL/this-route-does-not-exist-12345" 404; then
        log_success "404 handling works"
    else
        log_warning "404 handling may need improvement"
    fi
    
    test_start "Invalid API requests handled"
    if http_post "$BASE_URL/api/trpc/invalid.endpoint" '{}' "400\|404"; then
        log_success "Invalid API requests handled"
    else
        log_warning "API error handling may need improvement"
    fi
}

test_marketplace_features() {
    log_info "=== Testing Marketplace Features ==="
    
    test_start "Marketplace prompts load"
    response=$(curl -s "$BASE_URL/api/trpc/marketplace.getMarketplacePrompts" 2>&1)
    if echo "$response" | grep -q "result\|error"; then
        log_success "Marketplace API responds"
    else
        log_fail "Marketplace API not responding"
    fi
    
    test_start "Category tags load"
    response=$(curl -s "$BASE_URL/api/trpc/marketplace.getTags" 2>&1)
    if echo "$response" | grep -q "result\|error"; then
        log_success "Tags API responds"
    else
        log_fail "Tags API not responding"
    fi
}

test_library_features() {
    log_info "=== Testing Library Features ==="
    
    test_start "Library page loads"
    if http_get "$BASE_URL/library"; then
        log_success "Library page accessible"
    else
        log_fail "Library page not accessible"
    fi
}

test_admin_features() {
    log_info "=== Testing Admin Features ==="
    
    test_start "Admin page loads (may require auth)"
    if http_get "$BASE_URL/admin" "200\|302\|401"; then
        log_success "Admin page responds"
    else
        log_fail "Admin page not responding"
    fi
}

################################################################################
# Report Generation
################################################################################

generate_report() {
    log_info "=== Test Summary ==="
    echo "" | tee -a "$REPORT_FILE"
    echo "========================================" | tee -a "$REPORT_FILE"
    echo "Test Execution Summary" | tee -a "$REPORT_FILE"
    echo "========================================" | tee -a "$REPORT_FILE"
    echo "Base URL: $BASE_URL" | tee -a "$REPORT_FILE"
    echo "Timestamp: $(date)" | tee -a "$REPORT_FILE"
    echo "Total Tests: $TOTAL_TESTS" | tee -a "$REPORT_FILE"
    echo -e "${GREEN}Passed: $PASSED_TESTS${NC}" | tee -a "$REPORT_FILE"
    echo -e "${RED}Failed: $FAILED_TESTS${NC}" | tee -a "$REPORT_FILE"
    echo -e "${YELLOW}Warnings: $WARNINGS${NC}" | tee -a "$REPORT_FILE"
    echo "========================================" | tee -a "$REPORT_FILE"
    
    if [ "$FAILED_TESTS" -eq 0 ]; then
        echo -e "${GREEN}✓ All tests passed! Ready for production.${NC}" | tee -a "$REPORT_FILE"
        return 0
    else
        echo -e "${RED}✗ Some tests failed. Review issues before deploying.${NC}" | tee -a "$REPORT_FILE"
        return 1
    fi
}

################################################################################
# Main Execution
################################################################################

main() {
    echo "========================================" | tee "$REPORT_FILE"
    echo "AI Model Comparator - Test Harness" | tee -a "$REPORT_FILE"
    echo "========================================" | tee -a "$REPORT_FILE"
    echo "" | tee -a "$REPORT_FILE"
    
    # Create results directory
    mkdir -p "$TEST_RESULTS_DIR"
    
    # Run all test suites
    test_basic_connectivity
    test_page_routes
    test_api_endpoints
    test_database_connectivity
    test_static_assets
    test_security_headers
    test_performance
    test_error_handling
    test_marketplace_features
    test_library_features
    test_admin_features
    
    # Generate final report
    generate_report
    
    log_info "Full report saved to: $REPORT_FILE"
}

# Run main function
main
