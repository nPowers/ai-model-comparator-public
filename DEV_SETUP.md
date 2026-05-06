# AI Model Comparator — Local / WSL Development Setup Guide

This document covers everything needed to run a fully functional local development copy of the AI Model Comparator on Windows Subsystem for Linux (WSL2) or any Ubuntu/Debian machine. It includes all required environment variables with their actual values (sensitive keys are marked for manual entry), how to seed the database from production data, and how to keep your local copy in sync with the live app.

---

## Prerequisites

| Tool | Minimum Version | Install Command |
|---|---|---|
| WSL2 (Ubuntu 22.04) | 22.04 LTS | `wsl --install -d Ubuntu-22.04` |
| Node.js | 22.x | `nvm install 22` |
| pnpm | 9.x | `npm install -g pnpm` |
| MySQL | 8.0 | `sudo apt install mysql-server` |
| Git | 2.x | `sudo apt install git` |

---

## Step 1 — Clone the Repository

```bash
git clone https://github.com/your-github-username/ai-model-comparator.git
cd ai-model-comparator
git checkout main
```

---

## Step 2 — Create the MySQL Database

```bash
sudo mysql -u root
```

Inside the MySQL shell:

```sql
CREATE DATABASE ai_model_comparator CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'ai_user'@'localhost' IDENTIFIED BY 'your_strong_password';
GRANT ALL PRIVILEGES ON ai_model_comparator.* TO 'ai_user'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```

---

## Step 3 — Create the `.env` File

Create a file named `.env` in the project root. Copy the block below and fill in every value marked `REPLACE_WITH_ACTUAL_VALUE`.

```env
# ─── Database ────────────────────────────────────────────────────────────────
DATABASE_URL=mysql://ai_user:your_strong_password@localhost:3306/ai_model_comparator

# ─── Auth / Session ──────────────────────────────────────────────────────────
# Generate a random 64-char string: openssl rand -hex 32
JWT_SECRET=REPLACE_WITH_ACTUAL_VALUE

# ─── Platform OAuth (required for login) ────────────────────────────────────────
# These values are fixed for the your-domain.com deployment
VITE_APP_ID=GDoec2ikgzP4TRWuKdYsye
OAUTH_SERVER_URL=https://your-oauth-server.example.com
VITE_OAUTH_PORTAL_URL=https://your-platform.example.com
OWNER_OPEN_ID=REPLACE_WITH_YOUR_OWNER_OPEN_ID
OWNER_NAME=REPLACE_WITH_YOUR_NAME

# ─── App Domain ──────────────────────────────────────────────────────────────
# Use localhost for local dev; use https://your-domain.com for production
VITE_APP_DOMAIN=http://localhost:3000
VITE_APP_URL=http://localhost:3000
VITE_FRONTEND_URL=http://localhost:3000

# ─── AI Provider API Keys (system-level) ─────────────────────────────────────
# These are stored in the system_config DB table at runtime.
# For local dev, the seed SQL will insert them — just replace the placeholders
# in the seed file before running it (search for REPLACE_WITH_ACTUAL_VALUE).
# Alternatively, add them via the Admin panel after first login.

# ─── Email (SendGrid) ────────────────────────────────────────────────────────
# Retrieve the full key from https://app.sendgrid.com → Settings → API Keys
SENDGRID_API_KEY=REPLACE_WITH_ACTUAL_VALUE   # starts with SG.
SENDGRID_FROM_EMAIL=admin@your-domain.com

# ─── Encryption (for stored user API keys) ───────────────────────────────────
# Generate: openssl rand -hex 32
ENCRYPTION_KEY=REPLACE_WITH_ACTUAL_VALUE

# ─── Stripe ──────────────────────────────────────────────────────────────────
# Test keys from https://dashboard.stripe.com/test/apikeys
STRIPE_SECRET_KEY=REPLACE_WITH_ACTUAL_VALUE       # sk_test_...
VITE_STRIPE_PUBLISHABLE_KEY=REPLACE_WITH_ACTUAL_VALUE  # pk_test_...
STRIPE_WEBHOOK_SECRET=REPLACE_WITH_ACTUAL_VALUE   # whsec_...

# ─── Manus Built-in Forge API (LLM proxy used by the app) ────────────────────
# These are provided by the your platform. For local dev you can leave these
# blank — the app will fall back to direct provider API keys from system_config.
BUILT_IN_FORGE_API_URL=https://your-forge-api.example.com
BUILT_IN_FORGE_API_KEY=REPLACE_WITH_ACTUAL_VALUE
VITE_FRONTEND_FORGE_API_KEY=REPLACE_WITH_ACTUAL_VALUE
VITE_FRONTEND_FORGE_API_URL=https://your-forge-api.example.com

# ─── Analytics (optional) ────────────────────────────────────────────────────
VITE_ANALYTICS_ENDPOINT=
VITE_ANALYTICS_WEBSITE_ID=

# ─── App Branding ─────────────────────────────────────────────────────────────
VITE_APP_TITLE=AI Model Comparator
VITE_APP_LOGO=/logo.png
```

