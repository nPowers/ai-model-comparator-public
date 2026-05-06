#!/bin/bash

###############################################################################
# AI Model Comparator - Server Installation Script
# This script installs all dependencies and sets up the environment
###############################################################################

set -e  # Exit on error

echo "=========================================="
echo "AI Model Comparator - Installation Script"
echo "=========================================="
echo ""

# Check if running as root
if [ "$EUID" -eq 0 ]; then 
   echo "⚠️  Please do not run this script as root"
   exit 1
fi

# Detect OS
if [ -f /etc/os-release ]; then
    . /etc/os-release
    OS=$ID
    VERSION=$VERSION_ID
else
    echo "❌ Cannot detect OS. This script supports Ubuntu 20.04+ and Debian 11+"
    exit 1
fi

echo "📋 Detected OS: $OS $VERSION"
echo ""

# Update package list
echo "📦 Updating package list..."
sudo apt-get update -qq

# Install essential build tools
echo "🔧 Installing build essentials..."
sudo apt-get install -y \
    curl \
    wget \
    git \
    build-essential \
    ca-certificates \
    gnupg \
    lsb-release

# Install Node.js 22.x
echo "📦 Installing Node.js 22.x..."
if ! command -v node &> /dev/null; then
    curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
    sudo apt-get install -y nodejs
else
    NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
    if [ "$NODE_VERSION" -lt 22 ]; then
        echo "⚠️  Node.js version $NODE_VERSION detected. Upgrading to v22..."
        curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
        sudo apt-get install -y nodejs
    else
        echo "✅ Node.js $(node -v) already installed"
    fi
fi

# Install pnpm
echo "📦 Installing pnpm..."
if ! command -v pnpm &> /dev/null; then
    npm install -g pnpm
else
    echo "✅ pnpm $(pnpm -v) already installed"
fi

# Install PM2 for process management
echo "📦 Installing PM2..."
if ! command -v pm2 &> /dev/null; then
    sudo npm install -g pm2
    # Setup PM2 to start on boot
    sudo pm2 startup systemd -u $USER --hp $HOME
else
    echo "✅ PM2 $(pm2 -v) already installed"
fi

# Check for MySQL/MariaDB
echo "🗄️  Checking database..."
if ! command -v mysql &> /dev/null; then
    echo "⚠️  MySQL/MariaDB not found. Please install MySQL 8.0+ or MariaDB 10.6+"
    echo "   For MySQL: sudo apt-get install mysql-server"
    echo "   For MariaDB: sudo apt-get install mariadb-server"
    echo ""
    read -p "Would you like to install MySQL now? (y/n) " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        sudo apt-get install -y mysql-server
        sudo systemctl start mysql
        sudo systemctl enable mysql
        echo "✅ MySQL installed and started"
        echo "⚠️  Please run 'sudo mysql_secure_installation' to secure your MySQL installation"
    fi
else
    echo "✅ Database server found"
fi

# Install Nginx (optional, for reverse proxy)
echo "🌐 Checking web server..."
if ! command -v nginx &> /dev/null; then
    read -p "Would you like to install Nginx as a reverse proxy? (y/n) " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        sudo apt-get install -y nginx
        sudo systemctl start nginx
        sudo systemctl enable nginx
        echo "✅ Nginx installed and started"
    fi
else
    echo "✅ Nginx already installed"
fi

# Install project dependencies
echo "📦 Installing project dependencies..."
if [ -f "package.json" ]; then
    pnpm install
    echo "✅ Project dependencies installed"
else
    echo "⚠️  package.json not found. Please run this script from the project root directory."
fi

# Check for .env file
echo "⚙️  Checking environment configuration..."
if [ ! -f ".env" ]; then
    if [ -f ".env.example" ]; then
        echo "⚠️  .env file not found. Copying from .env.example..."
        cp .env.example .env
        echo "✅ .env file created. Please edit it with your configuration."
    else
        echo "⚠️  .env file not found. Please create one based on the documentation."
    fi
else
    echo "✅ .env file exists"
fi

echo ""
echo "=========================================="
echo "✅ Installation Complete!"
echo "=========================================="
echo ""
echo "Next steps:"
echo "1. Configure your .env file with database credentials and API keys"
echo "   - JWT_SECRET or ENCRYPTION_KEY is REQUIRED (server won't start without one)"
echo "   - ALLOWED_EXTENSION_IDS is required for Chrome extension CORS access"
echo "2. Run database migrations: pnpm db:push"
echo "3. Configure Stripe in system_config table (if using payments):"
echo "   - stripe_secret_key, stripe_webhook_secret, stripe_enabled"
echo "4. Start the development server: pnpm dev"
echo "5. For production, build and start: pnpm build && pm2 start ecosystem.config.js"
echo ""
echo "For more information, see DEPLOYMENT.md and README.md"
echo ""
