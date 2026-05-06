# Deployment Guide

This guide covers deploying AI Model Comparator to a production server.

## Pre-Deployment Checklist

- [ ] Server meets minimum requirements (see README.md)
- [ ] Domain name configured and DNS pointing to server
- [ ] SSL certificate ready (Let's Encrypt recommended)
- [ ] Database server installed and secured
- [ ] `JWT_SECRET` or `ENCRYPTION_KEY` env var set (server refuses to start without one)
- [ ] `ALLOWED_EXTENSION_IDS` env var set with Chrome extension ID(s) (comma-separated)
- [ ] `stripe_webhook_secret` configured in `system_config` DB table (if using Stripe)
- [ ] Backup strategy in place
- [ ] Monitoring tools configured

## Step-by-Step Deployment

### 1. Server Preparation

#### Update System
```bash
sudo apt-get update
sudo apt-get upgrade -y
sudo apt-get install -y ufw fail2ban
```

#### Configure Firewall
```bash
# Allow SSH
sudo ufw allow 22/tcp

# Allow HTTP/HTTPS
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp

# Enable firewall
sudo ufw enable
```

#### Create Application User
```bash
sudo adduser --disabled-password --gecos "" aiapp
sudo usermod -aG sudo aiapp
su - aiapp
```

### 2. Install Dependencies

Run the installation script:
```bash
cd /home/aiapp
git clone <repository-url> ai-model-comparator
cd ai-model-comparator
chmod +x install.sh
./install.sh
```

### 3. Database Setup

#### Create Database
```bash
mysql -u root -p
```

```sql
CREATE DATABASE ai_comparator CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'ai_user'@'localhost' IDENTIFIED BY 'STRONG_PASSWORD_HERE';
GRANT ALL PRIVILEGES ON ai_comparator.* TO 'ai_user'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```

#### Secure MySQL
```bash
sudo mysql_secure_installation
```

Follow prompts:
- Set root password
- Remove anonymous users
- Disallow root login remotely
- Remove test database
- Reload privilege tables

### 4. Environment Configuration

The environment variables are managed through the your platform. For self-hosted deployments, you'll need to set:

**Required Variables:**
- `DATABASE_URL`: MySQL connection string
- `JWT_SECRET`: Secure random string (min 32 chars)
- `VITE_APP_ID`: OAuth application ID
- `OAUTH_SERVER_URL`: OAuth server URL
- `OWNER_OPEN_ID`: Initial admin user ID
- `OWNER_NAME`: Initial admin name

**Security Variables:**
- `ENCRYPTION_KEY`: AES-256 key for encrypting user API keys (required if `JWT_SECRET` not set)
- `ALLOWED_EXTENSION_IDS`: Comma-separated Chrome extension IDs allowed to connect via CORS (e.g., `abcdef123,xyz789`). Without this, no browser extensions can connect in production.

**Optional Variables:**
- `SENDGRID_API_KEY`: For email notifications
- `SENDGRID_FROM_EMAIL`: Sender email address
- `VITE_APP_TITLE`: Application title
- `VITE_APP_LOGO`: Logo path

**Database Configuration (system_config table):**
- `stripe_secret_key`: Stripe secret key for payment processing
- `stripe_webhook_secret`: Stripe webhook signing secret (webhooks are rejected without this)
- `stripe_enabled`: Set to `true` to enable Stripe payment processing

**Generate Secure JWT Secret:**
```bash
openssl rand -base64 32
```

### 5. Run Database Migrations

```bash
cd /home/aiapp/ai-model-comparator
pnpm db:push
```

Verify tables were created:
```bash
mysql -u ai_user -p ai_comparator -e "SHOW TABLES;"
```

### 6. Build Application

```bash
cd /home/aiapp/ai-model-comparator
pnpm build
```

Verify build completed successfully:
```bash
ls -la client/dist
```

### 7. Start with PM2

```bash
# Start application
pm2 start ecosystem.config.js --env production

# Save PM2 configuration
pm2 save

# Setup PM2 to start on boot
pm2 startup systemd -u aiapp --hp /home/aiapp

# Run the command PM2 outputs (will require sudo)
```

Verify application is running:
```bash
pm2 status
pm2 logs ai-model-comparator --lines 50
curl http://localhost:3000
```

### 8. Configure Nginx

#### Install Nginx
```bash
sudo apt-get install -y nginx
```

#### Create Nginx Configuration
```bash
sudo nano /etc/nginx/sites-available/ai-comparator
```

Add configuration:
```nginx
# Upstream to Node.js application
upstream ai_comparator {
    server 127.0.0.1:3000;
    keepalive 64;
}

# HTTP server (redirect to HTTPS)
server {
    listen 80;
    listen [::]:80;
    server_name yourdomain.com www.yourdomain.com;
    
    # Redirect all HTTP to HTTPS
    return 301 https://$server_name$request_uri;
}

# HTTPS server
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name yourdomain.com www.yourdomain.com;

    # SSL configuration (will be added by certbot)
    # ssl_certificate /etc/letsencrypt/live/yourdomain.com/fullchain.pem;
    # ssl_certificate_key /etc/letsencrypt/live/yourdomain.com/privkey.pem;

    # Security headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "no-referrer-when-downgrade" always;

    # Logging
    access_log /var/log/nginx/ai-comparator-access.log;
    error_log /var/log/nginx/ai-comparator-error.log;

    # Client body size limit
    client_max_body_size 10M;

    # Proxy to Node.js application
    location / {
        proxy_pass http://ai_comparator;
        proxy_http_version 1.1;
        
        # WebSocket support
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        
        # Proxy headers
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        
        # Timeouts
        proxy_connect_timeout 60s;
        proxy_send_timeout 60s;
        proxy_read_timeout 60s;
        
        # Disable buffering for SSE/streaming
        proxy_buffering off;
        proxy_cache_bypass $http_upgrade;
    }

    # Static files caching
    location ~* \.(jpg|jpeg|png|gif|ico|css|js|svg|woff|woff2|ttf|eot)$ {
        proxy_pass http://ai_comparator;
        expires 1y;
        add_header Cache-Control "public, immutable";
    }
}
```

#### Enable Site
```bash
# Test configuration
sudo nginx -t

# Enable site
sudo ln -s /etc/nginx/sites-available/ai-comparator /etc/nginx/sites-enabled/

# Remove default site
sudo rm /etc/nginx/sites-enabled/default

# Restart Nginx
sudo systemctl restart nginx
```

### 9. Setup SSL with Let's Encrypt

```bash
# Install Certbot
sudo apt-get install -y certbot python3-certbot-nginx

# Obtain certificate
sudo certbot --nginx -d yourdomain.com -d www.yourdomain.com

# Follow prompts:
# - Enter email address
# - Agree to terms
# - Choose whether to redirect HTTP to HTTPS (recommended: yes)

# Test automatic renewal
sudo certbot renew --dry-run
```

### 10. Configure Automatic Backups

#### Database Backup Script
```bash
sudo nano /usr/local/bin/backup-ai-comparator.sh
```

Add script:
```bash
#!/bin/bash
BACKUP_DIR="/home/aiapp/backups"
DATE=$(date +%Y%m%d_%H%M%S)
DB_NAME="ai_comparator"
DB_USER="ai_user"
DB_PASS="your-password"

mkdir -p $BACKUP_DIR

# Backup database
mysqldump -u $DB_USER -p$DB_PASS $DB_NAME | gzip > $BACKUP_DIR/db_$DATE.sql.gz

# Keep only last 7 days of backups
find $BACKUP_DIR -name "db_*.sql.gz" -mtime +7 -delete

echo "Backup completed: $DATE"
```

Make executable:
```bash
sudo chmod +x /usr/local/bin/backup-ai-comparator.sh
```

#### Setup Cron Job
```bash
crontab -e
```

Add daily backup at 2 AM:
```
0 2 * * * /usr/local/bin/backup-ai-comparator.sh >> /var/log/ai-comparator-backup.log 2>&1
```

### 11. Monitoring Setup

#### PM2 Monitoring
```bash
# Install PM2 monitoring
pm2 install pm2-logrotate

# Configure log rotation
pm2 set pm2-logrotate:max_size 10M
pm2 set pm2-logrotate:retain 7
```

#### System Monitoring
```bash
# Install monitoring tools
sudo apt-get install -y htop iotop nethogs

# Check system resources
htop
```

## Post-Deployment

### Verify Deployment

1. **Check Application**
   ```bash
   curl https://yourdomain.com
   pm2 status
   pm2 logs ai-model-comparator --lines 50
   ```

2. **Test Authentication**
   - Visit https://yourdomain.com
   - Click login
   - Verify OAuth flow works

3. **Test Core Features**
   - Submit a comparison query
   - Save a prompt
   - Browse marketplace
   - Check admin dashboard

4. **Check Logs**
   ```bash
   # Application logs
   pm2 logs ai-model-comparator
   
   # Nginx logs
   sudo tail -f /var/log/nginx/ai-comparator-access.log
   sudo tail -f /var/log/nginx/ai-comparator-error.log
   
   # System logs
   sudo journalctl -u nginx -f
   ```

### Performance Tuning

#### PM2 Optimization
```bash
# Adjust number of instances
pm2 scale ai-model-comparator 4

# Monitor memory usage
pm2 monit
```

#### Database Optimization
```sql
-- Add indexes for frequently queried columns
ALTER TABLE queries ADD INDEX idx_userId (userId);
ALTER TABLE marketplace_prompts ADD INDEX idx_publishedAt (publishedAt);
ALTER TABLE prompt_likes ADD INDEX idx_userId_promptId (userId, marketplacePromptId);

-- Analyze tables
ANALYZE TABLE queries, marketplace_prompts, prompt_likes;
```

#### Nginx Caching
Add to Nginx config:
```nginx
# Cache configuration
proxy_cache_path /var/cache/nginx levels=1:2 keys_zone=ai_cache:10m max_size=100m inactive=60m;
proxy_cache_key "$scheme$request_method$host$request_uri";
```

## Maintenance

### Regular Tasks

**Daily:**
- Check application logs for errors
- Monitor disk space
- Verify backups completed

**Weekly:**
- Review system resource usage
- Check for security updates
- Analyze error logs

**Monthly:**
- Update dependencies
- Review and optimize database
- Test backup restoration
- Security audit

### Update Procedure

```bash
# 1. Backup current version
cd /home/aiapp/ai-model-comparator
git stash
cp -r . ../ai-model-comparator-backup-$(date +%Y%m%d)

# 2. Pull latest changes
git pull origin main

# 3. Install dependencies
pnpm install

# 4. Run migrations
pnpm db:push

# 5. Build application
pnpm build

# 6. Restart application
pm2 restart ai-model-comparator

# 7. Verify
pm2 logs ai-model-comparator --lines 50
curl https://yourdomain.com
```

### Rollback Procedure

```bash
# Stop current version
pm2 stop ai-model-comparator

# Restore backup
cd /home/aiapp
rm -rf ai-model-comparator
cp -r ai-model-comparator-backup-YYYYMMDD ai-model-comparator
cd ai-model-comparator

# Restore database (if needed)
mysql -u ai_user -p ai_comparator < /home/aiapp/backups/db_YYYYMMDD_HHMMSS.sql.gz

# Restart application
pm2 restart ai-model-comparator
```

## Troubleshooting

### Application Won't Start
```bash
# Check logs
pm2 logs ai-model-comparator --err

# Check environment variables
pm2 env 0

# Verify database connection
mysql -u ai_user -p ai_comparator -e "SELECT 1;"

# Check port availability
sudo lsof -i :3000
```

### High Memory Usage
```bash
# Check memory usage
pm2 monit

# Restart application
pm2 restart ai-model-comparator

# Adjust max memory restart
pm2 set ai-model-comparator max_memory_restart 2G
```

### Database Connection Issues
```bash
# Check MySQL status
sudo systemctl status mysql

# Check connections
mysql -u root -p -e "SHOW PROCESSLIST;"

# Check max connections
mysql -u root -p -e "SHOW VARIABLES LIKE 'max_connections';"
```

### SSL Certificate Issues
```bash
# Check certificate status
sudo certbot certificates

# Renew certificate
sudo certbot renew

# Test Nginx configuration
sudo nginx -t
```

## Security Checklist

- [ ] Firewall configured (UFW)
- [ ] Fail2ban installed and configured
- [ ] SSH key authentication enabled
- [ ] Password authentication disabled
- [ ] MySQL secured (mysql_secure_installation)
- [ ] Strong passwords used
- [ ] SSL/TLS certificate installed
- [ ] Security headers configured in Nginx
- [ ] `JWT_SECRET` or `ENCRYPTION_KEY` set (server won't start without one)
- [ ] `ALLOWED_EXTENSION_IDS` set for Chrome extension CORS whitelist
- [ ] `stripe_webhook_secret` set in `system_config` table (Stripe rejects unsigned events)
- [ ] Session cookies scoped to `.your-domain.com` (7-day expiry)
- [ ] Regular backups automated
- [ ] Monitoring in place
- [ ] Log rotation configured
- [ ] System updates automated

## Support

For deployment issues:
- Check logs first
- Review this guide
- Consult README.md
- Contact support team

---

**Last Updated**: February 2026
