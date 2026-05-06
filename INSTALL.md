# AI Model Comparator — Installation Guide

> **Last updated:** March 2026  
> **Production URL:** https://your-domain.com  
> **Repository:** https://github.com/your-github-username/AICompare

This guide covers everything required to install, configure, and run the AI Model Comparator on a Linux server (Ubuntu 22.04 LTS recommended). It supersedes the earlier `INSTALL_LINUX.md` and `INSTALL_WINDOWS.md` files.

---

## Table of Contents

1. [System Requirements](#1-system-requirements)
2. [Install System Dependencies](#2-install-system-dependencies)
3. [Clone the Repository](#3-clone-the-repository)
4. [Install Node.js Dependencies](#4-install-nodejs-dependencies)
5. [Configure Environment Variables](#5-configure-environment-variables)
6. [Database Setup](#6-database-setup)
7. [Run the Application](#7-run-the-application)
8. [Production Deployment](#8-production-deployment)
9. [Nginx Reverse Proxy](#9-nginx-reverse-proxy)
10. [SSL with Let's Encrypt](#10-ssl-with-lets-encrypt)
11. [Initial Admin Configuration](#11-initial-admin-configuration)
12. [Stripe Payment Integration](#12-stripe-payment-integration)
13. [Security Notes](#13-security-notes)
14. [Maintenance & Updates](#14-maintenance--updates)
15. [Troubleshooting](#15-troubleshooting)

---

## 1. System Requirements

| Component | Minimum | Recommended |
|---|---|---|
| OS | Ubuntu 20.04 LTS | Ubuntu 22.04 LTS |
| CPU | 2 vCPU | 4 vCPU |
| RAM | 2 GB | 4 GB |
| Disk | 10 GB free | 20 GB free |
| Node.js | v22.x | v22.13.0 |
| Package Manager | pnpm 10.x | pnpm 10.4.1 |
| Database | MySQL 8.0 / TiDB | MySQL 8.0+ |

---

## 2. Install System Dependencies

```bash
# Update system packages
sudo apt update && sudo apt upgrade -y

# Install build essentials and curl
sudo apt install -y build-essential curl git

# Install Node.js 22.x via NodeSource
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs

# Verify Node.js version (must be v22.x)
node --version

# Install pnpm globally
npm install -g pnpm@10.4.1

# Verify pnpm
pnpm --version

# Install MySQL 8.0 (skip if using an external managed database like TiDB or PlanetScale)
sudo apt install -y mysql-server
sudo systemctl enable mysql
sudo systemctl start mysql
```

---

## 3. Clone the Repository

```bash
# Clone from GitHub
git clone https://github.com/your-github-username/AICompare.git ai-model-comparator

cd ai-model-comparator
```

---

## 4. Install Node.js Dependencies

```bash
# Install all dependencies (respects pnpm-lock.yaml for reproducible installs)
pnpm install
```

This installs all runtime and development dependencies including:

| Category | Key Packages |
|---|---|
| Frontend | React 19, Tailwind CSS 4, Radix UI, Recharts, Framer Motion |
| Backend | Express 4, tRPC 11, Drizzle ORM, MySQL2, Jose (JWT) |
| Auth | Platform OAuth, Magic Link (SendGrid), bcrypt |
| Storage | AWS SDK v3 (S3), Winston logging |
| Dev Tools | Vite 7, TypeScript 5.9, Vitest, ESBuild |

---

## 5. Configure Environment Variables

Create a `.env` file in the project root. **Never commit this file to version control.**

```bash
cp .env.example .env   # if example exists, otherwise create manually
nano .env
```

### Required Variables

```env
# ─── Database ────────────────────────────────────────────────────────────────
DATABASE_URL=mysql://username:password@localhost:3306/ai_model_comparator

# ─── Authentication ──────────────────────────────────────────────────────────
JWT_SECRET=your_random_64_char_secret_here

# Platform OAuth (required for Manus-hosted OAuth login)
VITE_APP_ID=your_manus_app_id
OAUTH_SERVER_URL=https://your-oauth-server.example.com
VITE_OAUTH_PORTAL_URL=https://your-oauth-portal.example.com
OWNER_OPEN_ID=your_manus_open_id
OWNER_NAME=Your Name

# ─── Email (SendGrid — required for magic link login) ─────────────────────────
SENDGRID_API_KEY=SG.your_sendgrid_api_key
SENDGRID_FROM_EMAIL=noreply@yourdomain.com

# ─── Manus Built-in APIs ─────────────────────────────────────────────────────
BUILT_IN_FORGE_API_URL=https://your-forge-api.example.com
BUILT_IN_FORGE_API_KEY=your_forge_api_key
VITE_FRONTEND_FORGE_API_KEY=your_frontend_forge_key
VITE_FRONTEND_FORGE_API_URL=https://your-forge-api.example.com

# ─── File Storage (AWS S3 or compatible) ─────────────────────────────────────
AWS_ACCESS_KEY_ID=your_aws_access_key
AWS_SECRET_ACCESS_KEY=your_aws_secret_key
AWS_REGION=us-east-1
AWS_S3_BUCKET=your_bucket_name

# ─── App Configuration ────────────────────────────────────────────────────────
VITE_APP_TITLE=AI Model Comparator
VITE_APP_LOGO=/logo.png
VITE_APP_DOMAIN=https://your-domain.com

# ─── Analytics (optional) ────────────────────────────────────────────────────
VITE_ANALYTICS_ENDPOINT=https://your-analytics.example.com
VITE_ANALYTICS_WEBSITE_ID=your_website_id
```

### Optional: AI Provider API Keys (can also be set via Admin UI)

These can be added later through the Admin → System Config panel, but can also be set as environment variables:

```env
OPENAI_API_KEY=sk-proj-...
ANTHROPIC_API_KEY=sk-ant-api03-...
GOOGLE_AI_API_KEY=AIza...
XAI_API_KEY=xai-...
```

---

## 6. Database Setup

### Create the MySQL Database and User

```bash
sudo mysql -u root -p
```

```sql
CREATE DATABASE ai_model_comparator CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'comparator'@'localhost' IDENTIFIED BY 'your_strong_password';
GRANT ALL PRIVILEGES ON ai_model_comparator.* TO 'comparator'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```

Update `DATABASE_URL` in `.env`:

```env
DATABASE_URL=mysql://comparator:your_strong_password@localhost:3306/ai_model_comparator
```

### Push the Schema

```bash
# Generate migrations and apply them to the database
pnpm db:push
```

This creates all required tables. The full list of database tables is shown below.

| Table | Purpose |
|---|---|
| `users` | User accounts, roles, verification status |
| `aiModels` | AI model registry (provider, model ID, cost, status) |
| `queries` | All submitted comparison queries |
| `responses` | Individual model responses per query |
| `analyses` | AI-generated consensus and quality analysis |
| `apiKeys` | User-generated API keys for programmatic access |
| `userAiApiKeys` | User-provided AI provider keys (OpenAI, Anthropic, etc.) |
| `userModelKeys` | Per-model key overrides |
| `systemConfig` | Admin-managed system settings and API keys |
| `systemStats` | Aggregated platform statistics |
| `rateLimits` | Per-user rate limit tracking |
| `errorLogs` | Application error tracking |
| `magicLinkCodes` | Magic link authentication codes |
| `trustedDevices` | "Remember this device" tokens |
| `loginAttempts` | Failed login tracking and lockout |
| `passwordResetTokens` | Password reset flow tokens |
| `emailVerificationTokens` | Email verification tokens |
| `userPasswords` | Hashed passwords for password-based login |
| `userSystemPrompts` | Per-user custom system prompts |
| `modelPresets` | Curated model selection presets |
| `comparisonProfiles` | Saved model comparison profiles |
| `sharedQueries` | Shareable query result links |
| `userPrompts` | User's saved prompt library |
| `promptResults` | Results associated with saved prompts |
| `promptTags` | Tag assignments for prompts |
| `marketplacePrompts` | Community-published prompts |
| `marketplaceResults` | Results for marketplace prompts |
| `promptBookmarks` | User bookmarks of marketplace prompts |
| `promptLikes` | User likes on marketplace prompts |
| `userFeedback` | In-app user feedback submissions |
| `visitorSessions` | Anonymous visitor tracking sessions |
| `pageViews` | Page view events per session |
| `visitorEvents` | Custom interaction events |
| `workspaces` | Team workspace definitions |
| `workspaceMembers` | Workspace membership |
| `userInvitations` | Pending workspace invitations |
| `notifications` | In-app notification records |
| `notificationPreferences` | Per-user notification settings |
| `promptComparisons` | Original vs. AI-rewritten prompt comparisons |
| `responseRatings` | User ratings on individual model responses |

---

## 7. Run the Application

### Development Mode

```bash
pnpm dev
```

The server starts at `http://localhost:3000`. Hot module reloading is enabled for the frontend.

### Production Build

```bash
# Build frontend assets and server bundle
pnpm build

# Start the production server
pnpm start
```

### Run Tests

```bash
pnpm test
```

---

## 8. Production Deployment

### Using PM2 (Recommended)

```bash
# Install PM2 globally
npm install -g pm2

# Build the application
pnpm build

# Start with PM2 using the ecosystem config
pm2 start ecosystem.config.js

# Save the PM2 process list
pm2 save

# Configure PM2 to start on system boot
pm2 startup
# (Run the command that PM2 outputs)
```

The `ecosystem.config.js` file in the project root configures the app name, environment, and restart policy.

### Using systemd

Create `/etc/systemd/system/ai-comparator.service`:

```ini
[Unit]
Description=AI Model Comparator
After=network.target mysql.service

[Service]
Type=simple
User=ubuntu
WorkingDirectory=/home/ubuntu/ai-model-comparator
Environment=NODE_ENV=production
ExecStart=/usr/bin/node dist/index.js
Restart=on-failure
RestartSec=10
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable ai-comparator
sudo systemctl start ai-comparator
sudo systemctl status ai-comparator
```

---

## 9. Nginx Reverse Proxy

```bash
sudo apt install -y nginx
```

Create `/etc/nginx/sites-available/ai-comparator`:

```nginx
server {
    listen 80;
    server_name your-domain.com;

    # Redirect HTTP to HTTPS
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name your-domain.com;

    ssl_certificate     /etc/letsencrypt/live/your-domain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/your-domain.com/privkey.pem;

    # Security headers
    add_header X-Frame-Options "SAMEORIGIN";
    add_header X-Content-Type-Options "nosniff";
    add_header Referrer-Policy "strict-origin-when-cross-origin";
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;

    # Proxy to Node.js app
    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 120s;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/ai-comparator /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

---

## 10. SSL with Let's Encrypt

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com
# Certbot will automatically update the Nginx config with SSL paths
```

Certificates auto-renew via a cron job installed by Certbot. Verify with:

```bash
sudo certbot renew --dry-run
```

---

## 11. Initial Admin Configuration

After the app is running, complete the following steps through the web interface.

**Step 1 — First Login.** Navigate to `https://your-domain.com/magic-login`, enter your email address, and use the magic link sent to your inbox. The first registered user can be promoted to admin via SQL:

```sql
UPDATE users SET role = 'admin' WHERE email = 'your@email.com';
```

**Step 2 — Add AI Provider API Keys.** Go to **Admin → System Config** and add your provider keys:

| Provider | Key Format | Where to Get |
|---|---|---|
| OpenAI | `sk-proj-...` | platform.openai.com |
| Anthropic | `sk-ant-api03-...` | console.anthropic.com |
| Google AI | `AIza...` | aistudio.google.com |
| xAI (Grok) | `xai-...` | console.x.ai |

**Step 3 — Manage AI Models.** Go to **Admin → AI Models** to activate, deactivate, add, or edit models. Models added here automatically appear on the Compare page.

**Step 4 — Test a Query.** Navigate to **Compare**, select two or more models, enter a prompt, and click **Submit Query** to verify the system is working end-to-end.

---

## 12. Stripe Payment Integration

The application includes a fully integrated Stripe payment system for managing Pro and Mega subscriptions. Stripe keys are stored securely in the database and managed through the Admin panel — no `.env` changes are required after initial setup.

### 12.1 Create a Stripe Account

Sign up at [stripe.com](https://stripe.com) and complete identity verification (KYC) before going live. Stripe provides a free test environment that works immediately without KYC.

### 12.2 Obtain Your API Keys

From the [Stripe Dashboard](https://dashboard.stripe.com/apikeys), collect the following keys:

| Key | Format | Purpose |
|---|---|---|
| **Publishable Key (Test)** | `pk_test_...` | Frontend — safe to expose |
| **Secret Key (Test)** | `sk_test_...` | Server-side — keep private |
| **Publishable Key (Live)** | `pk_live_...` | Frontend — safe to expose |
| **Secret Key (Live)** | `sk_live_...` | Server-side — keep private |
| **Webhook Signing Secret** | `whsec_...` | Webhook signature verification |

### 12.3 Configure Stripe in Admin Panel

1. Log in as admin and navigate to **Admin → Payments**.
2. Enter your **Publishable Key** and **Secret Key** in the respective fields.
3. Enter the **Webhook Signing Secret** (see Section 12.4 below).
4. Set **Mode** to `Test` for development or `Live` for production.
5. Toggle **Enable Stripe Payments** to on.
6. Click **Save Configuration**, then **Test Connection** to verify the keys are working.

> **Security note:** Keys entered here are stored in the `system_config` database table. The secret key is never returned to the frontend — the admin panel only shows a masked version (e.g., `sk_test_...ab12`).

### 12.4 Set Up Stripe Webhooks

Webhooks allow Stripe to notify the application when payments succeed, subscriptions change, or invoices are paid. Without webhooks, user plan upgrades will not be applied automatically.

**Step 1 — Register the webhook endpoint** in the [Stripe Dashboard → Webhooks](https://dashboard.stripe.com/webhooks):

```
https://your-domain.com/api/stripe/webhook
```

**Step 2 — Select the following events** to listen for:

| Event | Purpose |
|---|---|
| `checkout.session.completed` | Activate subscription after payment |
| `customer.subscription.updated` | Sync plan changes and cancellations |
| `customer.subscription.deleted` | Downgrade user to Trial on cancellation |
| `invoice.payment_succeeded` | Record renewal payments |
| `invoice.payment_failed` | Record failed renewal attempts |

**Step 3 — Copy the Webhook Signing Secret** (`whsec_...`) shown after creating the endpoint and paste it into **Admin → Payments → Webhook Signing Secret**.

### 12.5 Test Mode

While in Test Mode, use the following test card numbers from Stripe:

| Card Number | Scenario |
|---|---|
| `4242 4242 4242 4242` | Successful payment |
| `4000 0000 0000 9995` | Card declined |
| `4000 0025 0000 3155` | 3D Secure authentication required |

Use any future expiry date (e.g., `12/28`) and any 3-digit CVC. No real charges are made in Test Mode.

### 12.6 Go Live

To switch from Test Mode to Live Mode:

1. Complete Stripe KYC verification in the Stripe Dashboard.
2. Go to **Admin → Payments** and update both keys to the `pk_live_...` / `sk_live_...` versions.
3. Register a new webhook endpoint in the Stripe Dashboard pointing to your production URL and update the Webhook Signing Secret.
4. Change **Mode** to `Live` and click **Save Configuration**.
5. Use the **Test Connection** button to confirm the live keys are valid.

> **Important:** Never mix test and live keys. Test keys (`pk_test_`, `sk_test_`) will not process real payments, and live keys (`pk_live_`, `sk_live_`) will charge real cards.

### 12.7 Card Data Security

The application is designed to comply with PCI DSS requirements:

- **No raw card numbers are ever stored.** Only the last 4 digits and card brand (e.g., Visa, Mastercard) are saved for display purposes.
- All payment processing is handled entirely by Stripe's hosted checkout page.
- CVV, full card numbers, and expiry dates are never transmitted to or stored on the application server.

---

## 13. Security Notes

The following security measures are built into the application and should not be disabled.

- **Magic link codes** expire after 15 minutes. Codes are single-use.
- **Login lockout** activates after 5 failed attempts for 15 minutes, with an email alert to the account owner.
- **JWT sessions** are signed with `JWT_SECRET`. Rotate this value if a breach is suspected (all sessions will be invalidated).
- **API keys** are stored hashed with bcrypt. Plain-text keys are never stored.
- **Rate limiting** is enforced per user tier: Trial (25 queries/month), Pro (1,000/month), Mega (unlimited).
- **CVE-2026-27942** (fast-xml-parser Buffer Overflow) is patched — `fast-xml-parser` is pinned to `>=5.3.8` via pnpm overrides.
- All user-provided AI API keys are encrypted at rest before database storage.

---

## 14. Maintenance & Updates

### Pull Latest Code

```bash
cd /home/ubuntu/ai-model-comparator
git pull origin main
pnpm install           # apply any new dependencies
pnpm db:push           # apply any schema migrations
pm2 restart all        # restart the server
```

### Database Backup

```bash
mysqldump -u comparator -p ai_model_comparator > backup_$(date +%Y%m%d_%H%M%S).sql
```

### View Logs

```bash
# PM2 logs (live)
pm2 logs

# systemd logs
sudo journalctl -u ai-comparator -f

# Nginx access/error logs
sudo tail -f /var/log/nginx/access.log
sudo tail -f /var/log/nginx/error.log
```

### Run the Test Harness

```bash
# Against production
./test-harness.sh https://your-domain.com

# Against local dev
./test-harness.sh http://localhost:3000
```

---

## 15. Troubleshooting

**Port 3000 already in use**

```bash
sudo lsof -i :3000
sudo kill -9 <PID>
```

**Database connection errors**

```bash
# Verify MySQL is running
sudo systemctl status mysql

# Test connection manually
mysql -u comparator -p -h localhost ai_model_comparator

# Confirm DATABASE_URL in .env matches your credentials
```

**Magic link emails not arriving**

Verify `SENDGRID_API_KEY` and `SENDGRID_FROM_EMAIL` are set correctly. Confirm the sending domain is verified in your SendGrid account under **Settings → Sender Authentication**.

**Node module errors after a pull**

```bash
rm -rf node_modules
pnpm install
```

**TypeScript build errors**

```bash
pnpm check   # runs tsc --noEmit to surface type errors
```

**pnpm version mismatch**

The project requires `pnpm@10.4.1`. Install the exact version:

```bash
npm install -g pnpm@10.4.1
```

---

*For additional help, open an issue at [https://github.com/your-github-username/AICompare/issues](https://github.com/your-github-username/AICompare/issues).*