> **Security:** Never commit `.env` to version control. The `.gitignore` already excludes it.

---

## Step 4 — Install Dependencies

```bash
pnpm install
```

---

## Step 5 — Run Schema Migrations

This creates all database tables from the Drizzle schema:

```bash
pnpm db:push
```

When prompted with interactive questions (e.g., "Is X table created or renamed?"), always choose **create table** for any new table.

---

## Step 6 — Load Production Seed Data

The seed file `ai-model-comparator-seed.sql` exports the live production data including all registered LLMs, prompt tags, saved prompts, comparison history, and marketplace content.

**Before running the seed, open the file and replace all occurrences of `REPLACE_WITH_ACTUAL_VALUE`** with the real API keys (OpenAI, Anthropic, xAI/Grok, Stripe). There are 6–7 occurrences in the `system_config` INSERT block near the top of the file.

```bash
# Edit the seed file first
nano ai-model-comparator-seed.sql   # or use VS Code

# Then load it
mysql -u ai_user -p ai_model_comparator < ai-model-comparator-seed.sql
```

Verify the data loaded correctly:

```sql
mysql -u ai_user -p ai_model_comparator -e "SELECT COUNT(*) FROM aiModels; SELECT COUNT(*) FROM user_prompts;"
```

Expected output: `14` models and `25` prompts (as of the last export).

---

## Step 7 — Start the Development Server

```bash
pnpm dev
```

The server starts on `http://localhost:3000`. You should see:

```
[HH:MM:SS] Server running on http://localhost:3000/
[HH:MM:SS] [OAuth] Initialized with baseURL: https://your-oauth-server.example.com
```

---

## Step 8 — First Login

Open `http://localhost:3000` in your browser. Click **Login** — this redirects to the Platform OAuth portal. After authenticating, you are returned to your local app.

> **Note:** OAuth login redirects back to `VITE_APP_DOMAIN`. For local dev this must be `http://localhost:3000`. If you see a redirect error, confirm this value in your `.env`.

---

## Keeping Your Local Copy in Sync with Production

### Pull latest code changes

```bash
git pull origin main
pnpm install          # in case new packages were added
pnpm db:push          # in case the schema changed
```

### Refresh seed data from production

When you want to pull the latest prompts, models, or other data from the live app, re-generate the seed file from the Manus sandbox and re-run it locally:

```bash
# Load the new seed (will DELETE and re-INSERT all seeded tables)
mysql -u ai_user -p ai_model_comparator < ai-model-comparator-seed.sql
```

> The seed script uses `DELETE FROM table` before each `INSERT`, so it is safe to run multiple times — it will not create duplicates.

### Apply a new schema column (example: `consecutiveErrors`)

When a new column is added to `drizzle/schema.ts`, run:

```bash
pnpm db:push
```

If `db:push` hangs on interactive prompts, apply the column directly via SQL:

```bash
mysql -u ai_user -p ai_model_comparator -e "ALTER TABLE aiModels ADD COLUMN IF NOT EXISTS consecutiveErrors INT NOT NULL DEFAULT 0;"
```

---

