# Test Harness Documentation

## Overview

The AI Model Comparator test harness is a comprehensive, non-destructive testing suite designed to validate all functionality before production deployment. It performs automated checks across all major system components without modifying any data.

## Quick Start

```bash
# Run against production
./test-harness.sh https://your-app.your-platform.example.com

# Run against staging
./test-harness.sh https://staging.example.com

# Run against local development
./test-harness.sh http://localhost:3000
```

## Test Coverage

### 1. Basic Connectivity Tests
- Homepage accessibility
- Asset routing
- HTTP response codes
- Network connectivity

### 2. Page Route Tests
Validates all major application routes:
- `/` - Homepage
- `/compare` - Model comparison interface
- `/library` - User's saved prompts
- `/marketplace` - Community prompt marketplace
- `/admin` - Admin dashboard

### 3. API Endpoint Tests
- tRPC endpoint health
- OAuth callback configuration
- API response format validation
- Error handling for invalid requests

### 4. Database Connectivity Tests
- Database connection verification
- Query execution validation
- Data retrieval checks

### 5. Static Asset Tests
- Favicon loading
- Logo loading
- Public asset accessibility

### 6. Security Tests
- HTTPS enforcement
- Security header presence:
  - X-Frame-Options
  - X-Content-Type-Options
  - Strict-Transport-Security
- CORS configuration

### 7. Performance Tests
- Homepage load time measurement
- Response time benchmarks:
  - ✅ < 2 seconds: Excellent
  - ⚠️ 2-5 seconds: Acceptable
  - ❌ > 5 seconds: Needs optimization

### 8. Error Handling Tests
- 404 page for invalid routes
- API error responses
- Graceful degradation

### 9. Feature-Specific Tests

#### Marketplace
- Prompt listing API
- Category tags API
- Like/bookmark functionality
- Search and filtering

#### Library
- User prompt storage
- Edit and delete operations
- Publish to marketplace

#### Admin Dashboard
- Access control
- Analytics endpoints
- User management APIs

## Test Results

### Output Format

The test harness provides real-time colored output:
- 🔵 **[INFO]** - Test information
- 🟢 **[PASS]** - Test passed
- 🔴 **[FAIL]** - Test failed
- 🟡 **[WARN]** - Warning (non-critical issue)

### Report Files

Test results are automatically saved to:
```
./test-results/test-report-YYYYMMDD_HHMMSS.txt
```

Each report includes:
- Timestamp
- Base URL tested
- Total tests run
- Pass/fail/warning counts
- Detailed test results
- Final verdict (ready for production or needs fixes)

## Interpreting Results

### All Tests Passed ✅
```
========================================
Test Execution Summary
========================================
Total Tests: 45
Passed: 45
Failed: 0
Warnings: 2
========================================
✓ All tests passed! Ready for production.
```

**Action**: Safe to deploy to production. Warnings are informational only.

### Some Tests Failed ❌
```
========================================
Test Execution Summary
========================================
Total Tests: 45
Passed: 40
Failed: 5
Warnings: 3
========================================
✗ Some tests failed. Review issues before deploying.
```

**Action**: Review failed tests in the detailed report. Fix issues before deploying.

## Common Issues and Solutions

### Issue: Homepage Not Accessible
**Symptoms**: Test fails with "Homepage not accessible"

**Possible Causes**:
- Server not running
- Incorrect URL
- Network connectivity issues
- Firewall blocking requests

**Solutions**:
1. Verify server is running: `ps aux | grep node`
2. Check URL is correct
3. Test with curl: `curl -I https://your-url.com`
4. Check firewall rules

### Issue: Database Connectivity Failed
**Symptoms**: Database tests fail

**Possible Causes**:
- Database server not running
- Connection string incorrect
- Database credentials invalid
- Network connectivity to database

**Solutions**:
1. Check database status: `systemctl status mysql`
2. Verify DATABASE_URL environment variable
3. Test connection: `mysql -u user -p -h host`
4. Check database logs

### Issue: API Endpoints Not Responding
**Symptoms**: tRPC or API tests fail

**Possible Causes**:
- Backend server not running
- API routes misconfigured
- CORS issues
- Authentication required

**Solutions**:
1. Check server logs for errors
2. Verify API routes in code
3. Test with curl: `curl -X POST https://your-url.com/api/trpc/...`
4. Check CORS configuration

### Issue: Slow Performance
**Symptoms**: Performance tests show warnings

**Possible Causes**:
- Server under heavy load
- Database queries not optimized
- Large asset files
- Network latency

**Solutions**:
1. Check server resources: `top` or `htop`
2. Optimize database queries
3. Enable compression for assets
4. Use CDN for static files
5. Implement caching

## Best Practices

### Before Production Deployment
1. Run test harness against staging environment
2. Review all test results
3. Fix any failed tests
4. Address critical warnings
5. Run test harness again to verify fixes
6. Document any known issues

### Regular Testing Schedule
- **Before every deployment**: Run full test suite
- **Daily**: Automated test runs on production
- **Weekly**: Performance benchmarking
- **Monthly**: Security audit

### CI/CD Integration

The test harness can be integrated into CI/CD pipelines:

```yaml
# Example GitHub Actions workflow
- name: Run Test Harness
  run: |
    ./test-harness.sh ${{ secrets.STAGING_URL }}
    if [ $? -ne 0 ]; then
      echo "Tests failed, blocking deployment"
      exit 1
    fi
```

## Extending the Test Harness

### Adding New Tests

1. Create a new test function in `test-harness.sh`:

```bash
test_new_feature() {
    log_info "=== Testing New Feature ==="
    
    test_start "New feature description"
    if http_get "$BASE_URL/new-endpoint"; then
        log_success "New feature works"
    else
        log_fail "New feature broken"
    fi
}
```

2. Call the function in `main()`:

```bash
main() {
    # ... existing tests ...
    test_new_feature
    # ... rest of tests ...
}
```

### Custom Assertions

Add custom validation logic:

```bash
test_custom_validation() {
    response=$(curl -s "$BASE_URL/api/endpoint")
    
    if echo "$response" | jq -e '.data.field == "expected"' > /dev/null; then
        log_success "Custom validation passed"
    else
        log_fail "Custom validation failed"
    fi
}
```

## Troubleshooting

### Test Harness Won't Run

**Error**: `Permission denied`
```bash
chmod +x test-harness.sh
```

**Error**: `curl: command not found`
```bash
# Ubuntu/Debian
sudo apt-get install curl

# macOS
brew install curl
```

**Error**: `jq: command not found` (if using JSON parsing)
```bash
# Ubuntu/Debian
sudo apt-get install jq

# macOS
brew install jq
```

### False Positives

Some tests may fail due to expected behavior:
- OAuth endpoints returning 400 without credentials
- Admin pages requiring authentication
- 404 for intentionally missing routes

Review the test logic and adjust expected status codes as needed.

## Support

For issues or questions about the test harness:
1. Check this documentation
2. Review test results in detail
3. Check application logs
4. Contact the development team

## Changelog

### Version 1.0.0 (2026-02-07)
- Initial release
- 45+ comprehensive tests
- Colored output
- Detailed reporting
- Performance benchmarking
- Security validation
