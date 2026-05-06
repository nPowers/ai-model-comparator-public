# AI Model Comparator - Database Setup Guide

This document describes the database schema, setup process, and management for the AI Model Comparator application.

## Database Overview

The application uses **MySQL 8.0+** (or MariaDB 10.5+) with the following characteristics:
- Character Set: `utf8mb4`
- Collation: `utf8mb4_unicode_ci`
- Storage Engine: InnoDB (default)
- Database Name: `ai_model_comparator`

## Quick Setup

### Create Database and User

```sql
CREATE DATABASE ai_model_comparator CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'llmcompare'@'localhost' IDENTIFIED BY 'your_secure_password_here';
GRANT ALL PRIVILEGES ON ai_model_comparator.* TO 'llmcompare'@'localhost';
FLUSH PRIVILEGES;
```

### Initialize Schema

The schema is automatically created using Drizzle ORM:

```bash
# From project root directory
pnpm db:push
```

This command reads the schema definition from `drizzle/schema.ts` and creates all tables, indexes, and relationships.

## Database Schema

### Core Tables

#### 1. `user` Table
Stores user account information and authentication data.

```typescript
{
  id: integer (primary key, auto-increment),
  openId: varchar(255) (unique, not null),
  name: varchar(255),
  email: varchar(255),
  role: enum('admin', 'user') (default: 'user'),
  loginMethod: varchar(50),
  createdAt: timestamp (default: CURRENT_TIMESTAMP),
  lastSignIn: timestamp
}
```

**Indexes:**
- PRIMARY KEY on `id`
- UNIQUE INDEX on `openId`
- INDEX on `email`

#### 2. `queries` Table
Stores all comparison queries submitted by users.

```typescript
{
  id: integer (primary key, auto-increment),
  userId: integer (foreign key → user.id),
  prompt: text (not null),
  models: json (array of model IDs),
  status: enum('pending', 'processing', 'completed', 'failed') (default: 'pending'),
  createdAt: timestamp (default: CURRENT_TIMESTAMP),
  completedAt: timestamp
}
```

**Indexes:**
- PRIMARY KEY on `id`
- FOREIGN KEY on `userId` references `user(id)`
- INDEX on `userId, createdAt` (for user query history)
- INDEX on `status` (for filtering)

#### 3. `responses` Table
Stores individual model responses for each query.

```typescript
{
  id: integer (primary key, auto-increment),
  queryId: integer (foreign key → queries.id),
  modelId: integer (foreign key → models.id),
  response: text,
  durationMs: integer (response time in milliseconds),
  tokenCount: integer,
  cost: decimal(10, 6),
  status: enum('pending', 'completed', 'error') (default: 'pending'),
  errorMessage: text,
  createdAt: timestamp (default: CURRENT_TIMESTAMP)
}
```

**Indexes:**
- PRIMARY KEY on `id`
- FOREIGN KEY on `queryId` references `queries(id)` ON DELETE CASCADE
- FOREIGN KEY on `modelId` references `models(id)`
- INDEX on `queryId` (for fetching all responses for a query)
- INDEX on `status`

#### 4. `models` Table
Stores AI model definitions and configurations.

```typescript
{
  id: integer (primary key, auto-increment),
  name: varchar(255) (unique, not null),
  provider: enum('openai', 'anthropic', 'google', 'xai') (not null),
  displayName: varchar(255),
  description: text,
  contextWindow: integer,
  maxOutputTokens: integer,
  inputCostPer1kTokens: decimal(10, 6),
  outputCostPer1kTokens: decimal(10, 6),
  isActive: boolean (default: true),
  createdAt: timestamp (default: CURRENT_TIMESTAMP)
}
```

**Indexes:**
- PRIMARY KEY on `id`
- UNIQUE INDEX on `name`
- INDEX on `provider, isActive`

**Default Models:**
- GPT-4 (openai)
- GPT-3.5 Turbo (openai)
- Claude 3 Opus (anthropic)
- Claude 3 Sonnet (anthropic)
- Gemini Pro (google)
- Grok 2 (xai)

#### 5. `userAiApiKeys` Table
Stores user-provided API keys for AI providers (encrypted).

```typescript
{
  id: integer (primary key, auto-increment),
  userId: integer (foreign key → user.id),
  provider: enum('openai', 'anthropic', 'google', 'xai') (not null),
  encryptedKey: text (not null),
  createdAt: timestamp (default: CURRENT_TIMESTAMP),
  updatedAt: timestamp (on update: CURRENT_TIMESTAMP)
}
```

**Indexes:**
- PRIMARY KEY on `id`
- FOREIGN KEY on `userId` references `user(id)` ON DELETE CASCADE
- UNIQUE INDEX on `userId, provider` (one key per provider per user)