## Environment Variable Reference

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | **Yes** | MySQL connection string |
| `JWT_SECRET` | **Yes** | 64-char random string for session cookies |
| `VITE_APP_ID` | **Yes** | Platform OAuth app ID (`GDoec2ikgzP4TRWuKdYsye`) |
| `OAUTH_SERVER_URL` | **Yes** | Platform OAuth backend (`https://your-oauth-server.example.com`) |
| `VITE_OAUTH_PORTAL_URL` | **Yes** | Manus login portal (`https://your-platform.example.com`) |
| `OWNER_OPEN_ID` | **Yes** | Your platform account Open ID |
| `VITE_APP_DOMAIN` | **Yes** | App base URL (`http://localhost:3000` for dev) |
| `SENDGRID_API_KEY` | **Yes** | SendGrid API key (starts with `SG.`) |
| `SENDGRID_FROM_EMAIL` | **Yes** | Verified sender: `admin@your-domain.com` |
| `ENCRYPTION_KEY` | **Yes** | 32-byte hex key for encrypting stored user API keys |
| `STRIPE_SECRET_KEY` | For payments | Stripe secret key (`sk_test_...`) |
| `VITE_STRIPE_PUBLISHABLE_KEY` | For payments | Stripe publishable key (`pk_test_...`) |
| `STRIPE_WEBHOOK_SECRET` | For payments | Stripe webhook secret (`whsec_...`) |
| `BUILT_IN_FORGE_API_KEY` | Optional | Manus Forge LLM proxy key |
| `VITE_FRONTEND_FORGE_API_KEY` | Optional | Manus Forge key for frontend |

---

## System API Keys (stored in DB, not `.env`)

The AI provider keys (OpenAI, Anthropic, xAI/Grok) are stored in the `system_config` database table, not in `.env`. After loading the seed SQL and filling in the `REPLACE_WITH_ACTUAL_VALUE` placeholders, these keys are available automatically. You can also manage them through the Admin panel at `http://localhost:3000/admin` → **API Keys** tab.

| Config Key | Provider | Key Format |
|---|---|---|
| `api_key_openai` | OpenAI | `sk-proj-...` |
| `api_key_anthropic` | Anthropic | `sk-ant-api03-...` |
| `api_key_xai` | xAI / Grok | `xai-...` |

> **Important:** The xAI key must start with `xai-`. A key starting with anything else (e.g., a UUID) will fail validation. Re-enter it in the Admin panel if needed.

---

## Updating the Browser Extension for Local Dev

The extension points to the production URL (`https://your-domain.com`) by default. To test against your local server:

1. Open `extension/popup.js` and find the `API_BASE` constant.
2. Change it to `http://localhost:3000`.
3. Reload the extension in `chrome://extensions`.

Remember to revert this before packaging a release build.

---

## Common Issues

**`pnpm db:push` hangs on interactive prompts**
Use `yes "" | pnpm db:push` or apply schema changes directly via SQL as shown above.

**Login redirects to wrong URL**
Ensure `VITE_APP_DOMAIN=http://localhost:3000` in your `.env` and restart the dev server.

**Models not appearing on Compare page**
The `aiModels` table is empty. Run the seed SQL, or go to Admin → Models and add them manually.

**Grok/xAI key not saving**
The key must start with `xai-`. If the Admin panel shows it saved but it does not work, delete the row from `system_config` and re-enter it.

**Port 3000 already in use**
```bash
sudo lsof -i :3000
sudo kill -9 <PID>
```

**Database connection refused**
```bash
sudo systemctl start mysql
sudo systemctl status mysql
```

---

## Useful Commands

```bash
pnpm dev              # Start dev server (port 3000)
pnpm build            # Production build
pnpm test             # Run Vitest test suite
pnpm db:push          # Push schema changes to DB

# Database access
mysql -u ai_user -p ai_model_comparator

# Tail server logs
pnpm dev 2>&1 | tee dev.log

# Re-generate seed from production (run from Manus sandbox)
node generate_seed.cjs
```

---

*Last updated: April 2026. For questions, open an issue at [github.com/your-github-username/ai-model-comparator](https://github.com/your-github-username/ai-model-comparator).*
