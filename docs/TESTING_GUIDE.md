# AI Model Comparator - Testing Guide

## Quick Start

### Test URL
Your development server is running at: **Check the Manus UI for your unique dev server URL**

### Admin Access
As the project owner, you are automatically logged in as an admin when you access the site through the Manus interface.

---

## Testing Features

### 1. Homepage & Navigation
- Visit the homepage at `/`
- Verify navigation menu shows: Home, Compare, History, Settings, Admin
- Check that the hero section displays correctly
- Verify "Start Comparing" and "Admin Dashboard" buttons work

### 2. Model Comparison (`/compare`)
**Basic Query:**
1. Enter a test prompt (e.g., "Explain quantum computing in simple terms")
2. Select 2-3 models from the list
3. Click "Compare Models"
4. Verify responses appear for each selected model
5. Check timing metrics are displayed
6. Verify quality scores are calculated

**Slash Commands:**
1. Test `/rank` command:
   - Enter: `/rank Which programming language is best for web development?`
   - Select multiple models
   - Verify ranking table appears with scores
   
2. Test `/estimate` command:
   - Enter: `/estimate How many hours to build a simple blog?`
   - Select multiple models
   - Verify consensus estimate and summary appear

### 3. Query History (`/history`)
1. Navigate to History page
2. Verify previous queries are listed
3. Click on a query to view details
4. Test filtering by date range
5. Test export functionality (JSON, CSV, Markdown)

### 4. Settings Page (`/settings`)
**API Key Management:**
1. Go to Settings
2. Add API keys for different providers:
   - OpenAI: `sk-test-...`
   - Anthropic: `sk-ant-test-...`
   - Google: `AIza...`
   - xAI: `xai-test-...`
3. Verify keys are saved (masked in UI)
4. Test editing/deleting keys

**System Prompts:**
1. Create a custom system prompt
2. Set it as default
3. Test using it in a query
4. Verify it affects model responses

**Model Presets:**
1. Browse available presets by category
2. Select a preset (e.g., "Code Review Panel")
3. Verify correct models are pre-selected
4. Create a custom preset
5. Test using your custom preset

### 5. Admin Dashboard (`/admin`)
**User Management:**
1. Navigate to Admin page
2. View list of users
3. Test changing user roles (trial → pro → mega)
4. Verify role changes affect rate limits

**System Stats:**
1. Check dashboard displays:
   - Total queries
   - Active users
   - Average response times
   - Quality scores
2. Verify graphs render correctly
3. Test date range filtering

**Error Logs:**
1. View error log list
2. Click "Explain This" on an error
3. Verify AI-powered explanation appears

### 6. Admin Configuration (`/admin/config`)
**Feature Toggles:**
1. Toggle "Real-Time Streaming" on/off
2. Verify feature availability changes
3. Test other feature toggles

**System API Keys:**
1. Add system-wide API keys for each provider
2. These are used as fallback when users don't provide their own
3. Verify keys are encrypted and stored securely

**Default System Prompts:**
1. Edit default prompt
2. Edit ranking prompt
3. Edit estimation prompt
4. Save changes
5. Verify new prompts are used in queries

### 7. Public Stats Dashboard (`/stats`)
1. Visit `/stats` (accessible to all users)
2. Verify 14-day performance graphs display:
   - Daily query volume
   - Response time trends
   - Quality score trends
3. Check summary cards show correct aggregates
4. Verify no individual user data is exposed

### 8. Rate Limiting
**Testing Rate Limits by Role:**

**Trial User (10 queries/day, 100/month, max 2 models):**
1. Create/switch to trial user
2. Make 10 queries
3. Verify 11th query is blocked
4. Try selecting 3 models → should be limited to 2

**Pro User (100 queries/day, 1000/month, max 5 models):**
1. Upgrade user to pro
2. Verify increased limits

**Mega User (1000 queries/day, 10000/month, max 10 models):**
1. Upgrade user to mega
2. Verify unlimited model selection

**Rate Limit Bypass with User API Keys:**
1. Add your own API keys in Settings
2. Make queries using models with your keys
3. Verify rate limits are bypassed
4. Check "Rate Limit Status" shows "Bypassed"

### 9. Real-Time Streaming (if enabled)
1. Enable streaming in Admin Config
2. Start a new query
3. Verify responses stream in real-time
4. Check partial results appear before completion
5. Verify streaming only works on web (not API)

---

## API Testing

### REST API Endpoints

**Base URL:** `https://your-dev-url.your-platform.example.com/api`

**Authentication:**
Generate an API key in Settings, then include in headers:
```
Authorization: Bearer your-api-key-here
```