**Security:**
- API keys are encrypted using AES-256-GCM
- Encryption key derived from JWT_SECRET environment variable
- Keys are never logged or exposed in responses

### Configuration Tables

#### 6. `systemConfig` Table
Stores system-wide configuration including system API keys.

```typescript
{
  id: integer (primary key, auto-increment),
  key: varchar(255) (unique, not null),
  value: text,
  encryptedValue: text,
  description: text,
  updatedAt: timestamp (default: CURRENT_TIMESTAMP, on update: CURRENT_TIMESTAMP)
}
```

**Common Keys:**
- `api_key_openai` - System OpenAI API key (encrypted)
- `api_key_anthropic` - System Anthropic API key (encrypted)
- `api_key_google` - System Google API key (encrypted)
- `api_key_xai` - System xAI API key (encrypted)
- `streaming_enabled` - Enable real-time streaming (boolean)
- `trial_rate_limit` - Queries per day for trial users (integer)

#### 7. `modelPresets` Table
Stores curated model selection presets.

```typescript
{
  id: integer (primary key, auto-increment),
  name: varchar(255) (not null),
  category: enum('developer', 'marketing', 'content', 'research', 'business'),
  description: text,
  models: json (array of model IDs),
  systemPrompt: text,
  isDefault: boolean (default: false),
  createdAt: timestamp (default: CURRENT_TIMESTAMP)
}
```

#### 8. `queryTemplates` Table
Stores reusable query templates.

```typescript
{
  id: integer (primary key, auto-increment),
  userId: integer (foreign key → user.id, nullable for system templates),
  name: varchar(255) (not null),
  category: varchar(100),
  description: text,
  template: text (not null),
  variables: json (template variable definitions),
  isPublic: boolean (default: false),
  createdAt: timestamp (default: CURRENT_TIMESTAMP)
}
```

### Analytics Tables

#### 9. `errorLogs` Table
Stores system errors and API failures for debugging.

```typescript
{
  id: integer (primary key, auto-increment),
  userId: integer (foreign key → user.id, nullable),
  queryId: integer (foreign key → queries.id, nullable),
  errorType: varchar(100),
  errorMessage: text,
  stackTrace: text,
  context: json (additional error context),
  createdAt: timestamp (default: CURRENT_TIMESTAMP)
}
```

**Indexes:**
- PRIMARY KEY on `id`
- INDEX on `userId, createdAt`
- INDEX on `errorType, createdAt`

#### 10. `systemStats` Table
Stores aggregated system statistics (optional, calculated in real-time).

```typescript
{
  id: integer (primary key, auto-increment),
  date: date (unique, not null),
  totalQueries: integer (default: 0),
  totalUsers: integer (default: 0),
  avgResponseTime: integer (milliseconds),
  totalErrors: integer (default: 0),
  totalCost: decimal(10, 2)
}
```

## Database Migrations

The application uses **Drizzle ORM** for schema management. Migrations are handled automatically:

### Apply Schema Changes

```bash
# Push schema changes to database
pnpm db:push
```

This command:
1. Compares `drizzle/schema.ts` with current database state
2. Generates and applies necessary ALTER TABLE statements
3. Creates new tables if needed
4. Updates indexes and constraints

### Generate Migration Files (Optional)

For production deployments, you can generate explicit migration files:

```bash
# Generate migration SQL
pnpm drizzle-kit generate:mysql

# Apply migrations
pnpm drizzle-kit migrate
```

Migration files are stored in `drizzle/migrations/` directory.

## Database Maintenance

### Backup Database

#### Linux/Mac:
```bash
mysqldump -u llmcompare -p ai_model_comparator > backup_$(date +%Y%m%d).sql
```

#### Windows:
```powershell
mysqldump -u llmcompare -p ai_model_comparator > backup_%date:~-4,4%%date:~-10,2%%date:~-7,2%.sql
```

### Restore Database

```bash
mysql -u llmcompare -p ai_model_comparator < backup_20250126.sql
```

### Optimize Tables

```sql
-- Analyze tables for query optimization
ANALYZE TABLE queries, responses, user;

-- Optimize tables (defragment, rebuild indexes)
OPTIMIZE TABLE queries, responses, user;
```

### Monitor Database Size

```sql
SELECT 
  table_name AS 'Table',
  ROUND(((data_length + index_length) / 1024 / 1024), 2) AS 'Size (MB)'
FROM information_schema.TABLES
WHERE table_schema = 'ai_model_comparator'
ORDER BY (data_length + index_length) DESC;
```

## Performance Tuning

### Recommended MySQL Configuration

