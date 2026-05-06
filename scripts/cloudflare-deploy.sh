#!/bin/bash

# Cloudflare Deployment and Testing Script
# This script helps deploy the application with Cloudflare CDN and test the integration

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
DOMAIN="${DOMAIN:-aicompare.com}"
CLOUDFLARE_ZONE_ID="${CLOUDFLARE_ZONE_ID:-}"
CLOUDFLARE_API_TOKEN="${CLOUDFLARE_API_TOKEN:-}"

echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE}Cloudflare CDN Deployment Script${NC}"
echo -e "${BLUE}========================================${NC}"
echo ""

# Function to print colored messages
print_success() {
    echo -e "${GREEN}✓ $1${NC}"
}

print_error() {
    echo -e "${RED}✗ $1${NC}"
}

print_warning() {
    echo -e "${YELLOW}⚠ $1${NC}"
}

print_info() {
    echo -e "${BLUE}ℹ $1${NC}"
}

# Check if domain is set
if [ -z "$DOMAIN" ]; then
    print_error "DOMAIN environment variable is not set"
    echo "Usage: DOMAIN=yourdomain.com ./scripts/cloudflare-deploy.sh"
    exit 1
fi

print_info "Domain: $DOMAIN"
echo ""

# Step 1: Check DNS propagation
print_info "Step 1: Checking DNS propagation..."
DNS_IP=$(dig +short $DOMAIN | head -n 1)

if [ -z "$DNS_IP" ]; then
    print_error "DNS not configured or not propagated yet"
    print_warning "Please update your nameservers to Cloudflare and wait for propagation"
    exit 1
else
    print_success "DNS resolved to: $DNS_IP"
    
    # Check if it's a Cloudflare IP
    if [[ $DNS_IP == 104.* ]] || [[ $DNS_IP == 172.* ]]; then
        print_success "Domain is using Cloudflare CDN"
    else
        print_warning "Domain may not be using Cloudflare CDN yet"
    fi
fi
echo ""

