# Database Backup & Restore Guide

This directory contains a full SQL dump of the AI Model Comparator database for use when setting up a development or staging server.

## Files

| File | Description |
|---|---|
| `backup.sql` | Full schema + seed data dump (schema, all tables, reference data) |

## What's Included

The dump contains **40 tables** covering:

- **Core app tables** — `users`, `queries`, `responses`, `analyses`, `aiModels`
- **Auth tables** — `magic_link_codes`, `trusted_devices`, `login_attempts`, `user_passwords`, `email_verification_tokens`
- **Marketplace** — `marketplace_prompts`, `marketplace_results`, `prompt_likes`, `prompt_bookmarks`, `prompt_tags`
- **Workspace** — `workspaces`, `workspace_members`, `comparison_profiles`, `model_presets`
- **Admin / Config** — `system_config`, `systemStats`, `errorLogs`, `rateLimits`, `notifications`
- **Analytics** — `visitor_sessions`, `visitor_events`, `page_views`
- **Migrations** — `__drizzle_migrations`

> **Note:** The dump includes reference/seed data (e.g., AI models list) but **does not include** real user data, passwords, or API keys for security reasons. Those must be configured fresh on each environment.

---

## Restore to a New MySQL / TiDB Server

### Prerequisites

- MySQL 8.0+ or TiDB 6.0+
- A target database already created (e.g., `aicomparator_dev`)
- A database user with full privileges on that database

### Steps

```bash
# 1. Create the target database (if it doesn't exist)
mysql -h <HOST> -P <PORT> -u <USER> -p -e "CREATE DATABASE IF NOT EXISTS aicomparator_dev CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"

# 2. Restore the dump
mysql -h <HOST> -P <PORT> -u <USER> -p aicomparator_dev < database/backup.sql

# 3. Verify tables were created
mysql -h <HOST> -P <PORT> -u <USER> -p aicomparator_dev -e "SHOW TABLES;"
```

### For TiDB Cloud (production)

```bash
mysql --ssl-mode=REQUIRED \
  -h <TIDB_HOST> -P 4000 \
  -u <TIDB_USER> -p \
  <DATABASE_NAME> < database/backup.sql
```

---

## Regenerate the Backup

To refresh the dump with the latest schema and seed data, run:

```bash
# From the project root
mysqldump \
  --host=$DB_HOST \
  --port=$DB_PORT \
  --user=$DB_USER \
  --password=$DB_PASS \
  --ssl-mode=REQUIRED \
  --no-tablespaces \
  --add-drop-table \
  --complete-insert \
  --skip-lock-tables \
  $DB_NAME \
  > database/backup.sql
```

Or use the npm script (once added to `package.json`):

```bash
pnpm db:backup
```

---

## After Restore — Required Setup Steps

1. **Set environment variables** — Copy `.env.example` to `.env` and fill in all values (see `INSTALL.md`)
2. **Add admin user** — Register via magic link, then promote via SQL:
   ```sql
   UPDATE users SET role = 'admin' WHERE email = 'your@email.com';
   ```
3. **Add API keys** — Log in as admin → Admin panel → System Config → add OpenAI and Anthropic keys
4. **Run any pending migrations** — `pnpm db:push` to apply any schema changes made after this dump

---

## Backup Schedule Recommendation

For production, set up a nightly cron backup:

```bash
# /etc/cron.d/aicomparator-backup
0 2 * * * root mysqldump --ssl-mode=REQUIRED -h $DB_HOST -P 4000 -u $DB_USER -p$DB_PASS --skip-lock-tables $DB_NAME > /backups/aicomparator-$(date +\%Y\%m\%d).sql
```

Keep at least 7 days of rolling backups.