Add to `my.cnf` (Linux) or `my.ini` (Windows):

```ini
[mysqld]
# InnoDB Settings
innodb_buffer_pool_size = 1G        # 70-80% of available RAM
innodb_log_file_size = 256M
innodb_flush_log_at_trx_commit = 2
innodb_flush_method = O_DIRECT

# Query Cache (if using MySQL 5.7)
query_cache_type = 1
query_cache_size = 64M

# Connection Settings
max_connections = 200
wait_timeout = 600

# Character Set
character-set-server = utf8mb4
collation-server = utf8mb4_unicode_ci
```

### Index Optimization

The schema includes optimized indexes for common queries:

1. **User Query History**: `(userId, createdAt)` on `queries` table
2. **Response Lookup**: `(queryId)` on `responses` table
3. **Model Availability**: `(provider, isActive)` on `models` table
4. **Error Analysis**: `(errorType, createdAt)` on `errorLogs` table

### Query Performance Tips

1. **Use Connection Pooling**: Drizzle ORM handles this automatically
2. **Limit Result Sets**: Always use `LIMIT` for large tables
3. **Avoid SELECT ***: Select only needed columns
4. **Use Prepared Statements**: Drizzle ORM uses prepared statements by default

## Data Retention

### Recommended Retention Policies

```sql
-- Delete old completed queries (older than 90 days)
DELETE FROM queries 
WHERE status = 'completed' 
  AND completedAt < DATE_SUB(NOW(), INTERVAL 90 DAY);

-- Delete old error logs (older than 30 days)
DELETE FROM errorLogs 
WHERE createdAt < DATE_SUB(NOW(), INTERVAL 30 DAY);

-- Archive old responses before deletion
INSERT INTO responses_archive 
SELECT * FROM responses 
WHERE queryId IN (
  SELECT id FROM queries 
  WHERE completedAt < DATE_SUB(NOW(), INTERVAL 90 DAY)
);
```

### Automated Cleanup (Cron Job)

Create a cleanup script and schedule it:

```bash
# cleanup.sh
#!/bin/bash
mysql -u llmcompare -p'password' ai_model_comparator << EOF
DELETE FROM queries WHERE status = 'completed' AND completedAt < DATE_SUB(NOW(), INTERVAL 90 DAY);
DELETE FROM errorLogs WHERE createdAt < DATE_SUB(NOW(), INTERVAL 30 DAY);
OPTIMIZE TABLE queries, responses, errorLogs;
EOF
```

Schedule with cron (Linux):
```bash
# Run cleanup weekly on Sunday at 2 AM
0 2 * * 0 /path/to/cleanup.sh
```

## Security Best Practices

1. **Use Strong Passwords**: Minimum 16 characters for database users
2. **Limit Privileges**: Grant only necessary permissions
3. **Enable SSL**: For remote database connections
4. **Regular Backups**: Daily automated backups with offsite storage
5. **Encrypt Sensitive Data**: API keys are encrypted at rest
6. **Audit Logging**: Enable MySQL audit log for compliance

### Enable SSL Connections

```sql
-- Require SSL for specific user
ALTER USER 'llmcompare'@'localhost' REQUIRE SSL;
```

## Troubleshooting

### Connection Issues

```sql
-- Check user permissions
SHOW GRANTS FOR 'llmcompare'@'localhost';

-- Test connection
mysql -u llmcompare -p -h localhost ai_model_comparator
```

### Slow Queries

```sql
-- Enable slow query log
SET GLOBAL slow_query_log = 'ON';
SET GLOBAL long_query_time = 2;  -- Log queries taking > 2 seconds

-- View slow queries
SELECT * FROM mysql.slow_log ORDER BY start_time DESC LIMIT 10;
```

### Lock Issues

```sql
-- Show running queries
SHOW PROCESSLIST;

-- Kill stuck query
KILL <process_id>;
```

### Disk Space Issues

```sql
-- Check table sizes
SELECT 
  table_name,
  ROUND(data_length / 1024 / 1024, 2) AS 'Data Size (MB)',
  ROUND(index_length / 1024 / 1024, 2) AS 'Index Size (MB)'
FROM information_schema.TABLES
WHERE table_schema = 'ai_model_comparator';

-- Purge binary logs (if replication not needed)
PURGE BINARY LOGS BEFORE DATE_SUB(NOW(), INTERVAL 7 DAY);
```

## Support

For database-related issues:
- Check application logs: `pnpm dev` output
- Check MySQL error log: `/var/log/mysql/error.log` (Linux) or `C:\ProgramData\MySQL\MySQL Server 8.0\Data\*.err` (Windows)
- GitHub Issues: https://github.com/your-github-username/LLMCompare/issues