# Step 2: Check SSL certificate
print_info "Step 2: Checking SSL certificate..."
SSL_CHECK=$(curl -I -s -o /dev/null -w "%{http_code}" https://$DOMAIN 2>/dev/null || echo "000")

if [ "$SSL_CHECK" == "200" ] || [ "$SSL_CHECK" == "301" ] || [ "$SSL_CHECK" == "302" ]; then
    print_success "SSL certificate is valid"
    
    # Check for Cloudflare server header
    SERVER_HEADER=$(curl -I -s https://$DOMAIN 2>/dev/null | grep -i "server:" | awk '{print $2}')
    if [[ $SERVER_HEADER == *"cloudflare"* ]]; then
        print_success "Server header confirms Cloudflare: $SERVER_HEADER"
    else
        print_warning "Server header does not show Cloudflare: $SERVER_HEADER"
    fi
else
    print_error "SSL certificate check failed (HTTP $SSL_CHECK)"
    print_warning "Make sure SSL/TLS is set to 'Full (strict)' in Cloudflare"
fi
echo ""

# Step 3: Test cache headers
print_info "Step 3: Testing cache headers..."

# Test static asset caching
print_info "Testing static asset (should be cached)..."
STATIC_CACHE=$(curl -I -s https://$DOMAIN/assets/index.js 2>/dev/null | grep -i "cf-cache-status:" | awk '{print $2}' | tr -d '\r')

if [ -z "$STATIC_CACHE" ]; then
    print_warning "No CF-Cache-Status header found for static assets"
    print_info "This may be normal if the file doesn't exist yet"
else
    if [[ $STATIC_CACHE == "HIT" ]]; then
        print_success "Static assets are cached: $STATIC_CACHE"
    elif [[ $STATIC_CACHE == "MISS" ]]; then
        print_warning "Static asset cache miss (first request): $STATIC_CACHE"
        print_info "Try again in a few seconds for HIT status"
    else
        print_info "Static asset cache status: $STATIC_CACHE"
    fi
fi

# Test API caching (should bypass)
print_info "Testing API endpoint (should bypass cache)..."
API_CACHE=$(curl -I -s https://$DOMAIN/api/trpc 2>/dev/null | grep -i "cf-cache-status:" | awk '{print $2}' | tr -d '\r')

if [ -z "$API_CACHE" ]; then
    print_warning "No CF-Cache-Status header found for API"
else
    if [[ $API_CACHE == "BYPASS" ]] || [[ $API_CACHE == "DYNAMIC" ]]; then
        print_success "API correctly bypasses cache: $API_CACHE"
    else
        print_error "API should bypass cache but shows: $API_CACHE"
    fi
fi
echo ""

# Step 4: Measure response time
print_info "Step 4: Measuring response time..."

# Create curl format file
CURL_FORMAT=$(mktemp)
cat > $CURL_FORMAT << 'EOF'
time_namelookup:    %{time_namelookup}s\n
time_connect:       %{time_connect}s\n
time_appconnect:    %{time_appconnect}s\n
time_pretransfer:   %{time_pretransfer}s\n
time_starttransfer: %{time_starttransfer}s\n
time_total:         %{time_total}s\n
EOF

RESPONSE_TIME=$(curl -w "@$CURL_FORMAT" -o /dev/null -s https://$DOMAIN)
rm $CURL_FORMAT

echo "$RESPONSE_TIME"

# Extract time_starttransfer
TTFB=$(echo "$RESPONSE_TIME" | grep "time_starttransfer" | awk '{print $2}' | sed 's/s//')

# Check if TTFB is acceptable
if (( $(echo "$TTFB < 0.6" | bc -l) )); then
    print_success "Server response time is excellent: ${TTFB}s"
elif (( $(echo "$TTFB < 1.0" | bc -l) )); then
    print_success "Server response time is good: ${TTFB}s"
elif (( $(echo "$TTFB < 2.0" | bc -l) )); then
    print_warning "Server response time is acceptable: ${TTFB}s"
else
    print_error "Server response time is slow: ${TTFB}s"
    print_info "Consider enabling Argo Smart Routing or optimizing origin server"
fi
echo ""

# Step 5: Purge cache (if credentials provided)
if [ -n "$CLOUDFLARE_ZONE_ID" ] && [ -n "$CLOUDFLARE_API_TOKEN" ]; then
    print_info "Step 5: Purging Cloudflare cache..."
    
    PURGE_RESPONSE=$(curl -s -X POST "https://api.cloudflare.com/client/v4/zones/$CLOUDFLARE_ZONE_ID/purge_cache" \
        -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
        -H "Content-Type: application/json" \
        --data '{"purge_everything":true}')
    
    if echo "$PURGE_RESPONSE" | grep -q '"success":true'; then
        print_success "Cache purged successfully"
    else
        print_error "Cache purge failed"
        echo "$PURGE_RESPONSE"
    fi
    echo ""
else
    print_warning "Step 5: Skipping cache purge (credentials not provided)"
    print_info "Set CLOUDFLARE_ZONE_ID and CLOUDFLARE_API_TOKEN to enable cache purging"
    echo ""
fi

# Step 6: Test from multiple locations (if curl supports --resolve)
print_info "Step 6: Testing from multiple Cloudflare edge locations..."
print_info "Testing 3 requests to measure cache hit ratio..."

HITS=0
MISSES=0

for i in {1..3}; do
    sleep 1
    CACHE_STATUS=$(curl -I -s https://$DOMAIN/ 2>/dev/null | grep -i "cf-cache-status:" | awk '{print $2}' | tr -d '\r')
    
    if [[ $CACHE_STATUS == "HIT" ]]; then
        ((HITS++))
        print_success "Request $i: HIT"
    elif [[ $CACHE_STATUS == "MISS" ]]; then
        ((MISSES++))
        print_warning "Request $i: MISS"
    else
        print_info "Request $i: $CACHE_STATUS"
    fi
done

if [ $HITS -gt 0 ]; then
    HIT_RATIO=$(echo "scale=2; $HITS / 3 * 100" | bc)
    print_info "Cache hit ratio: ${HIT_RATIO}%"
    
    if (( $(echo "$HIT_RATIO >= 66" | bc -l) )); then
        print_success "Cache hit ratio is good"
    else
        print_warning "Cache hit ratio could be improved"
    fi
fi
echo ""

# Step 7: Check security headers
print_info "Step 7: Checking security headers..."

HEADERS=$(curl -I -s https://$DOMAIN 2>/dev/null)

check_header() {
    local header=$1
    local name=$2
    
    if echo "$HEADERS" | grep -qi "$header"; then
        print_success "$name header present"
    else
        print_warning "$name header missing"
    fi
}

check_header "strict-transport-security" "HSTS"
check_header "x-frame-options" "X-Frame-Options"
check_header "x-content-type-options" "X-Content-Type-Options"
check_header "x-xss-protection" "X-XSS-Protection"

echo ""

# Summary
echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE}Deployment Summary${NC}"
echo -e "${BLUE}========================================${NC}"
echo ""
echo "Domain: $DOMAIN"
echo "DNS Status: $([ -n "$DNS_IP" ] && echo "✓ Resolved" || echo "✗ Not resolved")"
echo "SSL Status: $([ "$SSL_CHECK" == "200" ] && echo "✓ Valid" || echo "✗ Invalid")"
echo "CDN Status: $(echo "$SERVER_HEADER" | grep -qi "cloudflare" && echo "✓ Active" || echo "⚠ Check configuration")"
echo "Response Time: ${TTFB}s"
echo "Cache Hit Ratio: ${HIT_RATIO:-0}%"
echo ""

# Recommendations
echo -e "${BLUE}Recommendations:${NC}"
echo ""

if (( $(echo "$TTFB > 0.6" | bc -l) )); then
    echo "• Consider enabling Argo Smart Routing for faster response times"
fi

if (( $(echo "${HIT_RATIO:-0} < 80" | bc -l) )); then
    echo "• Optimize cache headers to improve cache hit ratio"
fi

if ! echo "$HEADERS" | grep -qi "strict-transport-security"; then
    echo "• Enable HSTS in Cloudflare SSL/TLS settings"
fi

echo ""
print_success "Deployment check complete!"