**Test Endpoints:**

1. **POST /api/query**
   ```bash
   curl -X POST https://your-url/api/query \
     -H "Authorization: Bearer YOUR_API_KEY" \
     -H "Content-Type: application/json" \
     -d '{
       "prompt": "Explain AI",
       "modelIds": [1, 2, 3]
     }'
   ```

2. **GET /api/models**
   ```bash
   curl https://your-url/api/models \
     -H "Authorization: Bearer YOUR_API_KEY"
   ```

3. **POST /api/rank**
   ```bash
   curl -X POST https://your-url/api/rank \
     -H "Authorization: Bearer YOUR_API_KEY" \
     -H "Content-Type: application/json" \
     -d '{
       "prompt": "/rank Best programming language?",
       "modelIds": [1, 2, 3]
     }'
   ```

4. **POST /api/estimate**
   ```bash
   curl -X POST https://your-url/api/estimate \
     -H "Authorization: Bearer YOUR_API_KEY" \
     -H "Content-Type: application/json" \
     -d '{
       "prompt": "/estimate Project timeline?",
       "modelIds": [1, 2, 3]
     }'
   ```

---

## Configuration

### Setting Up System API Keys

**Important:** Before testing queries, you need to configure system API keys in Admin Config.

1. Navigate to `/admin/config`
2. Go to "API Keys" tab
3. Add keys for each provider:
   - **OpenAI:** Get from https://platform.openai.com/api-keys
   - **Anthropic:** Get from https://console.anthropic.com/
   - **Google:** Get from https://makersuite.google.com/app/apikey
   - **xAI:** Get from https://console.x.ai/

4. Click "Save" for each key
5. Keys are encrypted with AES-256-GCM before storage

### User API Keys (Optional)

Users can provide their own API keys to:
- Bypass rate limits
- Use their own quotas
- Maintain privacy

**To add user API keys:**
1. Go to Settings
2. Click "API Keys" tab
3. Add keys for providers you want to use
4. System automatically uses user keys when available
5. Falls back to system keys if user keys are missing/invalid

---

## Troubleshooting

### Queries Failing
- **Check system API keys are configured** in Admin Config
- Verify API keys are valid and have quota
- Check error logs in Admin Dashboard
- Use "Explain This" feature for AI-powered debugging

### Rate Limits Not Working
- Verify user role is set correctly
- Check rate limit configuration in database
- Test with different user roles

### Streaming Not Working
- Ensure streaming is enabled in Admin Config
- Check WebSocket connection in browser console
- Verify feature toggle is set to `true`

### Stats Not Displaying
- Ensure there is query data in the last 14 days
- Check database connection
- Verify admin permissions

---

## Security Testing

### Test Security Features

1. **API Key Hashing:**
   - Add an API key
   - Check database: key should be hashed (not plaintext)
   - Verify PBKDF2 with salt is used

2. **User AI Keys Encryption:**
   - Add user AI keys in Settings
   - Check database: keys should be encrypted
   - Verify AES-256-GCM encryption

3. **Input Validation:**
   - Try SQL injection in prompts
   - Try XSS attacks in input fields
   - Verify all inputs are sanitized

4. **Role-Based Access:**
   - Try accessing `/admin` as non-admin
   - Verify redirect to homepage
   - Test admin-only API endpoints

5. **Rate Limiting:**
   - Make rapid requests
   - Verify rate limits are enforced
   - Test bypass with user API keys

---

## Performance Testing

### Load Testing
1. Use multiple browser tabs to simulate concurrent users
2. Monitor response times in Stats dashboard
3. Check database performance
4. Verify caching is working

### Response Time Testing
1. Compare response times across models
2. Check timing metrics are accurate
3. Verify async execution (models query in parallel)

---

## Next Steps

After testing:
1. Configure production API keys
2. Set appropriate rate limits for your use case
3. Customize system prompts for your domain
4. Create additional model presets
5. Deploy to production using the Publish button in Manus UI

---

## Support

If you encounter issues:
1. Check error logs in Admin Dashboard
2. Use "Explain This" feature for AI-powered debugging
3. Review documentation in `/docs` directory
4. Check database schema in `drizzle/schema.ts`

---

## Database Access

To view/edit data directly:
1. Go to Manus Management UI
2. Click "Database" panel
3. Use CRUD interface to manage records
4. Connection info available in bottom-left settings

---

## Deployment

When ready to deploy:
1. Create a checkpoint with `webdev_save_checkpoint`
2. Click "Publish" button in Manus UI
3. Configure custom domain if desired
4. Monitor via Dashboard panel

---

**Happy Testing! 🚀**
