# AI Model Comparator - Linux Installation Guide

This guide provides step-by-step instructions for installing and running the AI Model Comparator on Linux systems (Ubuntu 20.04+, Debian, or similar distributions).

## Prerequisites

Before starting, ensure you have:
- A Linux system with sudo privileges
- Internet connection
- At least 2GB of free disk space
- API keys for AI providers (OpenAI, Anthropic, etc.) - optional for initial setup

## Step 1: Install System Dependencies

### Update Package Manager
```bash
sudo apt update
sudo apt upgrade -y
```

### Install Node.js 22.x
```bash
# Install Node.js from NodeSource repository
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs

# Verify installation
node --version  # Should show v22.x.x
npm --version   # Should show 10.x.x or higher
```

### Install pnpm
```bash
npm install -g pnpm
pnpm --version  # Should show 9.x.x or higher
```

### Install MySQL/MariaDB
```bash
# Option 1: MySQL
sudo apt install -y mysql-server mysql-client

# Option 2: MariaDB (recommended)
sudo apt install -y mariadb-server mariadb-client

# Start the database service
sudo systemctl start mysql  # or mariadb
sudo systemctl enable mysql  # or mariadb

# Secure the installation
sudo mysql_secure_installation
```

### Install Git
```bash
sudo apt install -y git
```

## Step 2: Clone the Repository

```bash
# Clone from GitHub
git clone https://github.com/your-github-username/LLMCompare.git
cd LLMCompare

# Switch to DEV branch
git checkout DEV
```

## Step 3: Database Setup

### Create Database and User
```bash
# Log into MySQL
sudo mysql -u root -p

# Run these SQL commands:
CREATE DATABASE ai_model_comparator CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'llmcompare'@'localhost' IDENTIFIED BY 'your_secure_password_here';
GRANT ALL PRIVILEGES ON ai_model_comparator.* TO 'llmcompare'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```

### Configure Database Connection
```bash
# Create .env file
cp .env.example .env

# Edit .env file
nano .env
```

Add the following configuration:
```env
# Database Configuration
DATABASE_URL=mysql://llmcompare:your_secure_password_here@localhost:3306/ai_model_comparator

# JWT Secret (generate a random string)
JWT_SECRET=your_random_jwt_secret_here_min_32_chars

# OAuth Configuration (provided by your platform)
VITE_APP_ID=your_app_id
OAUTH_SERVER_URL=https://your-oauth-server.example.com
VITE_OAUTH_PORTAL_URL=https://your-oauth-portal.example.com

# Owner Information
OWNER_OPEN_ID=your_open_id
OWNER_NAME=Your Name

# Manus Built-in APIs
BUILT_IN_FORGE_API_URL=https://your-forge-api.example.com
BUILT_IN_FORGE_API_KEY=your_forge_api_key
VITE_FRONTEND_FORGE_API_KEY=your_frontend_forge_key
VITE_FRONTEND_FORGE_API_URL=https://your-forge-api.example.com

# Analytics (optional)
VITE_ANALYTICS_ENDPOINT=https://your-analytics.example.com
VITE_ANALYTICS_WEBSITE_ID=your_website_id

# App Configuration
VITE_APP_TITLE=AI Model Comparator
VITE_APP_LOGO=/logo.png
```

## Step 4: Install Dependencies

```bash
# Install all project dependencies
pnpm install
```

This will install:
- React 19 and related frontend libraries
- Express 4 for the backend server
- tRPC 11 for type-safe API calls
- Drizzle ORM for database operations
- Tailwind CSS 4 for styling
- And all other required packages

## Step 5: Initialize Database Schema

```bash
# Push database schema to MySQL
pnpm db:push
```

This command will:
- Create all required tables (users, queries, responses, API keys, etc.)
- Set up indexes and relationships
- Initialize the database structure

## Step 6: Start the Development Server

```bash
# Start the dev server
pnpm dev
```

The application will start on `http://localhost:3000`

You should see output like:
```
[HH:MM:SS] Server running on http://localhost:3000/
[HH:MM:SS] [OAuth] Initialized with baseURL: https://your-oauth-server.example.com
```

## Step 7: Access the Application

Open your web browser and navigate to:
```
http://localhost:3000
```

You should see the AI Model Comparator homepage.

## Step 8: Initial Configuration

### 1. Login
- Click "Login" in the top right
- Authenticate with your platform account

### 2. Add API Keys (Settings Page)
- Navigate to Settings → Model API Keys
- Add your OpenAI API key: `sk-proj-...`
- Add your Anthropic API key: `sk-ant-api03-...`
- Add other provider keys as needed

### 3. Test the System
- Go to Compare page
- Select 2-3 models
- Enter a test prompt
- Click "Submit Query"
- Verify responses appear correctly

## Production Deployment

### Using PM2 (Process Manager)

```bash
# Install PM2 globally
npm install -g pm2

# Build the application
pnpm build

# Start with PM2
pm2 start ecosystem.config.js

# Save PM2 configuration
pm2 save

# Setup PM2 to start on boot
pm2 startup
```

### Using systemd Service

Create `/etc/systemd/system/ai-comparator.service`:

```ini
[Unit]
Description=AI Model Comparator
After=network.target mysql.service

[Service]
Type=simple
User=your_username
WorkingDirectory=/path/to/LLMCompare
Environment=NODE_ENV=production
ExecStart=/usr/bin/node server/_core/index.js
Restart=on-failure
RestartSec=10

[Install]
WantedBy=multi-user.target
```

Enable and start:
```bash
sudo systemctl daemon-reload
sudo systemctl enable ai-comparator
sudo systemctl start ai-comparator
sudo systemctl status ai-comparator
```

### Nginx Reverse Proxy

Install Nginx:
```bash
sudo apt install -y nginx
```

Create `/etc/nginx/sites-available/ai-comparator`:
```nginx
server {
    listen 80;
    server_name your-domain.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Enable the site:
```bash
sudo ln -s /etc/nginx/sites-available/ai-comparator /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

### SSL with Let's Encrypt

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com
```

## Troubleshooting

### Port 3000 Already in Use
```bash
# Find process using port 3000
sudo lsof -i :3000

# Kill the process
sudo kill -9 <PID>
```

### Database Connection Errors
```bash
# Check MySQL is running
sudo systemctl status mysql

# Test connection
mysql -u llmcompare -p -h localhost ai_model_comparator

# Check DATABASE_URL in .env matches your configuration
```

### Permission Errors
```bash
# Fix ownership
sudo chown -R $USER:$USER /path/to/LLMCompare

# Fix permissions
chmod -R 755 /path/to/LLMCompare
```

### Node Module Issues
```bash
# Clear cache and reinstall
rm -rf node_modules pnpm-lock.yaml
pnpm install
```

## Maintenance

### Update the Application
```bash
cd /path/to/LLMCompare
git pull origin DEV
pnpm install
pnpm db:push  # Apply any schema changes
pm2 restart all  # or sudo systemctl restart ai-comparator
```

### Backup Database
```bash
mysqldump -u llmcompare -p ai_model_comparator > backup_$(date +%Y%m%d).sql
```

### View Logs
```bash
# PM2 logs
pm2 logs

# systemd logs
sudo journalctl -u ai-comparator -f

# Nginx logs
sudo tail -f /var/log/nginx/access.log
sudo tail -f /var/log/nginx/error.log
```

## Support

For issues or questions:
- GitHub Issues: https://github.com/your-github-username/LLMCompare/issues
- Documentation: See README.md in the repository
- Database Setup: See DATABASE_SETUP.md for detailed schema information
